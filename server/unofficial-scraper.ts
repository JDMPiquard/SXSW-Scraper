import * as cheerio from "cheerio";
import { storage } from "./storage";
import type { InsertSxswEvent, SpeakerInfo } from "@shared/schema";
import { log } from "./index";
import { randomUUID } from "crypto";
import {
  analyzeEventPage,
  preparePageContent,
  filterListingsFor2026,
  type LLMExtractedEvent,
} from "./llm-event-analyzer";

const RSVP_LIST_URL = "https://rsvpatx.com/rsvp-list";
const REQUEST_DELAY = 2000;
const BATCH_SIZE = 2;
const LLM_DELAY = 500;

const HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface FetchResult {
  $: cheerio.CheerioAPI;
  rawHtml: string;
}

async function fetchPage(url: string): Promise<FetchResult | null> {
  try {
    const resp = await fetch(url, {
      headers: HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) {
      log(`    Failed to fetch ${url}: HTTP ${resp.status}`, "unofficial");
      return null;
    }
    const rawHtml = await resp.text();
    return { $: cheerio.load(rawHtml), rawHtml };
  } catch (err: any) {
    log(`    Failed to fetch ${url}: ${err.message}`, "unofficial");
    return null;
  }
}

function detectPlatform(url: string): string {
  try {
    const domain = new URL(url).hostname.toLowerCase();
    if (domain.includes("eventbrite")) return "eventbrite";
    if (domain.includes("luma") || domain.includes("lu.ma")) return "luma";
    if (domain.includes("splashthat")) return "splashthat";
    if (domain.includes("swoogo")) return "swoogo";
    if (domain.includes("docs.google.com") || domain.includes("forms.google"))
      return "google_form";
    if (domain.includes("partiful")) return "partiful";
    return "generic";
  } catch {
    return "generic";
  }
}

function classifyEventType(
  title: string,
  description?: string,
): string {
  const text = `${title} ${description || ""}`.toLowerCase();

  if (
    text.includes("happy hour") ||
    text.includes("cocktail") ||
    text.includes("drinks") ||
    text.includes("mixer")
  )
    return "Networking / Happy Hour";
  if (
    text.includes("brunch") ||
    text.includes("breakfast") ||
    text.includes("lunch") ||
    text.includes("dinner")
  )
    return "Dining Event";
  if (
    text.includes("panel") ||
    text.includes("discussion") ||
    text.includes("fireside chat") ||
    text.includes("talk")
  )
    return "Panel / Discussion";
  if (text.includes("workshop") || text.includes("masterclass"))
    return "Workshop";
  if (
    text.includes("concert") ||
    text.includes("live music") ||
    text.includes("showcase") ||
    text.includes("dj set") ||
    text.includes("performance")
  )
    return "Music / Performance";
  if (text.includes("pitch") || text.includes("demo day"))
    return "Pitch / Demo";
  if (
    text.includes("party") ||
    text.includes("celebration") ||
    text.includes("bash") ||
    text.includes("soiree")
  )
    return "Party";
  if (
    text.includes("summit") ||
    text.includes("conference") ||
    text.includes("forum")
  )
    return "Summit / Conference";
  if (text.includes("house") || text.includes("lounge") || text.includes("pop-up"))
    return "Activation / Pop-Up";
  if (
    text.includes("screening") ||
    text.includes("premiere") ||
    text.includes("film")
  )
    return "Film / Screening";
  if (text.includes("wellness") || text.includes("yoga") || text.includes("meditation"))
    return "Wellness";
  if (text.includes("meetup") || text.includes("meet up") || text.includes("networking"))
    return "Networking / Happy Hour";

  return "Unofficial Event";
}

interface RawListing {
  title: string;
  rsvpUrl: string;
  platform: string;
  date?: string;
}

interface ScrapedEvent {
  title: string;
  description?: string;
  date?: string;
  dates?: string[];
  time?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  organizer?: string;
  price?: string;
  tags?: string[];
  rsvpUrl: string;
  platform: string;
  imageUrl?: string;
  llmEventType?: string;
  llmSpeakers?: { name: string; title?: string; company?: string }[];
}

function extractMetaTags(
  $: cheerio.CheerioAPI,
  event: Partial<ScrapedEvent>,
) {
  const ogTitle = $('meta[property="og:title"]').attr("content");
  if (ogTitle && !event.title) event.title = ogTitle.trim();

  const ogDesc = $('meta[property="og:description"]').attr("content");
  if (ogDesc && !event.description) event.description = ogDesc.trim();

  const ogImage = $('meta[property="og:image"]').attr("content");
  if (ogImage && !event.imageUrl) event.imageUrl = ogImage.trim();

  if (!event.description) {
    const metaDesc = $('meta[name="description"]').attr("content");
    if (metaDesc) event.description = metaDesc.trim();
  }
}

function extractJsonLd(
  $: cheerio.CheerioAPI,
  event: Partial<ScrapedEvent>,
): ScrapedEvent[] {
  const subEvents: ScrapedEvent[] = [];
  $('script[type="application/ld+json"]').each((_, script) => {
    try {
      const raw = $(script).html();
      if (!raw) return;
      const data = JSON.parse(raw);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (
          item["@type"] === "Event" ||
          item["@type"] === "SocialEvent" ||
          item["@type"] === "MusicEvent"
        ) {
          if (!event.title && item.name) event.title = item.name;
          if (!event.description && item.description)
            event.description = item.description;
          if (!event.date && item.startDate) event.date = item.startDate;
          if (!event.startTime && item.startDate && item.startDate.includes("T")) {
            const timePart = item.startDate
              .split("T")[1]
              ?.split("+")[0]
              ?.split("Z")[0];
            if (timePart) event.startTime = timePart;
          }
          if (!event.endTime && item.endDate && item.endDate.includes("T")) {
            const timePart = item.endDate
              .split("T")[1]
              ?.split("+")[0]
              ?.split("Z")[0];
            if (timePart) event.endTime = timePart;
          }
          if (!event.location) {
            const loc = item.location;
            if (loc && typeof loc === "object") {
              const parts: string[] = [];
              if (loc.name) parts.push(loc.name);
              const addr = loc.address;
              if (addr && typeof addr === "object") {
                for (const f of [
                  "streetAddress",
                  "addressLocality",
                  "addressRegion",
                ]) {
                  if (addr[f]) parts.push(addr[f]);
                }
              } else if (typeof addr === "string") {
                parts.push(addr);
              }
              if (parts.length) event.location = parts.join(", ");
            }
          }
          if (!event.organizer) {
            const org = item.organizer;
            if (org && typeof org === "object" && org.name)
              event.organizer = org.name;
            else if (typeof org === "string") event.organizer = org;
          }
          if (!event.price) {
            const offers = item.offers;
            if (offers && typeof offers === "object" && !Array.isArray(offers) && offers.price) {
              const currency = offers.priceCurrency || "";
              event.price = `${currency} ${offers.price}`.trim();
            } else if (Array.isArray(offers) && offers.length) {
              const prices = offers
                .filter((o: any) => o.price != null)
                .map((o: any) => String(o.price));
              if (prices.length) event.price = [...new Set(prices)].join(" / ");
            }
          }
          if (!event.imageUrl) {
            const img = item.image;
            if (typeof img === "string") event.imageUrl = img;
            else if (img?.url) event.imageUrl = img.url;
          }
        }

        if (item["@type"] === "ItemList" && Array.isArray(item.itemListElement)) {
          for (const subItem of item.itemListElement) {
            const sub = subItem.item || subItem;
            if (sub["@type"] === "Event" || sub.name) {
              const subEvent: ScrapedEvent = {
                title: sub.name || "",
                rsvpUrl: event.rsvpUrl || "",
                platform: event.platform || "generic",
              };
              if (sub.startDate) subEvent.date = sub.startDate;
              if (sub.startDate?.includes("T")) {
                subEvent.startTime = sub.startDate.split("T")[1]?.split("+")[0]?.split("Z")[0];
              }
              if (sub.endDate?.includes("T")) {
                subEvent.endTime = sub.endDate.split("T")[1]?.split("+")[0]?.split("Z")[0];
              }
              if (sub.location) {
                const loc = sub.location;
                const parts: string[] = [];
                if (loc.name) parts.push(loc.name);
                if (loc.address) {
                  if (typeof loc.address === "string") parts.push(loc.address);
                  else if (loc.address.streetAddress) parts.push(loc.address.streetAddress);
                }
                if (parts.length) subEvent.location = parts.join(", ");
              }
              if (sub.description) subEvent.description = sub.description;
              if (sub.image) {
                subEvent.imageUrl = typeof sub.image === "string" ? sub.image : sub.image?.url;
              }
              subEvents.push(subEvent);
            }
          }
        }
      }
    } catch {
      // skip malformed JSON-LD
    }
  });
  return subEvents;
}

