import type { Express } from "express";
import type { SxswEvent, SpeakerEnrichment } from "@shared/schema";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { storage } from "./storage";
import { searchQdrant, rerankWithCloudflare, isQdrantConfigured, isRerankConfigured } from "./qdrant";
import { qdrantFilterableFields } from "./event-document-config";
import { optionalAuth } from "./stytch";
import { runItineraryAgent } from "./agent/itinerary-agent";
import type { ItineraryRequest } from "./agent/types";
import { generateIcebreakers } from "./icebreaker";
import { parseEmail, enrichContact, isPerplexityConfiguredForContacts } from "./contact-enrichment";

const saveSpeakerSchema = z.object({
  speakerName: z.string().min(1).max(500),
  speakerCompany: z.string().max(500).optional(),
});

const saveCompanySchema = z.object({
  companyName: z.string().min(1).max(500),
});

const quizResponsesSchema = z.object({
  attendeeType: z.string().max(200).optional(),
  experienceLevel: z.string().max(200).optional(),
  primaryGoals: z.array(z.string().max(200)).max(20).optional(),
  interests: z.array(z.string().max(200)).max(50).optional(),
  preferredTracks: z.array(z.string().max(200)).max(30).optional(),
  preferredEventTypes: z.array(z.string().max(200)).max(20).optional(),
  preferredTags: z.array(z.string().max(200)).max(50).optional(),
  networkingPreference: z.string().max(200).optional(),
  scheduleStyle: z.string().max(200).optional(),
  dietaryRestrictions: z.array(z.string().max(200)).max(20).optional(),
  accessibilityNeeds: z.array(z.string().max(200)).max(20).optional(),
  additionalAnswers: z.record(z.unknown()).optional(),
  completed: z.boolean().optional(),
});

