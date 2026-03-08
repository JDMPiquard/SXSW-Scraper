import { storage } from "./storage";
import type { InsertSxswEvent, SpeakerInfo } from "@shared/schema";
import { log } from "./index";
import { randomUUID } from "crypto";

const SXSW_BASE_URL = "https://schedule.sxsw.com";
const EDU_BASE_URL = "https://schedule.sxswedu.com";
const YEAR = "2026";
const DELAY_MS = 300;
const BATCH_SIZE = 10;

interface ScrapeSource {
  baseUrl: string;
  source: "SXSW" | "EDU";
  label: string;
}

const SCRAPE_SOURCES: ScrapeSource[] = [
  { baseUrl: SXSW_BASE_URL, source: "SXSW", label: "SXSW" },
  { baseUrl: EDU_BASE_URL, source: "EDU", label: "SXSW EDU" },
];

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getCsrfTokenAndCookies(baseUrl: string): Promise<{
  csrfToken: string;
  cookies: string;
}> {
  const res = await fetch(`${baseUrl}/${YEAR}/search/event`, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html",
    },
  });

  const html = await res.text();
  const csrfMatch = html.match(/csrf-token"\s+content="([^"]+)"/);
  if (!csrfMatch) throw new Error("Could not extract CSRF token");

  let setCookies: string[] = [];
  if (typeof res.headers.getSetCookie === "function") {
    setCookies = res.headers.getSetCookie();
  } else {
    const raw = res.headers.get("set-cookie");
    if (raw) setCookies = raw.split(/,(?=\s*\w+=)/);
  }
  const cookieStr = setCookies
    .map((c) => c.split(";")[0])
    .join("; ");

  return { csrfToken: csrfMatch[1], cookies: cookieStr };
}

interface SearchHit {
  _id: string;
  _source: {
    name: string;
    date: string;
    event_id: string;
    event_type: string;
    venue?: { root?: string; name?: string; id?: string };
    start_time: string;
    end_time: string;
    presented_by?: string;
    format?: string;
    thumbnail_url?: string;
    links?: Array<{ label: string; value: string; filter?: any }>;
    credential_types?: string[];
  };
  type: string;
}

async function fetchAllEventIds(
  baseUrl: string,
  csrfToken: string,
  cookies: string,
): Promise<SearchHit[]> {
  const res = await fetch(`${baseUrl}/${YEAR}/search`, {
    method: "POST",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
      Cookie: cookies,
    },
    body: JSON.stringify({
      term: "",
      filters: [],
      models: ["event"],
    }),
  });

  if (!res.ok) {
    throw new Error(`Search API returned ${res.status}`);
  }

  const data = await res.json();
  return data.hits || [];
}

interface EventApiResponse {
  id: string;
  event_id: string;
  name: string;
  track?: string;
  focus_area?: string;
  category?: string;
  event_type?: string;
  format?: string;
  genre?: string;
  subgenre?: string;
  presented_by?: string;
  date?: string;
  start_time?: string;
  end_time?: string;
  description?: string;
  long_description?: string;
  image?: { url?: string; alt_text?: string } | null;
  venue?: {
    name?: string;
    root_name?: string;
    parent_venue_name?: string;
    address?: string;
    id?: string;
    location?: {
      address?: string;
      lat_lon?: [number, number];
      city?: string;
      state?: string;
      name?: string;
    };
    root?: {
      name?: string;
      id?: string;
    };
  } | null;
  contributors?: Array<{
    name: string;
    title?: string;
    company?: string;
    image?: { url?: string } | null;
    entity_id?: number;
    speaker_type?: string;
    details?: string;
  }>;
  credentials?: Array<{ name: string; type: string }>;
  tags?: Array<{ name: string }> | string[];
  hash_tags?: string[];
  experience_level?: string;
  accessibility?: string[];
  summit?: string;
  summit_display_name?: string;
  track_display_name?: string;
  subdiscipline?: string;
  recommended_ids?: string[];
  search_conversions?: any;
}