function scrapeEventbrite(
  $: cheerio.CheerioAPI,
  event: Partial<ScrapedEvent>,
): ScrapedEvent[] {
  const subEvents = extractJsonLd($, event);
  extractMetaTags($, event);

  if (!event.title) {
    const h1 = $("h1").first().text().trim();
    if (h1) event.title = h1;
  }

  if (!event.organizer) {
    const orgEl = $("[class*='organizer'] [class*='name'], [class*='organizer'] a")
      .first()
      .text()
      .trim();
    if (orgEl && orgEl.length > 2) event.organizer = orgEl;
  }

  return subEvents;
}

function scrapeLuma(
  $: cheerio.CheerioAPI,
  event: Partial<ScrapedEvent>,
): ScrapedEvent[] {
  extractMetaTags($, event);

  if (!event.title) {
    const h1 = $("h1, [class*='title']").first().text().trim();
    if (h1) event.title = h1;
  }

  if (!event.description) {
    const desc = $(
      "[class*='description'], [class*='content'], [class*='about']",
    )
      .first()
      .text()
      .trim();
    if (desc && desc.length > 20) event.description = desc.slice(0, 3000);
  }

  const subEvents = extractJsonLd($, event);
  return subEvents;
}

function scrapeSplashthat(
  $: cheerio.CheerioAPI,
  event: Partial<ScrapedEvent>,
): ScrapedEvent[] {
  extractMetaTags($, event);

  if (!event.title) {
    const h1 = $("h1, [class*='title'], [class*='event-name']")
      .first()
      .text()
      .trim();
    if (h1) event.title = h1;
  }

  const dateEl = $("[class*='date'], [class*='when']").first().text().trim();
  if (dateEl && !event.date) event.date = dateEl;

  const locEl = $("[class*='location'], [class*='venue'], [class*='where']")
    .first()
    .text()
    .trim();
  if (locEl && !event.location) event.location = locEl;

  if (!event.description) {
    const desc = $(
      "[class*='description'], [class*='details'], [class*='about']",
    )
      .first()
      .text()
      .trim();
    if (desc && desc.length > 20) event.description = desc.slice(0, 3000);
  }

  const subEvents = extractJsonLd($, event);
  return subEvents;
}

