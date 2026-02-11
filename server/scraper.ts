import { storage } from "./storage";
import type { InsertSxswEvent, SpeakerInfo } from "@shared/schema";
import { log } from "./index";
import { randomUUID } from "crypto";

const BASE_URL = "https://schedule.sxsw.com";
const YEAR = "2026";
const DELAY_MS = 300;
const BATCH_SIZE = 10;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getCsrfTokenAndCookies(): Promise<{
  csrfToken: string;
  cookies: string;
}> {
  const res = await fetch(`${BASE_URL}/${YEAR}/search/event`, {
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
  csrfToken: string,
  cookies: string,
): Promise<SearchHit[]> {
  const res = await fetch(`${BASE_URL}/${YEAR}/search`, {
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
  eventId: string,
): Promise<EventApiResponse | null> {
  try {
    const res = await fetch(
      `${BASE_URL}/api/web/${YEAR}/events/${eventId}`,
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
  searchHit?: SearchHit,
): InsertSxswEvent {
  const speakers: SpeakerInfo[] = (api.contributors || []).map((c) => ({
    name: c.name,
    title: c.title || undefined,
    company: c.company || undefined,
    imageUrl: c.image?.url || undefined,
    profileUrl: c.entity_id
      ? `${BASE_URL}/${YEAR}/contributors/${c.entity_id}`
      : undefined,
    entityId: c.entity_id || undefined,
    bio: c.details || undefined,
    speakerType: c.speaker_type || undefined,
  }));

  const tags: string[] = [];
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
    venueUrl = `${BASE_URL}/${YEAR}/venues/${api.venue.id}`;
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
    eventUrl: `${BASE_URL}/${YEAR}/events/${api.event_id || api.id}`,
    tags: tags.length > 0 ? [...new Set(tags)] : undefined,
    tracks: tracks.length > 0 ? [...new Set(tracks)] : undefined,
    speakers: speakers.length > 0 ? speakers : undefined,
    imageUrl: api.image?.url || searchHit?._source?.thumbnail_url || undefined,
    presentedBy: api.presented_by || searchHit?._source?.presented_by || undefined,
    r2Uploaded: false,
    r2Key: undefined,
  };
}

let activeScrapeJobId: string | null = null;

export async function isScrapingActive(): Promise<boolean> {
  if (!activeScrapeJobId) return false;
  const job = await storage.getLatestScrapeJob();
  return job?.status === "running" || job?.status === "scraping_details";
}

export async function startScraping(): Promise<string> {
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

  scrapeAll(job.id).catch((err) => {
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

async function scrapeAll(jobId: string) {
  log("Starting SXSW event scraping via API...", "scraper");

  let errors = 0;
  const errorMessages: string[] = [];

  log("Getting CSRF token...", "scraper");
  const { csrfToken, cookies } = await getCsrfTokenAndCookies();
  log("Got CSRF token, fetching event listing...", "scraper");

  const hits = await fetchAllEventIds(csrfToken, cookies);
  log(`Found ${hits.length} events in search results`, "scraper");

  await storage.updateScrapeJob(jobId, {
    status: "scraping_details",
    totalEvents: hits.length,
  });

  const hitMap = new Map<string, SearchHit>();
  for (const hit of hits) {
    hitMap.set(hit._id, hit);
  }

  let scraped = 0;
  const eventIds = hits.map((h) => h._id);

  for (let i = 0; i < eventIds.length; i += BATCH_SIZE) {
    const batch = eventIds.slice(i, i + BATCH_SIZE);
    const promises = batch.map(async (eventId) => {
      try {
        const details = await fetchEventDetails(eventId);
        if (details) {
          const event = apiResponseToEvent(details, hitMap.get(eventId));
          await storage.upsertEvent(event);
          return { success: true };
        } else {
          const searchHit = hitMap.get(eventId);
          if (searchHit) {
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
                ? `${BASE_URL}/${YEAR}/venues/${searchHit._source.venue.id}`
                : undefined,
              eventType: searchHit._source.event_type || searchHit._source.format || undefined,
              eventUrl: `${BASE_URL}/${YEAR}/events/${eventId}`,
              tags: searchHit._source.credential_types || undefined,
              tracks: undefined,
              speakers: undefined,
              imageUrl: searchHit._source.thumbnail_url || undefined,
              presentedBy: searchHit._source.presented_by || undefined,
              r2Uploaded: false,
              r2Key: undefined,
            };
            await storage.upsertEvent(fallback);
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
        scraped++;
      } else {
        errors++;
        if (r.error) errorMessages.push(r.error);
      }
    }

    if ((i + BATCH_SIZE) % 50 === 0 || i + BATCH_SIZE >= eventIds.length) {
      await storage.updateScrapeJob(jobId, {
        scrapedEvents: scraped,
        errors,
        errorMessages: errorMessages.slice(-100),
      });
      log(
        `Progress: ${scraped}/${eventIds.length} scraped, ${errors} errors`,
        "scraper",
      );
    }

    await delay(DELAY_MS);
  }

  await storage.updateScrapeJob(jobId, {
    status: "completed",
    scrapedEvents: scraped,
    errors,
    errorMessages: errorMessages.slice(-100),
    completedAt: new Date(),
  });

  activeScrapeJobId = null;
  log(
    `Scraping complete. ${scraped} events scraped, ${errors} errors.`,
    "scraper",
  );
}
