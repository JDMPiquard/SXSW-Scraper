import type { Express } from "express";
import type { SxswEvent, SpeakerEnrichment } from "@shared/schema";
import { storage } from "./storage";

interface EnrichedSpeaker {
  name: string;
  title?: string | null;
  company?: string | null;
  imageUrl?: string | null;
  profileUrl?: string | null;
  entityId?: number | null;
  bio?: string | null;
  speakerType?: string | null;
  enrichment?: SpeakerEnrichment | null;
  personEnrichment?: {
    summary: string;
    personLocation: string;
    keyInterests: string;
    linkedinUrl: string;
    citations: string[];
  } | null;
  companyEnrichment?: {
    companySummary: string;
    companyLocation: string;
    companyWebsite: string;
  } | null;
}

interface FormattedEvent {
  id: string;
  eventId: string;
  title: string;
  description: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  venue: string | null;
  venueBuilding: string | null;
  venueAddress: string | null;
  venueLat: string | null;
  venueLon: string | null;
  venueUrl: string | null;
  eventType: string | null;
  eventUrl: string;
  tags: string[] | null;
  tracks: string[] | null;
  speakers: EnrichedSpeaker[] | null;
  imageUrl: string | null;
  presentedBy: string | null;
  source: string | null;
  scrapedAt: Date | null;
}

function formatEvent(event: SxswEvent): FormattedEvent {
  const { r2Uploaded, r2Key, ...rest } = event;
  return { ...rest, speakers: rest.speakers as EnrichedSpeaker[] | null };
}