function scrapeGeneric(
  $: cheerio.CheerioAPI,
  event: Partial<ScrapedEvent>,
): ScrapedEvent[] {
  extractMetaTags($, event);

  if (!event.title) {
    const h1 = $("h1").first().text().trim();
    if (h1) event.title = h1;
  }

  if (!event.description) {
    for (const sel of [
      "[class*='description']",
      "[class*='about']",
      "[class*='content']",
      "article",
      "main",
    ]) {
      const el = $(sel).first().text().trim();
      if (el && el.length > 50) {
        event.description = el.slice(0, 3000);
        break;
      }
    }
  }

  const subEvents = extractJsonLd($, event);
  return subEvents;
}

function detectMultiEventPage(
  $: cheerio.CheerioAPI,
  parentTitle: string,
  rsvpUrl: string,
  platform: string,
): ScrapedEvent[] {
  const events: ScrapedEvent[] = [];

  const scheduleBlocks = $(
    "[class*='schedule'], [class*='agenda'], [class*='lineup'], [class*='event-list']",
  );

  if (scheduleBlocks.length > 0) {
    scheduleBlocks.each((_, block) => {
      const items = $(block).find(
        "[class*='event'], [class*='session'], [class*='item'], li",
      );
      if (items.length >= 2) {
        items.each((_, item) => {
          const title = $(item)
            .find("h2, h3, h4, [class*='title'], [class*='name'], strong")
            .first()
            .text()
            .trim();
          if (!title || title.length < 3) return;

          const timeEl = $(item)
            .find("[class*='time'], [class*='date'], time")
            .first()
            .text()
            .trim();

          const descEl = $(item)
            .find(
              "[class*='desc'], [class*='detail'], [class*='summary'], p",
            )
            .first()
            .text()
            .trim();

          events.push({
            title: `${parentTitle}: ${title}`,
            rsvpUrl,
            platform,
            time: timeEl || undefined,
            description: descEl || undefined,
          });
        });
      }
    });
  }

  return events;
}