async function fetchEventDetails(
  baseUrl: string,
  eventId: string,
): Promise<EventApiResponse | null> {
  try {
    const res = await fetch(
      `${baseUrl}/api/web/${YEAR}/events/${eventId}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
          Accept: "application/json",
        },
      },
    );

    if (!res.ok) {
      if (res.status === 404) return null;
      throw new Error(`API returned ${res.status}`);
    }

    return await res.json();
  } catch (err) {
    return null;
  }
}

function formatTime(isoStr?: string): string | undefined {
  if (!isoStr) return undefined;
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "America/Chicago",
    });
  } catch {
    return undefined;
  }
}

function formatDate(dateStr?: string): string | undefined {
  if (!dateStr) return undefined;
  try {
    const d = new Date(dateStr + "T12:00:00");
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function apiResponseToEvent(
  api: EventApiResponse,
  searchHit: SearchHit | undefined,
  baseUrl: string,
  source: "SXSW" | "EDU",
): InsertSxswEvent {
  const speakers: SpeakerInfo[] = (api.contributors || []).map((c) => ({
    name: c.name,
    title: c.title || undefined,
    company: c.company || undefined,
    imageUrl: c.image?.url || undefined,
    profileUrl: c.entity_id
      ? `${baseUrl}/${YEAR}/contributors/${c.entity_id}`
      : undefined,
    entityId: c.entity_id || undefined,
    bio: c.details || undefined,
    speakerType: c.speaker_type || undefined,
  }));

  const tags: string[] = [];
  if (source === "EDU") {
    tags.push("EDU");
  }
  if (api.tags) {
    api.tags.forEach((t) => {
      if (typeof t === "string") tags.push(t);
      else if (t?.name) tags.push(t.name);
    });
  }
  if (api.hash_tags) {
    api.hash_tags.forEach((h) => tags.push(h));
  }

  const tracks: string[] = [];
  if (api.track) tracks.push(api.track);
  if (api.track_display_name && api.track_display_name !== api.track) {
    tracks.push(api.track_display_name);
  }
  if (api.focus_area) tracks.push(api.focus_area);
  if (api.summit_display_name) tracks.push(api.summit_display_name);

  let venueName = "";
  let venueBuilding: string | undefined;
  let venueAddress: string | undefined;
  let venueLat: string | undefined;
  let venueLon: string | undefined;

  if (api.venue) {
    venueName = api.venue.name || "";
    venueBuilding = api.venue.parent_venue_name || api.venue.root?.name || api.venue.location?.name || undefined;
    if (api.venue.location) {
      const loc = api.venue.location;
      const addrParts = [loc.address, loc.city, loc.state].filter(Boolean);
      venueAddress = addrParts.join(", ") || undefined;
      if (loc.lat_lon && loc.lat_lon.length === 2) {
        venueLat = String(loc.lat_lon[0]);
        venueLon = String(loc.lat_lon[1]);
      }
    }
  }
  if (!venueName && searchHit?._source?.venue) {
    const sv = searchHit._source.venue;
    venueName = sv.name || "";
    venueBuilding = sv.root || undefined;
  }

  let venueUrl: string | undefined;
  if (api.venue?.id) {
    venueUrl = `${baseUrl}/${YEAR}/venues/${api.venue.id}`;
  }

  const eventType =
    api.category || api.format || api.event_type || searchHit?._source?.event_type;

  const description = api.long_description || api.description || "";

  const credentials = (api.credentials || []).map((c) => c.name);
  if (credentials.length > 0) {
    tags.push(...credentials.map((c) => `Badge: ${c}`));
  }

  if (api.experience_level) tags.push(`Level: ${api.experience_level}`);
  if (api.subdiscipline) tags.push(api.subdiscipline);

  return {
    id: randomUUID(),
    eventId: api.event_id || api.id,
    title: api.name,
    description: description || undefined,
    date: formatDate(api.date) || searchHit?._source?.date || undefined,
    startTime: formatTime(api.start_time),
    endTime: formatTime(api.end_time),
    venue: venueName || undefined,
    venueBuilding,
    venueAddress,
    venueLat,
    venueLon,
    venueUrl,
    eventType: eventType || undefined,
    eventUrl: `${baseUrl}/${YEAR}/events/${api.event_id || api.id}`,
    tags: tags.length > 0 ? [...new Set(tags)] : undefined,
    tracks: tracks.length > 0 ? [...new Set(tracks)] : undefined,
    speakers: speakers.length > 0 ? speakers : undefined,
    imageUrl: api.image?.url || searchHit?._source?.thumbnail_url || undefined,
    presentedBy: api.presented_by || searchHit?._source?.presented_by || undefined,
    r2Uploaded: false,
    r2Key: undefined,
    source,
  };
}

let activeScrapeJobId: string | null = null;
let cancelScrapingRequested = false;

export async function isScrapingActive(): Promise<boolean> {
  if (!activeScrapeJobId) return false;
  const job = await storage.getLatestScrapeJob();
  return job?.status === "running" || job?.status === "scraping_details";
}

export async function cancelScraping(): Promise<boolean> {
  if (!activeScrapeJobId) return false;
  cancelScrapingRequested = true;
  log("Cancellation requested for official scraping job.", "scraper");
  const jobId = activeScrapeJobId;
  await storage.updateScrapeJob(jobId, {
    status: "completed",
    completedAt: new Date(),
  });
  activeScrapeJobId = null;
  return true;
}

export async function startScraping(sourceOnly?: "SXSW" | "EDU"): Promise<string> {
  if (await isScrapingActive()) {
    throw new Error("A scraping job is already running");
  }

  const job = await storage.createScrapeJob({
    status: "running",
    totalEvents: 0,
    scrapedEvents: 0,
    uploadedEvents: 0,
    errors: 0,
    errorMessages: [],
  });

  activeScrapeJobId = job.id;
  cancelScrapingRequested = false;

  scrapeAllSources(job.id, sourceOnly).catch((err) => {
    log(`Scraping failed: ${err.message}`, "scraper");
    storage.updateScrapeJob(job.id, {
      status: "failed",
      completedAt: new Date(),
      errorMessages: [err.message],
    });
    activeScrapeJobId = null;
  });

  return job.id;
}

async function scrapeSource(
  src: ScrapeSource,
  jobId: string,
  existingEventIds: Set<string>,
  runningTotals: { scraped: number; errors: number; totalEvents: number; errorMessages: string[] },
) {
  log(`Starting ${src.label} event scraping via API...`, "scraper");

  log(`[${src.label}] Getting CSRF token...`, "scraper");
  const { csrfToken, cookies } = await getCsrfTokenAndCookies(src.baseUrl);
  log(`[${src.label}] Got CSRF token, fetching event listing...`, "scraper");

  const hits = await fetchAllEventIds(src.baseUrl, csrfToken, cookies);
  log(`[${src.label}] Found ${hits.length} events in search results`, "scraper");

  const hitMap = new Map<string, SearchHit>();
  for (const hit of hits) {
    hitMap.set(hit._id, hit);
  }

  const eventIds = hits.map((h) => h._id);
  let skipped = 0;
  const newEventIds = eventIds.filter((id) => {
    if (existingEventIds.has(id)) {
      skipped++;
      return false;
    }
    return true;
  });

  if (skipped > 0) {
    log(`[${src.label}] Skipping ${skipped} events already scraped from another source`, "scraper");
  }

  runningTotals.totalEvents += newEventIds.length;
  await storage.updateScrapeJob(jobId, {
    status: "scraping_details",
    totalEvents: runningTotals.totalEvents,
  });

  for (let i = 0; i < newEventIds.length; i += BATCH_SIZE) {
    if (cancelScrapingRequested) {
      log(`[${src.label}] Scraping cancelled by user.`, "scraper");
      return;
    }
    const batch = newEventIds.slice(i, i + BATCH_SIZE);
    const promises = batch.map(async (eventId) => {
      try {
        const details = await fetchEventDetails(src.baseUrl, eventId);
        if (details) {
          const event = apiResponseToEvent(details, hitMap.get(eventId), src.baseUrl, src.source);
          await storage.upsertEvent(event);
          existingEventIds.add(eventId);
          return { success: true };
        } else {
          const searchHit = hitMap.get(eventId);
          if (searchHit) {
            const fallbackTags: string[] = [];
            if (src.source === "EDU") fallbackTags.push("EDU");
            if (searchHit._source.credential_types) fallbackTags.push(...searchHit._source.credential_types);

            const fallback: InsertSxswEvent = {
              id: randomUUID(),
              eventId,
              title: searchHit._source.name,
              description: undefined,
              date: formatDate(searchHit._source.date),
              startTime: formatTime(searchHit._source.start_time),
              endTime: formatTime(searchHit._source.end_time),
              venue: searchHit._source.venue?.name || searchHit._source.venue?.root || undefined,
              venueUrl: searchHit._source.venue?.id
                ? `${src.baseUrl}/${YEAR}/venues/${searchHit._source.venue.id}`
                : undefined,
              eventType: searchHit._source.event_type || searchHit._source.format || undefined,
              eventUrl: `${src.baseUrl}/${YEAR}/events/${eventId}`,
              tags: fallbackTags.length > 0 ? fallbackTags : undefined,
              tracks: undefined,
              speakers: undefined,
              imageUrl: searchHit._source.thumbnail_url || undefined,
              presentedBy: searchHit._source.presented_by || undefined,
              r2Uploaded: false,
              r2Key: undefined,
              source: src.source,
            };
            await storage.upsertEvent(fallback);
            existingEventIds.add(eventId);
            return { success: true };
          }
          return { success: false, error: `No data for ${eventId}` };
        }
      } catch (err: any) {
        return { success: false, error: `${eventId}: ${err.message}` };
      }
    });

    const results = await Promise.all(promises);
    for (const r of results) {
      if (r.success) {
        runningTotals.scraped++;
      } else {
        runningTotals.errors++;
        if (r.error) runningTotals.errorMessages.push(r.error);
      }
    }

    if ((i + BATCH_SIZE) % 50 === 0 || i + BATCH_SIZE >= newEventIds.length) {
      await storage.updateScrapeJob(jobId, {
        scrapedEvents: runningTotals.scraped,
        errors: runningTotals.errors,
        errorMessages: runningTotals.errorMessages.slice(-100),
      });
      log(
        `[${src.label}] Progress: ${runningTotals.scraped}/${runningTotals.totalEvents} scraped, ${runningTotals.errors} errors`,
        "scraper",
      );
    }

    await delay(DELAY_MS);
  }

  log(`[${src.label}] Source scraping complete.`, "scraper");
}

async function scrapeAllSources(jobId: string, sourceOnly?: "SXSW" | "EDU") {
  const runningTotals = {
    scraped: 0,
    errors: 0,
    totalEvents: 0,
    errorMessages: [] as string[],
  };

  const existingEventIds = new Set<string>();

  if (sourceOnly) {
    const dbEventIds = await storage.getAllEventIds();
    for (const id of dbEventIds) {
      existingEventIds.add(id);
    }
    log(`Pre-loaded ${dbEventIds.length} existing event IDs from database for deduplication`, "scraper");
  }

  const sources = sourceOnly
    ? SCRAPE_SOURCES.filter(s => s.source === sourceOnly)
    : SCRAPE_SOURCES;

  for (const src of sources) {
    if (cancelScrapingRequested) {
      log("Scraping cancelled by user before starting next source.", "scraper");
      break;
    }
    try {
      await scrapeSource(src, jobId, existingEventIds, runningTotals);
    } catch (err: any) {
      log(`[${src.label}] Source failed: ${err.message}`, "scraper");
      runningTotals.errors++;
      runningTotals.errorMessages.push(`${src.label}: ${err.message}`);
    }
  }

  log(
    `Scraping complete (all sources). ${runningTotals.scraped} events scraped, ${runningTotals.errors} errors.`,
    "scraper",
  );

  const { FEATURE_FLAGS } = await import("./feature-flags");
  if (FEATURE_FLAGS.AUTO_ENRICH_ON_SCRAPE) {
    try {
      const { autoEnrichAfterScrape } = await import("./auto-enrich");
      const enrichResult = await autoEnrichAfterScrape(jobId);
      log(
        `Auto-enrichment done: ${enrichResult.speakersEnriched} speakers, ${enrichResult.companiesEnriched} companies, ${enrichResult.errors} errors`,
        "scraper",
      );
    } catch (err: any) {
      log(`Auto-enrichment failed: ${err.message}`, "scraper");
    }
  } else {
    log("Auto-enrichment skipped (feature flag AUTO_ENRICH_ON_SCRAPE is disabled)", "scraper");
  }

  await storage.updateScrapeJob(jobId, {
    status: "completed",
    scrapedEvents: runningTotals.scraped,
    errors: runningTotals.errors,
    errorMessages: runningTotals.errorMessages.slice(-100),
    completedAt: new Date(),
  });

  activeScrapeJobId = null;
}