async function enrichEvent(event: SxswEvent): Promise<FormattedEvent> {
  const formatted = formatEvent(event);

  if (formatted.speakers && formatted.speakers.length > 0) {
    const enrichedSpeakers = await Promise.all(
      formatted.speakers.map(async (speaker) => {
        const enrichment = await storage.getSpeakerEnrichment(
          speaker.name,
          speaker.company || undefined,
        );
        return {
          ...speaker,
          enrichment: enrichment || null,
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
      }),
    );
    formatted.speakers = enrichedSpeakers;
  }

  return formatted;
}

async function enrichEvents(events: SxswEvent[]): Promise<FormattedEvent[]> {
  return Promise.all(events.map(enrichEvent));
}

export function registerMobileRoutes(app: Express): void {

  app.get("/api/mobile/events", async (req, res) => {
    try {
      const result = await storage.searchEvents({
        search: req.query.search as string | undefined,
        track: req.query.track as string | undefined,
        tag: req.query.tag as string | undefined,
        source: req.query.source as string | undefined,
        eventType: req.query.eventType as string | undefined,
        venue: req.query.venue as string | undefined,
        date: req.query.date as string | undefined,
        startDate: req.query.startDate as string | undefined,
        endDate: req.query.endDate as string | undefined,
        page: req.query.page ? parseInt(req.query.page as string, 10) : undefined,
        limit: req.query.limit ? parseInt(req.query.limit as string, 10) : undefined,
      });
      const enrichedEvents = await enrichEvents(result.events);
      res.json({
        events: enrichedEvents,
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/events/:id", async (req, res) => {
    try {
      let event = await storage.getEventById(req.params.id);
      if (!event) {
        event = await storage.getEventByEventId(req.params.id);
        if (!event) {
          return res.status(404).json({ message: "Event not found" });
        }
      }
      const enriched = await enrichEvent(event);
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/presenters", async (req, res) => {
    try {
      const result = await storage.searchPresenters({
        search: req.query.search as string | undefined,
        company: req.query.company as string | undefined,
        page: req.query.page ? parseInt(req.query.page as string, 10) : undefined,
        limit: req.query.limit ? parseInt(req.query.limit as string, 10) : undefined,
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/presenters/:name", async (req, res) => {
    try {
      const result = await storage.getPresenterByName(decodeURIComponent(req.params.name));
      if (!result.speaker) {
        return res.status(404).json({ message: "Presenter not found" });
      }
      const formattedEvents = result.events.map(formatEvent);
      const enrichment = result.enrichment;
      res.json({
        speaker: result.speaker,
        events: formattedEvents,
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

  app.post("/api/mobile/ai-search", async (req, res) => {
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
          message: "Cloudflare AI Search is not configured.",
        });
      }

      const searchUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/autorag/rags/${autoragName}/search`;

      const cfResponse = await fetch(searchUrl, {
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
      });

      if (!cfResponse.ok) {
        const errorText = await cfResponse.text();
        console.error("Cloudflare AI Search error:", cfResponse.status, errorText);
        return res.status(cfResponse.status).json({
          message: `Cloudflare AI Search error: ${cfResponse.statusText}`,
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
            const enriched = await enrichEvent(event);
            enrichedResults.push({ type: "event", score, data: enriched });
          }
        } else if (filename.startsWith("People/")) {
          const rawName = filename.replace("People/", "").replace(".json", "").replace(/_/g, " ");
          const presenterData = await storage.getPresenterByName(rawName);
          const pEnrichment = presenterData.enrichment;
          enrichedResults.push({
            type: "person",
            score,
            data: {
              speaker: presenterData.speaker || { name: rawName },
              events: presenterData.events.slice(0, 5).map(formatEvent),
              enrichment: pEnrichment,
              personEnrichment: pEnrichment
                ? {
                    summary: pEnrichment.summary || "",
                    personLocation: pEnrichment.personLocation || "",
                    keyInterests: pEnrichment.keyInterests || "",
                    linkedinUrl: pEnrichment.linkedinUrl || "",
                    citations: pEnrichment.citations || [],
                  }
                : null,
              companyEnrichment: pEnrichment
                ? {
                    companySummary: pEnrichment.companySummary || "",
                    companyLocation: pEnrichment.companyLocation || "",
                    companyWebsite: pEnrichment.companyWebsite || "",
                  }
                : null,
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
              events: events.slice(0, 5).map(formatEvent),
              enrichment: bestEnrichment,
              companyEnrichment: bestEnrichment
                ? {
                    companySummary: bestEnrichment.companySummary || "",
                    companyLocation: bestEnrichment.companyLocation || "",
                    companyWebsite: bestEnrichment.companyWebsite || "",
                  }
                : null,
            },
          });
        }
      }

      const hasDateFilter = startDate || endDate || startTime || endTime;
      const filteredResults = hasDateFilter
        ? enrichedResults.filter((r) => {
            if (r.type !== "event" || !r.data) return true;
            const event = r.data;
            if (!event.date) return false;

            let parsed = new Date(event.date);
            if (isNaN(parsed.getTime())) {
              const match = event.date.match(/(\w+)\s+(\d+),?\s+(\d{4})/);
              if (match) parsed = new Date(`${match[1]} ${match[2]}, ${match[3]}`);
            }
            if (isNaN(parsed.getTime())) return false;

            const eventYmd = parsed.toISOString().slice(0, 10);
            if (startDate && eventYmd < startDate) return false;
            if (endDate && eventYmd > endDate) return false;

            if (startTime && event.startTime) {
              const toMin = (t: string) => {
                const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
                if (!m) return -1;
                let h = parseInt(m[1]);
                const min = parseInt(m[2]);
                if (m[3]?.toUpperCase() === "PM" && h < 12) h += 12;
                if (m[3]?.toUpperCase() === "AM" && h === 12) h = 0;
                return h * 60 + min;
              };
              const evMin = toMin(event.startTime.replace(/[^0-9:APMapm ]/g, "").trim());
              const filterMin = toMin(startTime);
              if (evMin >= 0 && filterMin >= 0 && evMin < filterMin) return false;
            }

            if (endTime && event.startTime) {
              const toMin = (t: string) => {
                const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
                if (!m) return -1;
                let h = parseInt(m[1]);
                const min = parseInt(m[2]);
                if (m[3]?.toUpperCase() === "PM" && h < 12) h += 12;
                if (m[3]?.toUpperCase() === "AM" && h === 12) h = 0;
                return h * 60 + min;
              };
              const evMin = toMin(event.startTime.replace(/[^0-9:APMapm ]/g, "").trim());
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
      console.error("Mobile AI Search error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/filters", async (_req, res) => {
    try {
      const [tracks, eventTypes] = await Promise.all([
        storage.getAllTracks(),
        storage.getAllEventTypes(),
      ]);
      res.json({
        tracks,
        eventTypes,
        sources: ["SXSW", "EDU", "UNOFFICIAL"],
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });
}