function mergeLlmData(event: Partial<ScrapedEvent>, llm: LLMExtractedEvent): void {
  if (llm.title && (!event.title || event.title.length < 5)) event.title = llm.title;
  if (llm.description && (!event.description || llm.description.length > (event.description?.length || 0))) {
    event.description = llm.description;
  }
  if (llm.dates && llm.dates.length > 0) {
    event.dates = llm.dates;
    if (!event.date) event.date = llm.dates[0];
  } else if (llm.date) {
    event.date = llm.date;
  }
  if (llm.startTime) event.startTime = llm.startTime;
  if (llm.endTime) event.endTime = llm.endTime;
  if (llm.venue) event.location = llm.venue;
  if (llm.venueAddress) {
    const venuePart = llm.venue || event.location || "";
    event.location = venuePart
      ? `${venuePart}, ${llm.venueAddress}`
      : llm.venueAddress;
  }
  if (llm.organizer) event.organizer = llm.organizer;
  if (llm.price && !event.price) event.price = llm.price;
  if (llm.imageUrl && !event.imageUrl) event.imageUrl = llm.imageUrl;
  if (llm.tags && llm.tags.length > 2) event.tags = llm.tags;
  if (llm.eventType) event.llmEventType = llm.eventType;
  if (llm.speakers && llm.speakers.length > 0) event.llmSpeakers = llm.speakers;
}

