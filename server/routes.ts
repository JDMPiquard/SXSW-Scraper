import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import type { SxswEvent, SpeakerInfo } from "@shared/schema";
import { insertUserProfileSchema } from "@shared/schema";
import { startScraping, isScrapingActive } from "./scraper";
import { startUnofficialScraping, isUnofficialScrapingActive, cancelUnofficialScraping } from "./unofficial-scraper";
import { uploadAllToR2, uploadAllToR2Background, uploadAllEventsToR2, uploadAllPeopleToR2, uploadAllCompaniesToR2, isR2Configured, getLastSyncResult, isR2SyncRunning, getR2SyncProgress, cancelR2Sync } from "./r2";
import { isQdrantConfigured, isQdrantUrlConfigured, hasQdrantApiKey, ensureCollection, getCollectionInfo, uploadAllToQdrant, searchQdrant, rerankWithCloudflare, isRerankConfigured, getLastQdrantSyncResult, isQdrantSyncRunning, getQdrantSyncProgress, cancelQdrantSync } from "./qdrant";
import { enrichSpeaker, enrichCompany, isPerplexityConfigured } from "./perplexity";
import { registerMobileRoutes } from "./mobile-routes";
import { setupSwagger } from "./swagger";
import { getPostHogClient } from "./posthog";

async function enrichEventSpeakers(event: SxswEvent) {
  if (!event.speakers || event.speakers.length === 0) return event;
  const enrichedSpeakers = await Promise.all(
    event.speakers.map(async (speaker) => {
      try {
        const enrichment = await storage.getSpeakerEnrichment(
          speaker.name,
          speaker.company || undefined,
        );
        return {
          ...speaker,
          personEnrichment: enrichment
            ? {
                summary: enrichment.summary || "",
                personLocation: enrichment.personLocation || "",
                keyInterests: enrichment.keyInterests || "",
                linkedinUrl: enrichment.linkedinUrl || "",
                citations: enrichment.citations || [],
              }
            : null,
          companyEnrichment: enrichment
            ? {
                companySummary: enrichment.companySummary || "",
                companyLocation: enrichment.companyLocation || "",
                companyWebsite: enrichment.companyWebsite || "",
              }
            : null,
        };
      } catch {
        return speaker;
      }
    }),
  );
  return { ...event, speakers: enrichedSpeakers };
}