let _llmClient: Anthropic | null = null;
function getLLMClient(): Anthropic {
  if (_llmClient) return _llmClient;
  _llmClient = new Anthropic({
    apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
    baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
  });
  return _llmClient;
}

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
      const enrichedEvents = await enrichEvents(result.events);
      const enrichment = result.enrichment;
      res.json({
        speaker: result.speaker,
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

  app.get("/api/mobile/companies", async (req, res) => {
    try {
      const result = await storage.searchCompanies({
        search: req.query.search as string | undefined,
        page: req.query.page ? parseInt(req.query.page as string, 10) : undefined,
        limit: req.query.limit ? parseInt(req.query.limit as string, 10) : undefined,
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/companies/:name", async (req, res) => {
    try {
      const companyName = decodeURIComponent(req.params.name);
      const result = await storage.getCompanyByName(companyName);
      if (result.speakers.length === 0 && result.events.length === 0) {
        return res.status(404).json({ message: "Company not found" });
      }
      const enrichedEvents = await enrichEvents(result.events);
      const enrichment = result.enrichment;

      const speakersWithEnrichment = await Promise.all(
        result.speakers.map(async (speaker) => {
          const speakerEnrichment = await storage.getSpeakerEnrichment(
            speaker.name,
            speaker.company || undefined,
          );
          return {
            ...speaker,
            enrichment: speakerEnrichment || null,
            personEnrichment: speakerEnrichment
              ? {
                  summary: speakerEnrichment.summary || "",
                  personLocation: speakerEnrichment.personLocation || "",
                  keyInterests: speakerEnrichment.keyInterests || "",
                  linkedinUrl: speakerEnrichment.linkedinUrl || "",
                  citations: speakerEnrichment.citations || [],
                }
              : null,
          };
        }),
      );

      res.json({
        company: companyName,
        speakers: speakersWithEnrichment,
        events: enrichedEvents,
        enrichment,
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

  app.get("/api/mobile/search", async (req, res) => {
    try {
      const query = req.query.q as string;
      if (!query || query.trim().length === 0) {
        return res.status(400).json({ message: "q query parameter is required" });
      }
      const limitParam = req.query.limit ? parseInt(req.query.limit as string, 10) : 10;
      const limit = Math.min(50, Math.max(1, limitParam));

      const [eventsResult, presentersResult, companiesResult] = await Promise.all([
        storage.searchEvents({ search: query, page: 1, limit }),
        storage.searchPresenters({ search: query, page: 1, limit }),
        storage.searchCompanies({ search: query, page: 1, limit }),
      ]);

      const enrichedEvents = await enrichEvents(eventsResult.events);

      res.json({
        query,
        events: {
          results: enrichedEvents,
          total: eventsResult.total,
        },
        presenters: {
          results: presentersResult.presenters,
          total: presentersResult.total,
        },
        companies: {
          results: companiesResult.companies,
          total: companiesResult.total,
        },
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/mobile/ai-search", async (req, res) => {
    try {
      const { query, maxResults, filters, backend, rerank, startDate, endDate, startTime, endTime, types } = req.body;
      if (!query || typeof query !== "string") {
        return res.status(400).json({ message: "query is required" });
      }

      const selectedBackend = backend === "r2" ? "r2" : "qdrant";

      if (selectedBackend === "qdrant") {
        if (!isQdrantConfigured()) {
          return res.status(400).json({ message: "Qdrant is not configured." });
        }

        const toArray = (v: any) => (v ? (Array.isArray(v) ? v : [v]) : undefined);
        const qdrantFilters = filters ? {
          tracks: toArray(filters.tracks),
          eventTypes: toArray(filters.event_type),
          tags: toArray(filters.tags),
          dates: toArray(filters.date),
          venues: toArray(filters.venue),
          venueBuildings: toArray(filters.venue_building),
          source: filters.source ? (typeof filters.source === "string" ? filters.source : filters.source[0]) : undefined,
          speakerNames: toArray(filters.speaker_names),
          companyNames: toArray(filters.company_names),
        } : {};

        const validDocTypes = ["event", "person", "company"];
        const docTypes = types ? toArray(types)?.filter((t: string) => validDocTypes.includes(t)) : undefined;

        const shouldRerank = rerank !== false && isRerankConfigured();
        const desiredLimit = maxResults || 20;
        const prefetchLimit = shouldRerank ? Math.max(desiredLimit * 3, 100) : desiredLimit;

        let results = await searchQdrant({
          query,
          limit: prefetchLimit,
          ...qdrantFilters,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          startTime: startTime || undefined,
          endTime: endTime || undefined,
          docTypes: docTypes && docTypes.length > 0 ? docTypes : undefined,
        });

        let reranked = false;
        if (shouldRerank && results.length > 0) {
          try {
            results = await rerankWithCloudflare(query, results);
            results = results.slice(0, desiredLimit);
            reranked = true;
          } catch (rerankErr: any) {
            console.error("Mobile AI search rerank failed:", rerankErr.message);
            results = results.slice(0, desiredLimit);
          }
        } else {
          results = results.slice(0, desiredLimit);
        }

        const enrichedResults: any[] = [];
        for (const result of results) {
          const docType = result.payload?.doc_type || "event";

          if (docType === "person") {
            const personName = result.payload?.person_name;
            if (personName) {
              try {
                const presenterDetail = await storage.getPresenterByName(personName);
                enrichedResults.push({
                  type: "person",
                  score: result.score,
                  originalScore: (result as any).originalScore,
                  data: {
                    name: personName,
                    title: result.payload?.title || presenterDetail.speaker?.title || "",
                    company: result.payload?.company || presenterDetail.speaker?.company || "",
                    imageUrl: result.payload?.image_url || presenterDetail.speaker?.imageUrl || "",
                    bio: result.payload?.bio || presenterDetail.speaker?.bio || "",
                    speakerType: result.payload?.speaker_type || presenterDetail.speaker?.speakerType || "",
                    profileUrl: result.payload?.profile_url || presenterDetail.speaker?.profileUrl || "",
                    entityId: result.payload?.entity_id || presenterDetail.speaker?.entityId || null,
                    eventCount: presenterDetail.events.length,
                    enrichment: presenterDetail.enrichment ? {
                      summary: presenterDetail.enrichment.summary,
                      keyInterests: presenterDetail.enrichment.keyInterests,
                      personLocation: presenterDetail.enrichment.personLocation,
                      linkedinUrl: presenterDetail.enrichment.linkedinUrl,
                      companySummary: presenterDetail.enrichment.companySummary,
                      companyLocation: presenterDetail.enrichment.companyLocation,
                      companyWebsite: presenterDetail.enrichment.companyWebsite,
                    } : null,
                  },
                });
              } catch {
                enrichedResults.push({
                  type: "person",
                  score: result.score,
                  originalScore: (result as any).originalScore,
                  data: result.payload,
                });
              }
            }
          } else if (docType === "company") {
            const companyName = result.payload?.company_name;
            if (companyName) {
              try {
                const companyDetail = await storage.getCompanyByName(companyName);
                enrichedResults.push({
                  type: "company",
                  score: result.score,
                  originalScore: (result as any).originalScore,
                  data: {
                    company: companyName,
                    speakerCount: companyDetail.speakers.length,
                    eventCount: companyDetail.events.length,
                    speakers: companyDetail.speakers.map(s => ({
                      name: s.name,
                      title: s.title || "",
                      imageUrl: s.imageUrl || "",
                      entityId: s.entityId || null,
                    })),
                    enrichment: companyDetail.enrichment ? {
                      companySummary: companyDetail.enrichment.companySummary,
                      companyLocation: companyDetail.enrichment.companyLocation,
                      companyWebsite: companyDetail.enrichment.companyWebsite,
                    } : null,
                  },
                });
              } catch {
                enrichedResults.push({
                  type: "company",
                  score: result.score,
                  originalScore: (result as any).originalScore,
                  data: result.payload,
                });
              }
            }
          } else {
            const eventId = result.payload?.event_id;
            if (eventId) {
              try {
                const event = await storage.getEventByEventId(eventId);
                if (event) {
                  const enriched = await enrichEvent(event);
                  enrichedResults.push({
                    type: "event",
                    score: result.score,
                    originalScore: (result as any).originalScore,
                    data: enriched,
                  });
                } else {
                  enrichedResults.push({
                    type: "event",
                    score: result.score,
                    originalScore: (result as any).originalScore,
                    data: result.payload,
                  });
                }
              } catch {
                enrichedResults.push({
                  type: "event",
                  score: result.score,
                  originalScore: (result as any).originalScore,
                  data: result.payload,
                });
              }
            }
          }
        }

        return res.json({
          success: true,
          backend: "qdrant",
          reranked,
          rerankAvailable: isRerankConfigured(),
          results: enrichedResults,
        });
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
        backend: "r2",
        response: data?.result?.response || data?.response || "",
        results: filteredResults,
      });
    } catch (err: any) {
      console.error("Mobile AI Search error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/ai-search/filters", async (_req, res) => {
    try {
      const [tracks, eventTypes, venues, dates] = await Promise.all([
        storage.getAllTracks(),
        storage.getAllEventTypes(),
        storage.getAllVenues(),
        storage.getAllDates(),
      ]);

      const filterFields = qdrantFilterableFields
        .filter(f => f.field !== "searchable_text")
        .map(f => {
          let values: string[] = [];
          let description = "";
          switch (f.field) {
            case "doc_type":
              values = ["event", "person", "company"];
              description = "Document type (use 'types' parameter in search body instead for convenience)";
              break;
            case "tracks":
              values = tracks.map(t => t.track);
              description = "Conference tracks (e.g. 'Tech & AI', 'Music')";
              break;
            case "event_type":
              values = eventTypes.map(t => t.eventType);
              description = "Event format (e.g. 'Panel', 'Session', 'Meetup')";
              break;
            case "tags":
              description = "Event tags (many possible values, use /api/mobile/events to discover)";
              break;
            case "date":
              values = dates.map(d => d.date);
              description = "Event date strings as stored (e.g. 'Mar 12, 2026')";
              break;
            case "venue":
              values = venues.filter(v => v.venue).map(v => v.venue);
              description = "Venue room name";
              break;
            case "venue_building":
              description = "Venue building name (e.g. 'Austin Convention Center')";
              break;
            case "source":
              values = ["SXSW", "EDU", "UNOFFICIAL"];
              description = "Event source";
              break;
            case "speaker_names":
              description = "Speaker names (use /api/mobile/presenters to discover)";
              break;
            case "company_names":
              description = "Company names (use /api/mobile/presenters to discover)";
              break;
          }
          return {
            field: f.field,
            type: f.schema,
            description,
            ...(values.length > 0 ? { values } : {}),
          };
        });

      res.json({
        filters: filterFields,
        types: {
          description: "Filter results by entity type. Pass as array in 'types' field of the search request body.",
          values: ["event", "person", "company"],
          default: "all types returned when not specified",
        },
        backends: [
          { id: "qdrant", description: "Semantic vector search with optional BGE reranking (default)", supportsFilters: true },
          { id: "r2", description: "Cloudflare AutoRAG document search", supportsFilters: false },
        ],
      });
    } catch (err: any) {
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

  app.post("/api/mobile/llm", async (req, res) => {
    try {
      const { query, messages: inputMessages, model, system, max_tokens } = req.body;

      let conversationMessages: Array<{ role: "user" | "assistant"; content: string }>;

      if (Array.isArray(inputMessages) && inputMessages.length > 0) {
        conversationMessages = inputMessages
          .filter((m: any) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))
          .map((m: any) => ({ role: m.role, content: m.content }));
        if (conversationMessages.length === 0) {
          return res.status(400).json({ message: "messages array must contain at least one valid message with role ('user' or 'assistant') and content" });
        }
      } else if (query && typeof query === "string") {
        conversationMessages = [{ role: "user", content: query }];
      } else {
        return res.status(400).json({ message: "Either 'query' (string) or 'messages' (array) is required" });
      }

      const selectedModel = (typeof model === "string" && model.trim()) ? model.trim() : "claude-sonnet-4-5";
      const maxTokens = (typeof max_tokens === "number" && max_tokens > 0) ? max_tokens : 4096;

      const client = getLLMClient();
      const createParams: any = {
        model: selectedModel,
        max_tokens: maxTokens,
        messages: conversationMessages,
      };
      if (system && typeof system === "string") {
        createParams.system = system;
      }

      const message = await client.messages.create(createParams);

      const textContent = message.content
        .filter((block: any) => block.type === "text")
        .map((block: any) => block.text)
        .join("");

      res.json({
        success: true,
        model: selectedModel,
        response: textContent,
        messages: [
          ...conversationMessages,
          { role: "assistant", content: textContent },
        ],
        usage: {
          inputTokens: message.usage?.input_tokens,
          outputTokens: message.usage?.output_tokens,
        },
        stopReason: message.stop_reason,
      });
    } catch (err: any) {
      console.error("Mobile LLM error:", err.message);
      res.status(500).json({ message: err.message });
    }
  });

  // === SAVED SPEAKERS ===
  app.get("/api/mobile/me/saved-speakers", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json([]);
      }
      const saved = await storage.getSavedSpeakers(req.auth.profile.id);
      const enrichedSpeakers = await Promise.all(
        saved.map(async (s) => {
          try {
            const detail = await storage.getPresenterByName(s.speakerName);
            return {
              speakerName: s.speakerName,
              speakerCompany: s.speakerCompany,
              savedAt: s.savedAt,
              speaker: detail.speaker ? {
                name: detail.speaker.name,
                title: detail.speaker.title || "",
                company: detail.speaker.company || "",
                imageUrl: detail.speaker.imageUrl || "",
                profileUrl: detail.speaker.profileUrl || "",
                bio: detail.speaker.bio || "",
                speakerType: detail.speaker.speakerType || "",
              } : null,
              eventCount: detail.events.length,
              enrichment: detail.enrichment ? {
                summary: detail.enrichment.summary,
                keyInterests: detail.enrichment.keyInterests,
                personLocation: detail.enrichment.personLocation,
                linkedinUrl: detail.enrichment.linkedinUrl,
                companySummary: detail.enrichment.companySummary,
                companyLocation: detail.enrichment.companyLocation,
                companyWebsite: detail.enrichment.companyWebsite,
              } : null,
            };
          } catch {
            return {
              speakerName: s.speakerName,
              speakerCompany: s.speakerCompany,
              savedAt: s.savedAt,
              speaker: null,
              eventCount: 0,
              enrichment: null,
            };
          }
        }),
      );
      res.json(enrichedSpeakers);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/mobile/me/saved-speakers", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to save speakers" });
      }
      const parsed = saveSpeakerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten().fieldErrors });
      }
      const { speakerName, speakerCompany } = parsed.data;
      const saved = await storage.saveSpeaker(req.auth.profile.id, speakerName, speakerCompany || undefined);
      res.status(201).json(saved);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/mobile/me/saved-speakers/:speakerName", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to unsave speakers" });
      }
      const speakerName = decodeURIComponent(req.params.speakerName as string);
      const removed = await storage.unsaveSpeaker(req.auth.profile.id, speakerName);
      if (!removed) {
        return res.status(404).json({ message: "Saved speaker not found" });
      }
      res.json({ message: "Speaker unsaved" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/me/saved-speakers/:speakerName/check", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json({ saved: false });
      }
      const speakerName = decodeURIComponent(req.params.speakerName as string);
      const saved = await storage.isSpeakerSaved(req.auth.profile.id, speakerName);
      res.json({ saved });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // === SAVED COMPANIES ===
  app.get("/api/mobile/me/saved-companies", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json([]);
      }
      const saved = await storage.getSavedCompanies(req.auth.profile.id);
      const enrichedCompanies = await Promise.all(
        saved.map(async (s) => {
          try {
            const detail = await storage.getCompanyByName(s.companyName);
            return {
              companyName: s.companyName,
              savedAt: s.savedAt,
              speakerCount: detail.speakers.length,
              eventCount: detail.events.length,
              speakers: detail.speakers.slice(0, 5).map(sp => ({
                name: sp.name,
                title: sp.title || "",
                imageUrl: sp.imageUrl || "",
              })),
              enrichment: detail.enrichment ? {
                companySummary: detail.enrichment.companySummary,
                companyLocation: detail.enrichment.companyLocation,
                companyWebsite: detail.enrichment.companyWebsite,
              } : null,
            };
          } catch {
            return {
              companyName: s.companyName,
              savedAt: s.savedAt,
              speakerCount: 0,
              eventCount: 0,
              speakers: [],
              enrichment: null,
            };
          }
        }),
      );
      res.json(enrichedCompanies);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/mobile/me/saved-companies", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to save companies" });
      }
      const parsed = saveCompanySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten().fieldErrors });
      }
      const { companyName } = parsed.data;
      const saved = await storage.saveCompany(req.auth.profile.id, companyName);
      res.status(201).json(saved);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/mobile/me/saved-companies/:companyName", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to unsave companies" });
      }
      const companyName = decodeURIComponent(req.params.companyName as string);
      const removed = await storage.unsaveCompany(req.auth.profile.id, companyName);
      if (!removed) {
        return res.status(404).json({ message: "Saved company not found" });
      }
      res.json({ message: "Company unsaved" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/me/saved-companies/:companyName/check", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json({ saved: false });
      }
      const companyName = decodeURIComponent(req.params.companyName as string);
      const saved = await storage.isCompanySaved(req.auth.profile.id, companyName);
      res.json({ saved });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // === QUIZ / PREFERENCES ===
  app.get("/api/mobile/me/quiz", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json({ completed: false, responses: null });
      }
      const prefs = req.auth.profile.preferences as any || {};
      const quiz = prefs.quizResponses || null;
      res.json({
        completed: !!quiz?.completedAt,
        responses: quiz,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.put("/api/mobile/me/quiz", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to update quiz" });
      }
      const parsed = quizResponsesSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid quiz data", errors: parsed.error.flatten().fieldErrors });
      }
      const quizData = parsed.data;

      const quizResponses: any = { ...quizData };
      quizResponses.lastUpdatedAt = new Date().toISOString();
      if (quizData.completed) {
        quizResponses.completedAt = new Date().toISOString();
      }
      delete quizResponses.completed;

      const topLevelPrefs: any = {};
      if (quizResponses.interests) topLevelPrefs.interests = quizResponses.interests;
      if (quizResponses.preferredTracks) topLevelPrefs.preferredTracks = quizResponses.preferredTracks;
      if (quizResponses.preferredEventTypes) topLevelPrefs.preferredEventTypes = quizResponses.preferredEventTypes;
      if (quizResponses.preferredTags) topLevelPrefs.preferredTags = quizResponses.preferredTags;

      const updated = await storage.updateUserPreferences(req.auth.profile.id, {
        ...topLevelPrefs,
        quizResponses,
      });
      if (!updated) {
        return res.status(404).json({ message: "Profile not found" });
      }
      const updatedPrefs = updated.preferences as any || {};
      res.json({
        completed: !!updatedPrefs.quizResponses?.completedAt,
        responses: updatedPrefs.quizResponses || null,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // === USER PROFILE ===
  app.get("/api/mobile/me", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json({ profile: null, email: null, authenticated: false });
      }
      res.json({
        profile: req.auth.profile,
        email: req.auth.email,
        authenticated: true,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/mobile/me", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to update profile" });
      }
      const updates = { ...req.body };
      delete updates.id;
      delete updates.email;
      delete updates.createdAt;
      delete updates.updatedAt;
      const profile = await storage.updateUserProfile(req.auth.profile.id, updates);
      res.json(profile);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/me/saved-events", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json([]);
      }
      const events = await storage.getSavedEvents(req.auth.profile.id);
      res.json(events.map(formatEvent));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/mobile/me/saved-events", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to save events" });
      }
      const { eventId } = req.body;
      if (!eventId) {
        return res.status(400).json({ message: "eventId is required" });
      }
      const event = await storage.getEventById(eventId);
      if (!event) {
        return res.status(404).json({ message: "Event not found" });
      }
      const saved = await storage.saveEvent(req.auth.profile.id, eventId);
      res.status(201).json(saved);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/mobile/me/saved-events/:eventId", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ message: "Authentication required to unsave events" });
      }
      const removed = await storage.unsaveEvent(req.auth.profile.id, req.params.eventId as string);
      if (!removed) {
        return res.status(404).json({ message: "Saved event not found" });
      }
      res.json({ message: "Event unsaved" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/me/saved-events/:eventId/check", optionalAuth, async (req, res) => {
    try {
      if (!req.auth) {
        return res.json({ saved: false });
      }
      const saved = await storage.isEventSaved(req.auth.profile.id, req.params.eventId as string);
      res.json({ saved });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  const itineraryProfileSchema = z.object({
    name: z.string().max(200).optional(),
    role: z.string().max(200).optional(),
    company: z.string().max(200).optional(),
    bio: z.string().max(2000).optional(),
    interests: z.array(z.string().max(200)).max(50).optional(),
    preferredTracks: z.array(z.string().max(200)).max(30).optional(),
    preferredEventTypes: z.array(z.string().max(200)).max(20).optional(),
    preferredTags: z.array(z.string().max(200)).max(50).optional(),
    primaryGoals: z.array(z.string().max(500)).max(20).optional(),
    networkingPreference: z.string().max(200).optional(),
    scheduleStyle: z.string().max(200).optional(),
    experienceLevel: z.string().max(200).optional(),
    attendeeType: z.string().max(200).optional(),
  });

  const itineraryRequestSchema = z.object({
    userProfileId: z.string().max(200).optional(),
    additionalInstructions: z.string().max(2000).optional(),
    dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(15).optional(),
    maxEventsPerDay: z.number().int().min(1).max(15).optional(),
    preferredStartTime: z.string().max(20).optional(),
    preferredEndTime: z.string().max(20).optional(),
    excludeEventIds: z.array(z.string().max(200)).max(200).optional(),
    profile: itineraryProfileSchema.optional(),
  });

  app.post("/api/mobile/itinerary/generate", optionalAuth, async (req, res) => {
    try {
      if (!isQdrantConfigured()) {
        return res.status(503).json({
          message: "Itinerary generation requires Qdrant vector search to be configured.",
        });
      }

      const parsed = itineraryRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          message: "Invalid request body",
          errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
        });
      }

      const body = parsed.data;

      const itineraryRequest: ItineraryRequest = {
        userProfileId: req.auth?.profile?.id || body.userProfileId,
        additionalInstructions: body.additionalInstructions,
        dates: body.dates,
        maxEventsPerDay: body.maxEventsPerDay,
        preferredStartTime: body.preferredStartTime,
        preferredEndTime: body.preferredEndTime,
        excludeEventIds: body.excludeEventIds,
        profile: body.profile,
      };

      if (!itineraryRequest.userProfileId && !itineraryRequest.profile) {
        return res.status(400).json({
          message: "Either authenticate with a user profile or provide a 'profile' object in the request body.",
        });
      }

      await runItineraryAgent(itineraryRequest, res);
    } catch (err: any) {
      if (!res.headersSent) {
        res.status(500).json({ message: err.message || "Internal server error" });
      }
    }
  });

  app.post("/api/mobile/icebreaker", optionalAuth, async (req, res) => {
    try {
      const { speakerName, speakerCompany, speakerId, query, usePerplexity } = req.body;

      if (!speakerName || typeof speakerName !== "string" || !speakerName.trim()) {
        return res.status(400).json({ message: "speakerName is required" });
      }

      const userId = (req as any).auth?.profile?.id || undefined;

      const result = await generateIcebreakers({
        userId,
        speakerName: speakerName.trim(),
        speakerCompany: speakerCompany || undefined,
        speakerId: speakerId ? Number(speakerId) : undefined,
        query: query || undefined,
        usePerplexity: usePerplexity !== false,
      });

      res.json(result);
    } catch (err: any) {
      console.error(`[icebreaker] Mobile icebreaker generation failed: ${err.message}`);
      res.status(500).json({ message: err.message });
    }
  });

  const addContactSchema = z.object({
    email: z.string().email().min(1),
    firstName: z.string().max(200).optional(),
    lastName: z.string().max(200).optional(),
    companyName: z.string().max(500).optional(),
    companyUrl: z.string().url().max(1000).optional().or(z.literal("")),
    phone: z.string().max(50).optional(),
  });

  app.post("/api/mobile/contacts", optionalAuth, async (req, res) => {
    try {
      const parsed = addContactSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid input", errors: parsed.error.errors });
      }

      const { email, firstName, lastName, companyName, companyUrl, phone } = parsed.data;
      const { local, domain } = parseEmail(email);

      if (!local || !domain) {
        return res.status(400).json({ message: "Invalid email address format" });
      }

      if (!isPerplexityConfiguredForContacts()) {
        return res.status(503).json({ message: "Perplexity API is not configured. Contact enrichment is unavailable." });
      }

      const userProfileId = (req as any).auth?.profile?.id || null;

      const contact = await storage.createContact({
        email: email.toLowerCase().trim(),
        emailLocal: local,
        emailDomain: domain,
        firstName: firstName || null,
        lastName: lastName || null,
        companyName: companyName || null,
        companyUrl: (companyUrl && companyUrl.length > 0) ? companyUrl : null,
        phone: phone || null,
        userProfileId,
        enrichmentData: null,
        enrichmentStatus: "pending",
        enrichmentCitations: null,
      });

      enrichContact(contact.id).catch((err) => {
        console.error(`[contacts] Background enrichment failed for ${contact.id}: ${err.message}`);
      });

      res.status(201).json({
        id: contact.id,
        email: contact.email,
        emailLocal: contact.emailLocal,
        emailDomain: contact.emailDomain,
        firstName: contact.firstName,
        lastName: contact.lastName,
        companyName: contact.companyName,
        companyUrl: contact.companyUrl,
        phone: contact.phone,
        enrichmentStatus: contact.enrichmentStatus,
        message: "Contact created. Enrichment is processing in the background.",
      });
    } catch (err: any) {
      console.error(`[contacts] Failed to create contact: ${err.message}`);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mobile/contacts/:id", optionalAuth, async (req, res) => {
    try {
      const contact = await storage.getContactById(req.params.id);
      if (!contact) {
        return res.status(404).json({ message: "Contact not found" });
      }
      res.json(contact);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/contacts", async (_req, res) => {
    try {
      const allContacts = await storage.getAllContacts();
      res.json(allContacts);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/contacts/:id", async (req, res) => {
    try {
      const contact = await storage.getContactById(req.params.id);
      if (!contact) {
        return res.status(404).json({ message: "Contact not found" });
      }
      res.json(contact);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/contacts", async (req, res) => {
    try {
      const parsed = addContactSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid input", errors: parsed.error.errors });
      }

      const { email, firstName, lastName, companyName, companyUrl, phone } = parsed.data;
      const { local, domain } = parseEmail(email);

      if (!local || !domain) {
        return res.status(400).json({ message: "Invalid email address format" });
      }

      if (!isPerplexityConfiguredForContacts()) {
        return res.status(503).json({ message: "Perplexity API is not configured. Contact enrichment is unavailable." });
      }

      const contact = await storage.createContact({
        email: email.toLowerCase().trim(),
        emailLocal: local,
        emailDomain: domain,
        firstName: firstName || null,
        lastName: lastName || null,
        companyName: companyName || null,
        companyUrl: (companyUrl && companyUrl.length > 0) ? companyUrl : null,
        phone: phone || null,
        userProfileId: null,
        enrichmentData: null,
        enrichmentStatus: "pending",
        enrichmentCitations: null,
      });

      enrichContact(contact.id).catch((err) => {
        console.error(`[contacts] Background enrichment failed for ${contact.id}: ${err.message}`);
      });

      res.status(201).json({
        id: contact.id,
        email: contact.email,
        enrichmentStatus: contact.enrichmentStatus,
        message: "Contact created. Enrichment is processing in the background.",
      });
    } catch (err: any) {
      console.error(`[contacts] Failed to create contact: ${err.message}`);
      res.status(500).json({ message: err.message });
    }
  });
}