async function scrapeEventDetails(
  listing: RawListing,
): Promise<ScrapedEvent[]> {
  const result = await fetchPage(listing.rsvpUrl);
  if (!result) {
    return [
      {
        title: listing.title,
        rsvpUrl: listing.rsvpUrl,
        platform: listing.platform,
        date: listing.date,
      },
    ];
  }

  const { $, rawHtml } = result;

  const event: Partial<ScrapedEvent> = {
    title: listing.title,
    rsvpUrl: listing.rsvpUrl,
    platform: listing.platform,
    date: listing.date,
  };

  let subEvents: ScrapedEvent[] = [];

  switch (listing.platform) {
    case "eventbrite":
      subEvents = scrapeEventbrite($, event);
      break;
    case "luma":
      subEvents = scrapeLuma($, event);
      break;
    case "splashthat":
      subEvents = scrapeSplashthat($, event);
      break;
    default:
      subEvents = scrapeGeneric($, event);
      break;
  }

  const pageContent = preparePageContent(rawHtml, listing.title, listing.date);
  const llmResult = await analyzeEventPage(pageContent);
  if (llmResult) {
    log(`    LLM enriched: ${listing.title}`, "unofficial");
    mergeLlmData(event, llmResult);
  }
  await delay(LLM_DELAY);

  const multiEvents = detectMultiEventPage(
    $,
    listing.title,
    listing.rsvpUrl,
    listing.platform,
  );
  if (multiEvents.length >= 2) {
    for (const me of multiEvents) {
      me.location = me.location || (event as ScrapedEvent).location;
      me.organizer = me.organizer || (event as ScrapedEvent).organizer;
      me.imageUrl = me.imageUrl || (event as ScrapedEvent).imageUrl;
      me.tags = me.tags || (event as ScrapedEvent).tags;
      me.llmEventType = me.llmEventType || (event as ScrapedEvent).llmEventType;
      me.llmSpeakers = me.llmSpeakers || (event as ScrapedEvent).llmSpeakers;
      if (!me.date) me.date = listing.date;
    }
    return multiEvents;
  }

  if (subEvents.length >= 2) {
    for (const se of subEvents) {
      se.location = se.location || (event as ScrapedEvent).location;
      se.organizer = se.organizer || (event as ScrapedEvent).organizer;
      se.imageUrl = se.imageUrl || (event as ScrapedEvent).imageUrl;
      se.tags = se.tags || (event as ScrapedEvent).tags;
      se.llmEventType = se.llmEventType || (event as ScrapedEvent).llmEventType;
      se.llmSpeakers = se.llmSpeakers || (event as ScrapedEvent).llmSpeakers;
      se.rsvpUrl = listing.rsvpUrl;
      se.platform = listing.platform;
      if (!se.date && listing.date) se.date = listing.date;
    }
    return subEvents;
  }

  cleanEvent(event as ScrapedEvent);
  return [event as ScrapedEvent];
}

function cleanEvent(event: ScrapedEvent) {
  const garbage = new Set([
    "autocomplete",
    "search",
    "select",
    "enter",
    "click",
    "",
  ]);
  for (const key of [
    "location",
    "description",
    "date",
    "time",
    "organizer",
  ] as const) {
    const val = event[key as keyof ScrapedEvent];
    if (typeof val === "string" && garbage.has(val.trim().toLowerCase())) {
      (event as any)[key] = undefined;
    }
  }

  if (
    event.description &&
    event.description.length < 60 &&
    /^\d+\s+\w+/.test(event.description)
  ) {
    if (!event.location) event.location = event.description;
    event.description = undefined;
  }
}

function formatDateStr(dateStr?: string): string | undefined {
  if (!dateStr) return undefined;
  try {
    if (dateStr.includes("T")) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
      }
    }

    const monthMatch = dateStr.match(
      /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})/i,
    );
    if (monthMatch) {
      const d = new Date(`${monthMatch[1]} ${monthMatch[2]}, ${monthMatch[3]}`);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
      }
    }

    return dateStr;
  } catch {
    return dateStr;
  }
}

function formatTimeStr(timeStr?: string): string | undefined {
  if (!timeStr) return undefined;
  try {
    const alreadyFormatted = /^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(timeStr.trim());
    if (alreadyFormatted) return timeStr.trim();

    const match = timeStr.match(/^(\d{1,2}):(\d{2})/);
    if (match) {
      const h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const period = h >= 12 ? "PM" : "AM";
      const hour12 = h % 12 || 12;
      return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
    }
    return timeStr;
  } catch {
    return timeStr;
  }
}