export async function registerRoutes(
  httpServer: Server,
  app: Express,
): Promise<Server> {
  setupSwagger(app);

  app.get("/api/posthog/health", async (_req, res) => {
    const phClient = getPostHogClient();
    if (!phClient) {
      return res.json({ status: "disabled", message: "PostHog client not initialized - no API key found" });
    }
    try {
      const traceId = `health-check-${Date.now()}`;
      phClient.capture({
        distinctId: "sxsw-server",
        event: "$ai_generation",
        properties: {
          $ai_provider: "health-check",
          $ai_model: "test",
          $ai_input: "PostHog health check ping",
          $ai_output_choices: [{ role: "assistant", content: "pong" }],
          $ai_latency: 0,
          $ai_trace_id: traceId,
          $ai_is_error: false,
        },
      });
      await phClient.flush();
      res.json({ status: "ok", traceId, message: "Test event captured and flushed" });
    } catch (err: any) {
      res.json({ status: "error", message: err.message });
    }
  });

  app.get("/api/events", async (_req, res) => {
    try {
      const events = await storage.getAllEvents();
      const enrichedEvents = await Promise.all(events.map(enrichEventSpeakers));
      res.json(enrichedEvents);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/events/:id", async (req, res) => {
    try {
      const event = await storage.getEventById(req.params.id);
      if (!event) {
        return res.status(404).json({ message: "Event not found" });
      }
      const enriched = await enrichEventSpeakers(event);
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/stats", async (_req, res) => {
    try {
      const stats = await storage.getEventStats();
      res.json(stats);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/scrape/status", async (_req, res) => {
    try {
      const job = await storage.getLatestScrapeJob();
      if (job && job.status === "enriching") {
        const { isEnrichmentRunning } = await import("./auto-enrich");
        if (!isEnrichmentRunning()) {
          await storage.updateScrapeJob(job.id, {
            status: "completed",
            completedAt: new Date(),
          });
          job.status = "completed";
          job.completedAt = new Date();
        }
      }
      res.json(job);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/scrape/start", async (req, res) => {
    try {
      const sourceOnly = req.body?.source as "SXSW" | "EDU" | "UNOFFICIAL" | undefined;

      if (sourceOnly === "UNOFFICIAL") {
        if (await isUnofficialScrapingActive()) {
          return res
            .status(409)
            .json({ message: "An unofficial scraping job is already running" });
        }
        if (await isScrapingActive()) {
          return res
            .status(409)
            .json({ message: "An official scraping job is already running. Please wait for it to finish." });
        }
        const limit = req.body?.limit ? parseInt(req.body.limit, 10) : undefined;
        const jobId = await startUnofficialScraping(limit);
        res.json({ jobId, message: `Unofficial event scraping started${limit ? ` (limit: ${limit})` : ""}` });
        return;
      }

      if (await isScrapingActive()) {
        return res
          .status(409)
          .json({ message: "A scraping job is already running" });
      }
      if (await isUnofficialScrapingActive()) {
        return res
          .status(409)
          .json({ message: "An unofficial scraping job is already running. Please wait for it to finish." });
      }
      const jobId = await startScraping(sourceOnly);
      res.json({ jobId, message: `Scraping started${sourceOnly ? ` (${sourceOnly} only)` : ""}` });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/scrape/cancel-unofficial", async (req, res) => {
    try {
      const cancelled = await cancelUnofficialScraping();
      if (cancelled) {
        res.json({ message: "Unofficial scraping cancelled" });
      } else {
        res.status(404).json({ message: "No unofficial scraping job is currently running" });
      }
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/venues", async (req, res) => {
    try {
      const building = req.query.building as string;
      if (!building) {
        return res.status(400).json({ message: "building query parameter required" });
      }
      const events = await storage.getEventsByVenue(building);
      const enrichedEvents = await Promise.all(events.map(enrichEventSpeakers));
      res.json(enrichedEvents);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/speakers/search", async (req, res) => {
    try {
      const name = req.query.name as string;
      if (!name) {
        return res.status(400).json({ message: "name query parameter required" });
      }
      const events = await storage.getEventsBySpeakerName(name);
      let speakerInfo = null;
      for (const event of events) {
        const match = event.speakers?.find((s) => s.name === name);
        if (match) {
          speakerInfo = match;
          break;
        }
      }
      const enrichment = await storage.getSpeakerEnrichment(name, speakerInfo?.company || undefined);
      const enrichedEvents = await Promise.all(events.map(enrichEventSpeakers));
      res.json({
        speaker: speakerInfo,
        events: enrichedEvents,
        enrichment,
        personEnrichment: enrichment
          ? {
              summary: enrichment.summary || "",
              personLocation: enrichment.personLocation || "",
              keyInterests: enrichment.keyInterests || "",
              linkedinUrl: enrichment.linkedinUrl || "",
              citations: enrichment.citations || [],
            }
          : null,
        companyEnrichment: enrichment
          ? {
              companySummary: enrichment.companySummary || "",
              companyLocation: enrichment.companyLocation || "",
              companyWebsite: enrichment.companyWebsite || "",
            }
          : null,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/speakers/enrich", async (req, res) => {
    try {
      const { name, company, entityId } = req.body;
      if (!name) {
        return res.status(400).json({ message: "name is required" });
      }
      if (!isPerplexityConfigured()) {
        return res.status(400).json({ message: "Perplexity API key is not configured" });
      }
      const enrichment = await enrichSpeaker(name, company, entityId);
      res.json(enrichment);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/presenters", async (_req, res) => {
    try {
      const presenters = await storage.getAllPresenters();
      res.json(presenters);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies", async (_req, res) => {
    try {
      const companies = await storage.getAllCompanies();
      res.json(companies);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tracks", async (_req, res) => {
    try {
      const tracks = await storage.getAllTracks();
      res.json(tracks);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/event-types", async (_req, res) => {
    try {
      const types = await storage.getAllEventTypes();
      res.json(types);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/search", async (req, res) => {
    try {
      const company = req.query.company as string;
      if (!company) {
        return res.status(400).json({ message: "company query parameter required" });
      }
      const [speakers, events, enrichments] = await Promise.all([
        storage.getSpeakersByCompany(company),
        storage.getEventsByCompany(company),
        storage.getCompanyEnrichments(company),
      ]);
      const bestEnrichment = enrichments.find(e => e.companySummary) || enrichments[0] || null;
      const enrichedEvents = await Promise.all(events.map(enrichEventSpeakers));
      res.json({
        company,
        speakers,
        events: enrichedEvents,
        enrichment: bestEnrichment,
        companyEnrichment: bestEnrichment
          ? {
              companySummary: bestEnrichment.companySummary || "",
              companyLocation: bestEnrichment.companyLocation || "",
              companyWebsite: bestEnrichment.companyWebsite || "",
            }
          : null,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/companies/enrich", async (req, res) => {
    try {
      const { company, speakerName } = req.body;
      if (!company) {
        return res.status(400).json({ message: "company is required" });
      }
      if (!isPerplexityConfigured()) {
        return res.status(400).json({ message: "Perplexity API key is not configured" });
      }
      const enrichment = await enrichCompany(company, speakerName);
      res.json(enrichment);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/r2/status", async (_req, res) => {
    res.json({
      configured: isR2Configured(),
      lastSync: getLastSyncResult(),
    });
  });

  app.post("/api/r2/upload-all", async (_req, res) => {
    try {
      if (!isR2Configured()) {
        return res.status(400).json({
          message:
            "R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
        });
      }
      if (isR2SyncRunning()) {
        return res.json({ message: "R2 sync already running", running: true });
      }
      uploadAllToR2Background();
      res.json({ message: "R2 sync started", running: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/r2/progress", (_req, res) => {
    res.json(getR2SyncProgress());
  });

  app.post("/api/r2/cancel", (_req, res) => {
    const cancelled = cancelR2Sync();
    res.json({ message: cancelled ? "R2 sync cancellation requested" : "No R2 sync running" });
  });

  app.post("/api/r2/upload-events", async (_req, res) => {
    try {
      if (!isR2Configured()) {
        return res.status(400).json({ message: "R2 is not configured." });
      }
      const result = await uploadAllEventsToR2();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/r2/upload-people", async (_req, res) => {
    try {
      if (!isR2Configured()) {
        return res.status(400).json({ message: "R2 is not configured." });
      }
      const result = await uploadAllPeopleToR2();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ai-search", async (req, res) => {
    try {
      const { query, maxResults, startDate, endDate, startTime, endTime } = req.body;
      if (!query || typeof query !== "string") {
        return res.status(400).json({ message: "query is required" });
      }

      const accountId = process.env.R2_ACCOUNT_ID;
      const apiToken = process.env.CLOUDFLARE_AI_SEARCH_API_TOKEN;
      const autoragName = "sxsw-search";

      if (!accountId || !apiToken) {
        return res.status(400).json({
          message: "Cloudflare AI Search is not configured. Set R2_ACCOUNT_ID and CLOUDFLARE_AI_SEARCH_API_TOKEN.",
        });
      }

      const searchUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/autorag/rags/${autoragName}/search`;

      const cfController = new AbortController();
      const cfTimeout = setTimeout(() => cfController.abort(), 30000);

      let cfResponse: Response;
      try {
        cfResponse = await fetch(searchUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiToken}`,
          },
          body: JSON.stringify({
            query,
            rewrite_query: true,
            max_num_results: maxResults || 15,
          }),
          signal: cfController.signal,
        });
      } catch (err: any) {
        clearTimeout(cfTimeout);
        if (err.name === "AbortError") {
          return res.status(504).json({ message: "Cloudflare AI Search timed out after 30 seconds" });
        }
        throw err;
      }
      clearTimeout(cfTimeout);

      if (!cfResponse.ok) {
        const errorText = await cfResponse.text();
        console.error("Cloudflare AI Search error:", cfResponse.status, errorText);
        return res.status(cfResponse.status).json({
          message: `Cloudflare AI Search error: ${cfResponse.statusText}`,
          details: errorText,
        });
      }

      const data = await cfResponse.json() as any;

      const enrichedResults: any[] = [];
      const items = data?.result?.data || data?.data || [];

      const sortedItems = [...items].sort((a: any, b: any) => (b.score || 0) - (a.score || 0));

      for (const item of sortedItems) {
        const filename = item.filename || "";
        const score = item.score || 0;

        if (filename.startsWith("Events/")) {
          const eventId = filename.replace("Events/", "").replace(".json", "");
          const event = await storage.getEventByEventId(eventId);
          if (event) {
            enrichedResults.push({ type: "event", score, data: event });
          } else {
            enrichedResults.push({ type: "event", score, data: null, filename });
          }
        } else if (filename.startsWith("People/")) {
          const rawName = filename.replace("People/", "").replace(".json", "").replace(/_/g, " ");
          const events = await storage.getEventsBySpeakerName(rawName);
          let speakerInfo = null;
          for (const ev of events) {
            const match = ev.speakers?.find((s) => s.name === rawName);
            if (match) { speakerInfo = match; break; }
          }
          const enrichment = await storage.getSpeakerEnrichment(rawName, speakerInfo?.company || undefined);
          enrichedResults.push({
            type: "person",
            score,
            data: {
              speaker: speakerInfo || { name: rawName },
              events: events.slice(0, 5),
              enrichment,
            },
          });
        } else if (filename.startsWith("Companies/")) {
          const rawName = filename.replace("Companies/", "").replace(".json", "").replace(/_/g, " ");
          const [speakers, events, enrichments] = await Promise.all([
            storage.getSpeakersByCompany(rawName),
            storage.getEventsByCompany(rawName),
            storage.getCompanyEnrichments(rawName),
          ]);
          const bestEnrichment = enrichments.find(e => e.companySummary) || enrichments[0] || null;
          enrichedResults.push({
            type: "company",
            score,
            data: {
              company: rawName,
              speakers: speakers.slice(0, 5),
              events: events.slice(0, 5),
              enrichment: bestEnrichment,
            },
          });
        } else {
          enrichedResults.push({ type: "unknown", score, filename });
        }
      }

      const hasDateFilter = startDate || endDate || startTime || endTime;
      const filteredResults = hasDateFilter
        ? enrichedResults.filter((r) => {
            if (r.type !== "event" || !r.data) return true;
            const event = r.data;
            if (!event.date) return false;

            let eventDateStr = event.date;
            let parsed = new Date(eventDateStr);
            if (isNaN(parsed.getTime())) {
              const match = eventDateStr.match(/(\w+)\s+(\d+),?\s+(\d{4})/);
              if (match) parsed = new Date(`${match[1]} ${match[2]}, ${match[3]}`);
            }
            if (isNaN(parsed.getTime())) return false;

            const eventYmd = parsed.toISOString().slice(0, 10);
            if (startDate && eventYmd < startDate) return false;
            if (endDate && eventYmd > endDate) return false;

            if (startTime && event.startTime) {
              const evTime = event.startTime.replace(/[^0-9:APMapm ]/g, "").trim();
              const toMin = (t: string) => {
                const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
                if (!m) return -1;
                let h = parseInt(m[1]);
                const min = parseInt(m[2]);
                if (m[3]?.toUpperCase() === "PM" && h < 12) h += 12;
                if (m[3]?.toUpperCase() === "AM" && h === 12) h = 0;
                return h * 60 + min;
              };
              const evMin = toMin(evTime);
              const filterMin = toMin(startTime);
              if (evMin >= 0 && filterMin >= 0 && evMin < filterMin) return false;
            }
            if (endTime && event.startTime) {
              const evTime = event.startTime.replace(/[^0-9:APMapm ]/g, "").trim();
              const toMin = (t: string) => {
                const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
                if (!m) return -1;
                let h = parseInt(m[1]);
                const min = parseInt(m[2]);
                if (m[3]?.toUpperCase() === "PM" && h < 12) h += 12;
                if (m[3]?.toUpperCase() === "AM" && h === 12) h = 0;
                return h * 60 + min;
              };
              const evMin = toMin(evTime);
              const filterMin = toMin(endTime);
              if (evMin >= 0 && filterMin >= 0 && evMin > filterMin) return false;
            }

            return true;
          })
        : enrichedResults;

      res.json({
        success: data.success !== false,
        response: data?.result?.response || data?.response || "",
        results: filteredResults,
      });
    } catch (err: any) {
      console.error("AI Search error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/enrich/status", async (_req, res) => {
    try {
      const { isEnrichmentRunning } = await import("./auto-enrich");
      res.json({ running: isEnrichmentRunning() });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/enrich/auto", async (req, res) => {
    try {
      if (!isPerplexityConfigured()) {
        return res.status(400).json({ message: "Perplexity API key is not configured" });
      }
      const { isEnrichmentRunning, runAutoEnrich } = await import("./auto-enrich");
      if (isEnrichmentRunning()) {
        return res.status(409).json({ message: "An enrichment job is already running" });
      }
      const limit = req.body?.limit ? parseInt(req.body.limit, 10) : undefined;
      res.json({ message: `Auto-enrichment started${limit ? ` (limit: ${limit})` : ""}`, started: true });
      runAutoEnrich({ limit }).catch((err) => {
        console.error("Auto-enrichment failed:", err.message);
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  registerMobileRoutes(app);

  app.post("/api/r2/upload-companies", async (_req, res) => {
    try {
      if (!isR2Configured()) {
        return res.status(400).json({ message: "R2 is not configured." });
      }
      const result = await uploadAllCompaniesToR2();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/qdrant/status", async (_req, res) => {
    try {
      const configured = isQdrantConfigured();
      const urlConfigured = isQdrantUrlConfigured();
      const hasOpenAiKey = !!process.env.OPENAI_API_KEY;
      const hasApiKey = hasQdrantApiKey();
      let collectionInfo = null;
      let qdrantUploadedCount = 0;

      if (urlConfigured && hasApiKey) {
        try {
          collectionInfo = await getCollectionInfo();
        } catch {}
      }

      try {
        qdrantUploadedCount = await storage.getQdrantUploadedCount();
      } catch {}

      res.json({
        configured,
        urlConfigured,
        hasApiKey,
        hasOpenAiKey,
        collectionInfo,
        qdrantUploadedCount,
        lastSync: getLastQdrantSyncResult(),
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/qdrant/ensure-collection", async (_req, res) => {
    try {
      if (!isQdrantUrlConfigured()) {
        return res.status(400).json({
          message: "Qdrant is not configured. Set QDRANT_URL and QDRANT_API_KEY.",
        });
      }
      await ensureCollection();
      const info = await getCollectionInfo();
      res.json({ message: "Collection ready", collectionInfo: info });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/qdrant/upload-all", async (_req, res) => {
    try {
      if (!isQdrantConfigured()) {
        return res.status(400).json({
          message: "Qdrant is not fully configured. Set QDRANT_URL, QDRANT_API_KEY, and OPENAI_API_KEY.",
        });
      }
      if (isQdrantSyncRunning()) {
        return res.status(409).json({ message: "Qdrant sync is already running." });
      }
      uploadAllToQdrant().catch((err) => {
        console.error("Qdrant background sync error:", err.message);
      });
      res.json({ message: "Qdrant sync started in background.", running: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/qdrant/cancel", async (_req, res) => {
    try {
      const cancelled = cancelQdrantSync();
      if (cancelled) {
        res.json({ message: "Qdrant sync cancellation requested." });
      } else {
        res.json({ message: "No Qdrant sync is currently running." });
      }
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/qdrant/progress", async (_req, res) => {
    try {
      res.json({
        running: isQdrantSyncRunning(),
        progress: getQdrantSyncProgress(),
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/qdrant/filters", async (_req, res) => {
    try {
      const [tracks, eventTypes, venues, dates] = await Promise.all([
        storage.getAllTracks(),
        storage.getAllEventTypes(),
        storage.getAllVenues(),
        storage.getAllDates(),
      ]);
      res.json({
        tracks: tracks.map((t) => t.track),
        eventTypes: eventTypes.map((t) => t.eventType),
        venues: venues.map((v) => v.venue),
        dates: dates.map((d) => d.date),
        sources: ["SXSW", "EDU", "UNOFFICIAL"],
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/qdrant/search", async (req, res) => {
    try {
      if (!isQdrantConfigured()) {
        return res.status(400).json({
          message: "Qdrant is not configured.",
        });
      }

      const { query, limit, tracks, eventTypes, tags, dates, venues, source, rerank } = req.body;
      if (!query || typeof query !== "string") {
        return res.status(400).json({ message: "query is required" });
      }

      const shouldRerank = rerank !== false && isRerankConfigured();
      const desiredLimit = limit || 20;
      const prefetchLimit = shouldRerank ? Math.max(desiredLimit * 3, 100) : desiredLimit;

      let results: any[];
      try {
        results = await searchQdrant({
          query,
          limit: prefetchLimit,
          tracks,
          eventTypes,
          tags,
          dates,
          venueBuildings: venues,
          source,
        });
      } catch (searchErr: any) {
        console.error("Qdrant search failed:", searchErr.message);
        return res.status(502).json({
          success: false,
          message: `Search failed: ${searchErr.message}`,
        });
      }

      let reranked = false;
      if (shouldRerank && results.length > 0) {
        try {
          results = await rerankWithCloudflare(query, results);
          results = results.slice(0, desiredLimit);
          reranked = true;
        } catch (rerankErr: any) {
          console.error("Rerank failed, falling back to vector scores:", rerankErr.message);
          results = results.slice(0, desiredLimit);
        }
      }

      const enrichedResults = [];
      for (const result of results) {
        const eventId = result.payload?.event_id;
        if (eventId) {
          const event = await storage.getEventByEventId(eventId);
          if (event) {
            const enriched = await enrichEventSpeakers(event);
            enrichedResults.push({
              score: result.score,
              originalScore: (result as any).originalScore,
              event: enriched,
            });
          } else {
            enrichedResults.push({
              score: result.score,
              originalScore: (result as any).originalScore,
              event: null,
              payload: result.payload,
            });
          }
        }
      }

      res.json({
        success: true,
        reranked,
        rerankAvailable: isRerankConfigured(),
        results: enrichedResults,
      });
    } catch (err: any) {
      console.error("Qdrant search error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/user-profiles", async (req, res) => {
    try {
      const parsed = insertUserProfileSchema.safeParse({
        ...req.body,
        email: req.body.email?.toLowerCase(),
      });
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid profile data", errors: parsed.error.flatten() });
      }
      const existing = await storage.getUserProfileByEmail(parsed.data.email);
      if (existing) {
        return res.status(409).json({ message: "A profile with this email already exists", profile: existing });
      }
      const profile = await storage.createUserProfile(parsed.data);
      res.status(201).json(profile);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/user-profiles/by-email/:email", async (req, res) => {
    try {
      const profile = await storage.getUserProfileByEmail(req.params.email.toLowerCase());
      if (!profile) {
        return res.status(404).json({ message: "Profile not found" });
      }
      res.json(profile);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/user-profiles/:id", async (req, res) => {
    try {
      const profile = await storage.getUserProfileById(req.params.id);
      if (!profile) {
        return res.status(404).json({ message: "Profile not found" });
      }
      res.json(profile);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/user-profiles/:id", async (req, res) => {
    try {
      const existing = await storage.getUserProfileById(req.params.id);
      if (!existing) {
        return res.status(404).json({ message: "Profile not found" });
      }
      const updates = { ...req.body };
      if (updates.email) {
        updates.email = updates.email.toLowerCase();
      }
      delete updates.id;
      delete updates.createdAt;
      delete updates.updatedAt;
      const profile = await storage.updateUserProfile(req.params.id, updates);
      res.json(profile);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/user-profiles/:id", async (req, res) => {
    try {
      const deleted = await storage.deleteUserProfile(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: "Profile not found" });
      }
      res.json({ message: "Profile deleted" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/user-profiles/:id/saved-events", async (req, res) => {
    try {
      const profile = await storage.getUserProfileById(req.params.id);
      if (!profile) {
        return res.status(404).json({ message: "Profile not found" });
      }
      const { eventId } = req.body;
      if (!eventId) {
        return res.status(400).json({ message: "eventId is required" });
      }
      const event = await storage.getEventById(eventId);
      if (!event) {
        return res.status(404).json({ message: "Event not found" });
      }
      const saved = await storage.saveEvent(req.params.id, eventId);
      res.status(201).json(saved);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/user-profiles/:id/saved-events/:eventId", async (req, res) => {
    try {
      const removed = await storage.unsaveEvent(req.params.id, req.params.eventId);
      if (!removed) {
        return res.status(404).json({ message: "Saved event not found" });
      }
      res.json({ message: "Event unsaved" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/user-profiles/:id/saved-events", async (req, res) => {
    try {
      const profile = await storage.getUserProfileById(req.params.id);
      if (!profile) {
        return res.status(404).json({ message: "Profile not found" });
      }
      const events = await storage.getSavedEvents(req.params.id);
      res.json(events);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/user-profiles/:id/saved-events/:eventId/check", async (req, res) => {
    try {
      const saved = await storage.isEventSaved(req.params.id, req.params.eventId);
      res.json({ saved });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  return httpServer;
}