function scrapedToInsertEvent(scraped: ScrapedEvent, dateOverride?: string): InsertSxswEvent {
  const baseId = Buffer.from(scraped.rsvpUrl + scraped.title).toString("base64url").slice(0, 40);
  const dateSuffix = dateOverride ? `-${dateOverride.replace(/-/g, "")}` : "";
  const eventId = `unofficial-${baseId}${dateSuffix}`;

  let tags: string[];
  if (scraped.tags && scraped.tags.length > 0) {
    tags = [...scraped.tags];
    if (!tags.includes("Unofficial")) tags.unshift("Unofficial");
    if (!tags.includes("SXSW 2026")) tags.splice(1, 0, "SXSW 2026");
  } else {
    tags = ["Unofficial", "SXSW 2026"];
    if (scraped.platform && scraped.platform !== "generic") {
      tags.push(`Platform: ${scraped.platform}`);
    }
    if (scraped.organizer) {
      tags.push(`By: ${scraped.organizer}`);
    }
    if (scraped.price) {
      tags.push(scraped.price.toLowerCase().includes("free") ? "Free" : `Price: ${scraped.price}`);
    }
  }

  const eventType = scraped.llmEventType || classifyEventType(scraped.title, scraped.description);

  let venue: string | undefined;
  let venueAddress: string | undefined;

  if (scraped.location) {
    const parts = scraped.location.split(",").map((p) => p.trim());
    if (parts.length > 1) {
      venue = parts[0];
      venueAddress = scraped.location;
    } else {
      venue = scraped.location;
    }
  }

  let description = scraped.description;
  if (description) {
    description = description
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 5000);
  }

  const speakers: SpeakerInfo[] = [];
  if (scraped.llmSpeakers && scraped.llmSpeakers.length > 0) {
    for (const s of scraped.llmSpeakers) {
      speakers.push({
        name: s.name,
        title: s.title || undefined,
        company: s.company || undefined,
      });
    }
  } else if (scraped.organizer) {
    speakers.push({
      name: scraped.organizer,
      title: "Organizer",
    });
  }

  const effectiveDate = dateOverride || scraped.date;

  return {
    id: randomUUID(),
    eventId,
    title: scraped.title,
    description: description || undefined,
    date: formatDateStr(effectiveDate),
    startTime: formatTimeStr(scraped.startTime || scraped.time),
    endTime: formatTimeStr(scraped.endTime),
    venue: venue || undefined,
    venueBuilding: undefined,
    venueAddress: venueAddress || undefined,
    venueLat: undefined,
    venueLon: undefined,
    venueUrl: undefined,
    eventType,
    eventUrl: scraped.rsvpUrl,
    tags: [...new Set(tags)],
    tracks: null,
    speakers: speakers.length > 0 ? speakers : undefined,
    imageUrl: scraped.imageUrl || undefined,
    presentedBy: scraped.organizer || undefined,
    r2Uploaded: false,
    r2Key: undefined,
    source: "UNOFFICIAL",
  };
}

function expandMultiDayEvents(events: ScrapedEvent[]): { event: ScrapedEvent; dateOverride?: string }[] {
  const expanded: { event: ScrapedEvent; dateOverride?: string }[] = [];

  for (const event of events) {
    if (event.dates && event.dates.length > 1) {
      for (const date of event.dates) {
        expanded.push({ event, dateOverride: date });
      }
    } else {
      if (event.dates && event.dates.length === 1 && !event.date) {
        event.date = event.dates[0];
      }
      expanded.push({ event });
    }
  }

  return expanded;
}

async function getEventListings(): Promise<RawListing[]> {
  log(`Fetching event listing from ${RSVP_LIST_URL}...`, "unofficial");
  const result = await fetchPage(RSVP_LIST_URL);
  if (!result) {
    log("Failed to fetch the RSVP list page.", "unofficial");
    return [];
  }
  const $ = result.$;

  const events: RawListing[] = [];
  let currentDateContext = "";

  const allElements = $("p, h2, h3, h4, li");

  allElements.each((_, el) => {
    const $el = $(el);
    const text = $el.text().trim();
    if (!text) return;

    const dateMatch = text.match(
      /(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}/i,
    );
    if (dateMatch && text.length < 60 && !text.includes("\u2022")) {
      currentDateContext = dateMatch[0];
      return;
    }

    if (/^Added\s+\d{1,2}\/\d{1,2}\/\d{2,4}/i.test(text)) {
      return;
    }

    const isBullet = text.includes("\u2022");
    const tag = (el as cheerio.Element).tagName?.toLowerCase();

    const link = $el.find("a[href]").first();
    if (!link.length) return;

    const href = (link.attr("href") || "").trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;

    try {
      const parsed = new URL(href, RSVP_LIST_URL);
      if (
        parsed.hostname.includes("rsvpatx.com") &&
        !parsed.pathname.includes("/rsvp/") &&
        !parsed.pathname.includes("/event/")
      ) {
        return;
      }
    } catch {
      return;
    }

    if (tag === "li") {
      const linkText = link.text().trim().toLowerCase();
      if (
        !linkText.includes("rsvp") &&
        !linkText.includes("register") &&
        !linkText.includes("ticket")
      ) {
        return;
      }
    } else if (!isBullet) {
      return;
    }

    let eventName = text;
    const linkText = link.text().trim();
    if (linkText) {
      eventName = eventName.replace(linkText, "");
    }
    eventName = eventName
      .replace(/[•–\-·]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!eventName || eventName.length < 3) return;

    events.push({
      title: eventName,
      rsvpUrl: href,
      platform: detectPlatform(href),
      date: currentDateContext || undefined,
    });
  });

  const seen = new Set<string>();
  const unique = events.filter((e) => {
    if (seen.has(e.rsvpUrl)) return false;
    seen.add(e.rsvpUrl);
    return true;
  });

  return unique;
}

let activeUnofficialJobId: string | null = null;
let cancelUnofficialRequested = false;

export async function isUnofficialScrapingActive(): Promise<boolean> {
  if (!activeUnofficialJobId) return false;
  const job = await storage.getLatestScrapeJob();
  return job?.status === "running_unofficial";
}

export async function cancelUnofficialScraping(): Promise<boolean> {
  if (!activeUnofficialJobId) return false;
  cancelUnofficialRequested = true;
  log("Cancellation requested for unofficial scraping job.", "unofficial");
  const jobId = activeUnofficialJobId;
  await storage.updateScrapeJob(jobId, {
    status: "cancelled",
    completedAt: new Date(),
    errorMessages: ["Cancelled by user"],
  });
  activeUnofficialJobId = null;
  return true;
}

export async function startUnofficialScraping(limit?: number): Promise<string> {
  if (await isUnofficialScrapingActive()) {
    throw new Error("An unofficial scraping job is already running");
  }

  cancelUnofficialRequested = false;

  const job = await storage.createScrapeJob({
    status: "running_unofficial",
    totalEvents: 0,
    scrapedEvents: 0,
    uploadedEvents: 0,
    errors: 0,
    errorMessages: [],
  });

  activeUnofficialJobId = job.id;

  scrapeUnofficialEvents(job.id, limit).catch((err) => {
    log(`Unofficial scraping failed: ${err.message}`, "unofficial");
    storage.updateScrapeJob(job.id, {
      status: "failed",
      completedAt: new Date(),
      errorMessages: [err.message],
    });
    activeUnofficialJobId = null;
  });

  return job.id;
}

async function scrapeUnofficialEvents(jobId: string, limit?: number) {
  const runningTotals = {
    scraped: 0,
    errors: 0,
    totalEvents: 0,
    errorMessages: [] as string[],
  };

  log("Starting unofficial SXSW event scraping from rsvpatx.com...", "unofficial");

  let listings = await getEventListings();
  log(`Found ${listings.length} total events on the listing page.`, "unofficial");

  log("Filtering listings to identify SXSW 2026 events...", "unofficial");
  const indices2026 = await filterListingsFor2026(listings);
  if (indices2026.length > 0) {
    const filtered = indices2026
      .filter((i) => i >= 0 && i < listings.length)
      .map((i) => listings[i]);
    log(`Identified ${filtered.length} events as SXSW 2026 (out of ${listings.length} total).`, "unofficial");
    listings = filtered;
  } else {
    log("LLM filter returned no 2026 events. Aborting scrape.", "unofficial");
    await storage.updateScrapeJob(jobId, {
      status: "completed",
      completedAt: new Date(),
      errorMessages: ["LLM filter found no 2026 events on the RSVP list page"],
    });
    activeUnofficialJobId = null;
    return;
  }

  if (limit && limit > 0) {
    listings = listings.slice(0, limit);
    log(`Limiting to first ${limit} listings for this run.`, "unofficial");
  }

  if (!listings.length) {
    await storage.updateScrapeJob(jobId, {
      status: "completed",
      completedAt: new Date(),
      errorMessages: ["No events found on the listing page"],
    });
    activeUnofficialJobId = null;
    return;
  }

  runningTotals.totalEvents = listings.length;
  await storage.updateScrapeJob(jobId, {
    totalEvents: runningTotals.totalEvents,
  });

  const existingIds = new Set(await storage.getAllEventIds());

  for (let i = 0; i < listings.length; i += BATCH_SIZE) {
    if (cancelUnofficialRequested) {
      log("Unofficial scraping cancelled by user.", "unofficial");
      activeUnofficialJobId = null;
      return;
    }

    const batch = listings.slice(i, i + BATCH_SIZE);

    const promises = batch.map(async (listing) => {
      try {
        log(
          `  [${i + batch.indexOf(listing) + 1}/${listings.length}] ${listing.title}`,
          "unofficial",
        );

        const scraped = await scrapeEventDetails(listing);

        const expanded = expandMultiDayEvents(scraped);

        let savedCount = 0;
        for (const { event, dateOverride } of expanded) {
          cleanEvent(event);

          if (!event.rsvpUrl) {
            log(`    Skipping event without RSVP URL: ${event.title}`, "unofficial");
            continue;
          }

          const insertEvent = scrapedToInsertEvent(event, dateOverride);

          if (existingIds.has(insertEvent.eventId)) {
            continue;
          }

          if (dateOverride && expanded.length > 1) {
            log(`    Multi-day: ${event.title} -> ${formatDateStr(dateOverride)}`, "unofficial");
          }

          await storage.upsertEvent(insertEvent);
          existingIds.add(insertEvent.eventId);
          savedCount++;
        }

        return { success: true, count: savedCount };
      } catch (err: any) {
        return {
          success: false,
          count: 0,
          error: `${listing.title}: ${err.message}`,
        };
      }
    });

    const results = await Promise.all(promises);
    for (const r of results) {
      if (r.success) {
        runningTotals.scraped += r.count;
      } else {
        runningTotals.errors++;
        if (r.error) runningTotals.errorMessages.push(r.error);
      }
    }

    await storage.updateScrapeJob(jobId, {
      scrapedEvents: runningTotals.scraped,
      errors: runningTotals.errors,
      errorMessages: runningTotals.errorMessages.slice(-100),
    });

    log(
      `  Progress: ${i + batch.length}/${listings.length} listings processed, ${runningTotals.scraped} events saved`,
      "unofficial",
    );

    if (i + BATCH_SIZE < listings.length) {
      await delay(REQUEST_DELAY);
    }
  }

  log(
    `Unofficial scraping complete. ${runningTotals.scraped} events saved, ${runningTotals.errors} errors.`,
    "unofficial",
  );

  const { FEATURE_FLAGS } = await import("./feature-flags");
  if (FEATURE_FLAGS.AUTO_ENRICH_ON_SCRAPE) {
    try {
      const { autoEnrichAfterScrape } = await import("./auto-enrich");
      const enrichResult = await autoEnrichAfterScrape(jobId);
      log(
        `Auto-enrichment done: ${enrichResult.speakersEnriched} speakers, ${enrichResult.companiesEnriched} companies, ${enrichResult.errors} errors`,
        "unofficial",
      );
    } catch (err: any) {
      log(`Auto-enrichment failed: ${err.message}`, "unofficial");
    }
  } else {
    log("Auto-enrichment skipped (feature flag AUTO_ENRICH_ON_SCRAPE is disabled)", "unofficial");
  }

  await storage.updateScrapeJob(jobId, {
    status: "completed",
    scrapedEvents: runningTotals.scraped,
    errors: runningTotals.errors,
    errorMessages: runningTotals.errorMessages.slice(-100),
    completedAt: new Date(),
  });

  activeUnofficialJobId = null;
}
