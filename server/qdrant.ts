import { QdrantClient } from "@qdrant/js-client-rest";
import { storage } from "./storage";
import { log } from "./index";
import type { SxswEvent, SpeakerEnrichment } from "@shared/schema";
import { vectorizationConfig, personVectorizationConfig, companyVectorizationConfig, qdrantFilterableFields } from "./event-document-config";

const COLLECTION_NAME = "sxsw-events-2026";
const VECTOR_SIZE = 1536;
const EMBEDDING_MODEL = "text-embedding-3-small";

function parseDateToInt(dateStr: string): number {
  if (!dateStr) return -1;
  let d: Date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, day] = dateStr.split("-").map(Number);
    return y * 10000 + m * 100 + day;
  }
  d = new Date(dateStr);
  if (isNaN(d.getTime())) return -1;
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return -1;
  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return -1;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

let qdrantClient: QdrantClient | null = null;

function getQdrantApiKey(): string | undefined {
  let apiKey = process.env.QDRANT_API_KEY;
  if (!apiKey) return undefined;
  if (!apiKey.startsWith('eyJ') && apiKey.startsWith('yJ')) {
    apiKey = 'e' + apiKey;
  }
  return apiKey;
}

function getQdrantClient(): QdrantClient {
  if (qdrantClient) return qdrantClient;

  const url = process.env.QDRANT_URL;
  const apiKey = getQdrantApiKey();

  if (!url) {
    throw new Error("QDRANT_URL not configured.");
  }

  qdrantClient = new QdrantClient({
    url,
    apiKey: apiKey || undefined,
    timeout: 30000,
  });

  return qdrantClient;
}

export function isQdrantConfigured(): boolean {
  return !!(process.env.QDRANT_URL && process.env.QDRANT_API_KEY && process.env.OPENAI_API_KEY);
}

export function isQdrantUrlConfigured(): boolean {
  return !!process.env.QDRANT_URL;
}

export function hasQdrantApiKey(): boolean {
  return !!process.env.QDRANT_API_KEY;
}

async function generateEmbedding(text: string): Promise<number[]> {
  const results = await generateEmbeddingsBatch([text]);
  return results[0];
}

async function generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY not configured for embedding generation.");
  }

  if (texts.length === 0) return [];

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);

  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: texts,
      }),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === "AbortError") {
      throw new Error("OpenAI embedding request timed out after 60 seconds");
    }
    throw err;
  }
  clearTimeout(timeoutId);

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI embedding error (${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as any;
  const sorted = data.data.sort((a: any, b: any) => a.index - b.index);
  return sorted.map((item: any) => item.embedding);
}

export function buildVectorizableText(
  event: SxswEvent,
  speakerEnrichments: Map<string, SpeakerEnrichment>,
): string {
  const config = vectorizationConfig;
  const parts: string[] = [];

  for (const fieldDef of config.preFields) {
    if (!fieldDef.enabled) continue;
    const value = (event as any)[fieldDef.field];
    if (value) {
      parts.push(`${fieldDef.label}: ${value}`);
    }
  }

  if (event.speakers && event.speakers.length > 0) {
    for (const speaker of event.speakers) {
      const speakerParts: string[] = [];

      for (const fieldDef of config.speakerFields) {
        if (!fieldDef.enabled) continue;
        const value = (speaker as any)[fieldDef.field];
        if (value) {
          speakerParts.push(`${fieldDef.label}: ${value}`);
        }
      }

      const enrichmentKey = `${speaker.name}|||${speaker.company || ""}`;
      const enrichment = speakerEnrichments.get(enrichmentKey);

      if (enrichment) {
        for (const fieldDef of config.enrichmentFields) {
          if (!fieldDef.enabled) continue;
          const value = (enrichment as any)[fieldDef.field];
          if (value) {
            speakerParts.push(`${fieldDef.label}: ${value}`);
          }
        }
      }

      parts.push(speakerParts.join(". "));
    }
  }

  for (const fieldDef of config.postFields) {
    if (!fieldDef.enabled) continue;
    const value = (event as any)[fieldDef.field];
    if (value) {
      parts.push(`${fieldDef.label}: ${value}`);
    }
  }

  if (config.trackFields.enabled && event.tracks && event.tracks.length > 0) {
    parts.push(`${config.trackFields.label}: ${event.tracks.join(", ")}`);
  }

  if (config.tagFields.enabled && event.tags && event.tags.length > 0) {
    parts.push(`${config.tagFields.label}: ${event.tags.join(", ")}`);
  }

  const text = parts.join("\n");
  return text.substring(0, config.maxLength);
}

function buildQdrantPayload(
  event: SxswEvent,
  speakerEnrichments: Map<string, SpeakerEnrichment>,
): Record<string, any> {
  const speakerNames: string[] = [];
  const companyNames: string[] = [];
  const speakerDetails: Record<string, any>[] = [];

  if (event.speakers && event.speakers.length > 0) {
    for (const speaker of event.speakers) {
      speakerNames.push(speaker.name);
      if (speaker.company) {
        companyNames.push(speaker.company);
      }

      const enrichmentKey = `${speaker.name}|||${speaker.company || ""}`;
      const enrichment = speakerEnrichments.get(enrichmentKey);

      speakerDetails.push({
        name: speaker.name,
        title: speaker.title || "",
        company: speaker.company || "",
        bio: speaker.bio || "",
        speakerType: speaker.speakerType || "",
        profileUrl: speaker.profileUrl || "",
        imageUrl: speaker.imageUrl || "",
        enrichedSummary: enrichment?.summary || "",
        enrichedKeyInterests: enrichment?.keyInterests || "",
        enrichedLocation: enrichment?.personLocation || "",
        linkedinUrl: enrichment?.linkedinUrl || "",
        companySummary: enrichment?.companySummary || "",
        companyLocation: enrichment?.companyLocation || "",
        companyWebsite: enrichment?.companyWebsite || "",
      });
    }
  }

  return {
    doc_type: "event",
    event_id: event.eventId,
    title: event.title,
    description: event.description || "",
    date: event.date || "",
    date_int: parseDateToInt(event.date || ""),
    start_time: event.startTime || "",
    start_time_minutes: parseTimeToMinutes(event.startTime || ""),
    end_time: event.endTime || "",
    end_time_minutes: parseTimeToMinutes(event.endTime || ""),
    venue: event.venue || "",
    venue_building: event.venueBuilding || "",
    venue_address: event.venueAddress || "",
    venue_lat: event.venueLat || "",
    venue_lon: event.venueLon || "",
    event_type: event.eventType || "",
    event_url: event.eventUrl,
    image_url: event.imageUrl || "",
    presented_by: event.presentedBy || "",
    source: event.source || "",
    tracks: event.tracks || [],
    tags: event.tags || [],
    speaker_names: speakerNames,
    company_names: Array.from(new Set(companyNames)),
    speakers: speakerDetails,
    searchable_text: buildVectorizableText(event, speakerEnrichments),
  };
}

export async function ensureCollection(): Promise<void> {
  const client = getQdrantClient();

  const collections = await client.getCollections();
  const exists = collections.collections.some(
    (c) => c.name === COLLECTION_NAME,
  );

  if (!exists) {
    log(`Creating Qdrant collection "${COLLECTION_NAME}"...`, "qdrant");

    await client.createCollection(COLLECTION_NAME, {
      vectors: {
        size: VECTOR_SIZE,
        distance: "Cosine",
      },
    });

    log(`Collection "${COLLECTION_NAME}" created. Setting up payload indexes...`, "qdrant");
  } else {
    log(`Collection "${COLLECTION_NAME}" already exists.`, "qdrant");
  }

  const indexFields = qdrantFilterableFields;

  for (const { field, schema } of indexFields) {
    try {
      await client.createPayloadIndex(COLLECTION_NAME, {
        field_name: field,
        field_schema: schema,
      });
    } catch (err: any) {
      if (!err.message?.includes("already exists")) {
        log(`Warning: Could not create index for "${field}": ${err.message}`, "qdrant");
      }
    }
  }

  log("Qdrant collection and indexes ready.", "qdrant");
}

export async function getCollectionInfo(): Promise<any> {
  const client = getQdrantClient();
  try {
    const info = await client.getCollection(COLLECTION_NAME);
    return info;
  } catch (err: any) {
    return null;
  }
}

export async function getQdrantDocTypeCounts(): Promise<{
  total: number;
  events: number;
  people: number;
  companies: number;
}> {
  const client = getQdrantClient();

  const countWithFilter = async (docType: string): Promise<number> => {
    try {
      const result = await client.count(COLLECTION_NAME, {
        filter: {
          must: [{ key: "doc_type", match: { value: docType } }],
        },
        exact: true,
      });
      return result.count;
    } catch {
      return 0;
    }
  };

  const countWithoutDocType = async (): Promise<number> => {
    try {
      const result = await client.count(COLLECTION_NAME, {
        filter: {
          must: [{ is_empty: { key: "doc_type" } }],
        },
        exact: true,
      });
      return result.count;
    } catch {
      return 0;
    }
  };

  const [total, taggedEvents, untaggedDocs, people, companies] = await Promise.all([
    client.count(COLLECTION_NAME, { exact: true }).then(r => r.count).catch(() => 0),
    countWithFilter("event"),
    countWithoutDocType(),
    countWithFilter("person"),
    countWithFilter("company"),
  ]);

  return { total, events: taggedEvents + untaggedDocs, people, companies };
}

export async function uploadEventToQdrant(event: SxswEvent): Promise<string> {
  const enrichmentMap = new Map<string, SpeakerEnrichment>();
  for (const speaker of event.speakers || []) {
    try {
      const enrichment = await storage.getSpeakerEnrichment(
        speaker.name,
        speaker.company || undefined,
      );
      if (enrichment) {
        enrichmentMap.set(
          `${speaker.name}|||${speaker.company || ""}`,
          enrichment,
        );
      }
    } catch {}
  }

  const textToEmbed = buildVectorizableText(event, enrichmentMap);
  const payload = buildQdrantPayload(event, enrichmentMap);

  const vector = await generateEmbedding(textToEmbed);

  const pointId = generateDeterministicId(event.eventId);

  const client = getQdrantClient();
  await client.upsert(COLLECTION_NAME, {
    wait: true,
    points: [
      {
        id: pointId,
        vector,
        payload,
      },
    ],
  });

  return pointId;
}

function generateDeterministicId(eventId: string): string {
  const hex = [
    (simpleHash(eventId, 0) >>> 0).toString(16).padStart(8, "0"),
    (simpleHash(eventId, 1) >>> 0).toString(16).padStart(8, "0"),
    (simpleHash(eventId, 2) >>> 0).toString(16).padStart(8, "0"),
    (simpleHash(eventId, 3) >>> 0).toString(16).padStart(8, "0"),
  ];

  const all = hex.join("");
  return [
    all.substring(0, 8),
    all.substring(8, 12),
    "4" + all.substring(13, 16),
    "a" + all.substring(17, 20),
    all.substring(20, 32),
  ].join("-");
}

function simpleHash(str: string, seed: number): number {
  let h = seed;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 2654435761);
  }
  return h;
}

export interface PersonData {
  name: string;
  title?: string;
  company?: string;
  imageUrl?: string;
  bio?: string;
  speakerType?: string;
  entityId?: number;
  profileUrl?: string;
}

export function buildPersonVectorizableText(
  person: PersonData,
  enrichment: SpeakerEnrichment | null,
  eventTitles: string[],
): string {
  const config = personVectorizationConfig;
  const parts: string[] = [];

  for (const fieldDef of config.fields) {
    if (!fieldDef.enabled) continue;
    const value = (person as any)[fieldDef.field];
    if (value) {
      parts.push(`${fieldDef.label}: ${value}`);
    }
  }

  if (enrichment) {
    for (const fieldDef of config.enrichmentFields) {
      if (!fieldDef.enabled) continue;
      const value = (enrichment as any)[fieldDef.field];
      if (value) {
        parts.push(`${fieldDef.label}: ${value}`);
      }
    }
  }

  if (config.includeEventTitles && eventTitles.length > 0) {
    parts.push(`${config.eventTitlesLabel}: ${eventTitles.join(", ")}`);
  }

  const text = parts.join("\n");
  return text.substring(0, config.maxLength);
}

function buildPersonPayload(
  person: PersonData,
  enrichment: SpeakerEnrichment | null,
  eventTitles: string[],
): Record<string, any> {
  return {
    doc_type: "person",
    person_name: person.name,
    title: person.title || "",
    company: person.company || "",
    image_url: person.imageUrl || "",
    bio: person.bio || "",
    speaker_type: person.speakerType || "",
    entity_id: person.entityId || null,
    profile_url: person.profileUrl || "",
    event_titles: eventTitles,
    event_count: eventTitles.length,
    enriched_summary: enrichment?.summary || "",
    enriched_key_interests: enrichment?.keyInterests || "",
    enriched_location: enrichment?.personLocation || "",
    linkedin_url: enrichment?.linkedinUrl || "",
    company_summary: enrichment?.companySummary || "",
    company_location: enrichment?.companyLocation || "",
    company_website: enrichment?.companyWebsite || "",
    company_names: person.company ? [person.company] : [],
    searchable_text: buildPersonVectorizableText(person, enrichment, eventTitles),
  };
}

export async function uploadPersonToQdrant(
  person: PersonData,
  enrichment: SpeakerEnrichment | null,
  eventTitles: string[],
): Promise<string> {
  const textToEmbed = buildPersonVectorizableText(person, enrichment, eventTitles);
  const payload = buildPersonPayload(person, enrichment, eventTitles);

  const vector = await generateEmbedding(textToEmbed);
  const pointId = generateDeterministicId(`person:${person.name}`);

  const client = getQdrantClient();
  await client.upsert(COLLECTION_NAME, {
    wait: true,
    points: [{ id: pointId, vector, payload }],
  });

  return pointId;
}

export function buildCompanyVectorizableText(
  companyName: string,
  enrichment: SpeakerEnrichment | null,
  speakerNames: string[],
  eventTitles: string[],
): string {
  const config = companyVectorizationConfig;
  const parts: string[] = [];

  parts.push(`Company: ${companyName}`);

  if (enrichment) {
    for (const fieldDef of config.enrichmentFields) {
      if (!fieldDef.enabled) continue;
      const value = (enrichment as any)[fieldDef.field];
      if (value) {
        parts.push(`${fieldDef.label}: ${value}`);
      }
    }
  }

  if (config.includeSpeakerNames && speakerNames.length > 0) {
    parts.push(`${config.speakerNamesLabel}: ${speakerNames.join(", ")}`);
  }

  if (config.includeEventTitles && eventTitles.length > 0) {
    parts.push(`${config.eventTitlesLabel}: ${eventTitles.join(", ")}`);
  }

  const text = parts.join("\n");
  return text.substring(0, config.maxLength);
}

function buildCompanyPayload(
  companyName: string,
  enrichment: SpeakerEnrichment | null,
  speakerNames: string[],
  eventTitles: string[],
): Record<string, any> {
  return {
    doc_type: "company",
    company_name: companyName,
    company_names: [companyName],
    speaker_names: speakerNames,
    speaker_count: speakerNames.length,
    event_titles: eventTitles,
    event_count: eventTitles.length,
    company_summary: enrichment?.companySummary || "",
    company_location: enrichment?.companyLocation || "",
    company_website: enrichment?.companyWebsite || "",
    searchable_text: buildCompanyVectorizableText(companyName, enrichment, speakerNames, eventTitles),
  };
}

export async function uploadCompanyToQdrant(
  companyName: string,
  enrichment: SpeakerEnrichment | null,
  speakerNames: string[],
  eventTitles: string[],
): Promise<string> {
  const textToEmbed = buildCompanyVectorizableText(companyName, enrichment, speakerNames, eventTitles);
  const payload = buildCompanyPayload(companyName, enrichment, speakerNames, eventTitles);

  const vector = await generateEmbedding(textToEmbed);
  const pointId = generateDeterministicId(`company:${companyName}`);

  const client = getQdrantClient();
  await client.upsert(COLLECTION_NAME, {
    wait: true,
    points: [{ id: pointId, vector, payload }],
  });

  return pointId;
}

let qdrantSyncRunning = false;
let qdrantSyncCancelled = false;
let qdrantSyncProgress: {
  uploaded: number;
  errors: number;
  total: number;
  status: "running" | "completed" | "cancelled" | "idle" | "error";
  phase: "idle" | "events" | "people" | "companies" | "completed";
  errorMessage?: string;
} = { uploaded: 0, errors: 0, total: 0, status: "idle", phase: "idle" };

export function isQdrantSyncRunning(): boolean {
  return qdrantSyncRunning;
}

export function getQdrantSyncProgress() {
  return { ...qdrantSyncProgress };
}

export function cancelQdrantSync(): boolean {
  if (!qdrantSyncRunning) return false;
  qdrantSyncCancelled = true;
  log("Qdrant sync cancellation requested.", "qdrant");
  return true;
}

const BATCH_SIZE = 50;

async function uploadAllEventsInternal(forceAll: boolean = false): Promise<{
  uploaded: number;
  errors: number;
  total: number;
}> {
  let uploaded = 0;
  let errors = 0;

  const events = forceAll
    ? await storage.getAllEvents()
    : await storage.getQdrantUnuploadedEvents();
  const total = events.length;
  qdrantSyncProgress = { uploaded: 0, errors: 0, total, status: "running", phase: "events" };

  log(`Starting Qdrant ${forceAll ? "FULL resync" : "incremental sync"} for ${total} events...`, "qdrant");

  for (let i = 0; i < events.length; i += BATCH_SIZE) {
    if (qdrantSyncCancelled) {
      log(`Qdrant sync cancelled after ${uploaded} uploads.`, "qdrant");
      qdrantSyncProgress = { uploaded, errors, total, status: "cancelled", phase: "events" };
      return { uploaded, errors, total };
    }

    const batch = events.slice(i, i + BATCH_SIZE);
    const prepared: { event: SxswEvent; text: string; payload: Record<string, any>; pointId: string }[] = [];

    for (const event of batch) {
      try {
        const enrichmentMap = new Map<string, SpeakerEnrichment>();
        for (const speaker of event.speakers || []) {
          try {
            const enrichment = await storage.getSpeakerEnrichment(speaker.name, speaker.company || undefined);
            if (enrichment) enrichmentMap.set(`${speaker.name}|||${speaker.company || ""}`, enrichment);
          } catch {}
        }
        const text = buildVectorizableText(event, enrichmentMap);
        const payload = buildQdrantPayload(event, enrichmentMap);
        const pointId = generateDeterministicId(event.eventId);
        prepared.push({ event, text, payload, pointId });
      } catch (err: any) {
        errors++;
        log(`Error preparing event ${event.eventId}: ${err.message}`, "qdrant");
      }
    }

    if (prepared.length === 0) continue;

    try {
      const texts = prepared.map(p => p.text);
      const vectors = await generateEmbeddingsBatch(texts);

      if (vectors.length !== prepared.length) {
        throw new Error(`Embedding count mismatch: got ${vectors.length}, expected ${prepared.length}`);
      }

      const points = prepared.map((p, idx) => ({
        id: p.pointId,
        vector: vectors[idx],
        payload: p.payload,
      }));

      const client = getQdrantClient();
      await client.upsert(COLLECTION_NAME, { wait: true, points });

      for (const p of prepared) {
        await storage.markEventQdrantUploaded(p.event.id, p.pointId);
      }
      uploaded += prepared.length;
    } catch (err: any) {
      log(`Batch embedding/upsert failed, falling back to individual: ${err.message}`, "qdrant");
      for (const p of prepared) {
        try {
          const vector = await generateEmbedding(p.text);
          const client = getQdrantClient();
          await client.upsert(COLLECTION_NAME, { wait: true, points: [{ id: p.pointId, vector, payload: p.payload }] });
          await storage.markEventQdrantUploaded(p.event.id, p.pointId);
          uploaded++;
        } catch (innerErr: any) {
          errors++;
          log(`Error uploading event ${p.event.eventId}: ${innerErr.message}`, "qdrant");
        }
      }
    }

    qdrantSyncProgress = { uploaded, errors, total, status: "running", phase: "events" };
    log(`Uploaded ${uploaded}/${total} events to Qdrant`, "qdrant");
  }

  qdrantSyncProgress = { uploaded, errors, total, status: "completed", phase: "events" };
  log(`Event upload complete. ${uploaded} uploaded, ${errors} errors.`, "qdrant");
  return { uploaded, errors, total };
}

export async function uploadAllEventsToQdrant(forceAll: boolean = false): Promise<{
  uploaded: number;
  errors: number;
  total: number;
}> {
  if (qdrantSyncRunning) {
    throw new Error("Qdrant sync is already running.");
  }

  qdrantSyncRunning = true;
  qdrantSyncCancelled = false;
  qdrantSyncProgress = { uploaded: 0, errors: 0, total: 0, status: "running", phase: "events" };

  try {
    qdrantClient = null;
    await ensureCollection();
    return await uploadAllEventsInternal(forceAll);
  } catch (err: any) {
    log(`Qdrant sync failed: ${err.message}`, "qdrant");
    qdrantSyncProgress = { uploaded: 0, errors: 0, total: 0, status: "error", phase: "events", errorMessage: err.message };
    throw err;
  } finally {
    qdrantSyncRunning = false;
  }
}

export async function searchQdrant(params: {
  query: string;
  limit?: number;
  tracks?: string[];
  eventTypes?: string[];
  tags?: string[];
  dates?: string[];
  venues?: string[];
  venueBuildings?: string[];
  source?: string;
  speakerNames?: string[];
  companyNames?: string[];
  startDate?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  docTypes?: string[];
}): Promise<any[]> {
  const client = getQdrantClient();

  const queryVector = await generateEmbedding(params.query);

  const mustFilters: any[] = [];

  if (params.docTypes && params.docTypes.length > 0) {
    const includesEvent = params.docTypes.includes("event");
    if (includesEvent) {
      const nonEventTypes = params.docTypes.filter((t: string) => t !== "event");
      const shouldClauses: any[] = [
        {
          is_empty: { key: "doc_type" },
        },
        {
          key: "doc_type",
          match: { value: "event" },
        },
      ];
      for (const dt of nonEventTypes) {
        shouldClauses.push({
          key: "doc_type",
          match: { value: dt },
        });
      }
      mustFilters.push({
        should: shouldClauses,
      });
    } else {
      mustFilters.push({
        key: "doc_type",
        match: { any: params.docTypes },
      });
    }
  }

  if (params.tracks && params.tracks.length > 0) {
    mustFilters.push({
      key: "tracks",
      match: { any: params.tracks },
    });
  }

  if (params.eventTypes && params.eventTypes.length > 0) {
    mustFilters.push({
      key: "event_type",
      match: { any: params.eventTypes },
    });
  }

  if (params.tags && params.tags.length > 0) {
    mustFilters.push({
      key: "tags",
      match: { any: params.tags },
    });
  }

  if (params.dates && params.dates.length > 0) {
    const dateInts = params.dates
      .map((d: string) => parseDateToInt(d))
      .filter((v: number) => v >= 0);
    if (dateInts.length === 1) {
      mustFilters.push({
        key: "date_int",
        match: { value: dateInts[0] },
      });
    } else if (dateInts.length > 1) {
      mustFilters.push({
        should: dateInts.map((v: number) => ({
          key: "date_int",
          match: { value: v },
        })),
      } as any);
    }
  }

  if (params.venues && params.venues.length > 0) {
    mustFilters.push({
      key: "venue",
      match: { any: params.venues },
    });
  }

  if (params.venueBuildings && params.venueBuildings.length > 0) {
    mustFilters.push({
      key: "venue_building",
      match: { any: params.venueBuildings },
    });
  }

  if (params.source) {
    mustFilters.push({
      key: "source",
      match: { value: params.source },
    });
  }

  if (params.speakerNames && params.speakerNames.length > 0) {
    mustFilters.push({
      key: "speaker_names",
      match: { any: params.speakerNames },
    });
  }

  if (params.companyNames && params.companyNames.length > 0) {
    mustFilters.push({
      key: "company_names",
      match: { any: params.companyNames },
    });
  }

  if (params.startDate) {
    const dateInt = parseDateToInt(params.startDate);
    if (dateInt >= 0) {
      mustFilters.push({
        key: "date_int",
        range: { gte: dateInt },
      });
    }
  }

  if (params.endDate) {
    const dateInt = parseDateToInt(params.endDate);
    if (dateInt >= 0) {
      mustFilters.push({
        key: "date_int",
        range: { lte: dateInt },
      });
    }
  }

  if (params.startTime) {
    const minutes = parseTimeToMinutes(params.startTime);
    if (minutes >= 0) {
      mustFilters.push({
        key: "start_time_minutes",
        range: { gte: minutes },
      });
    }
  }

  if (params.endTime) {
    const minutes = parseTimeToMinutes(params.endTime);
    if (minutes >= 0) {
      mustFilters.push({
        key: "start_time_minutes",
        range: { lte: minutes },
      });
    }
  }

  const filter =
    mustFilters.length > 0 ? { must: mustFilters } : undefined;

  const results = await client.search(COLLECTION_NAME, {
    vector: queryVector,
    limit: params.limit || 20,
    filter,
    with_payload: true,
    score_threshold: 0.3,
  });

  return results.map((result) => ({
    id: result.id,
    score: result.score,
    payload: result.payload,
  }));
}

export async function rerankWithCloudflare(
  query: string,
  results: { id: any; score: number; payload: any }[]
): Promise<{ id: any; score: number; payload: any; originalScore: number }[]> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_WORKERS_AI_TOKEN || process.env.CLOUDFLARE_AI_SEARCH_API_TOKEN;

  if (!accountId || !apiToken) {
    throw new Error("Cloudflare credentials not configured for reranking. Set R2_ACCOUNT_ID and CLOUDFLARE_WORKERS_AI_TOKEN.");
  }

  if (results.length === 0) return [];

  const contexts = results.map((r) => ({
    text: (r.payload?.searchable_text || r.payload?.title || "").substring(0, 2000),
  }));

  const rerankController = new AbortController();
  const rerankTimeout = setTimeout(() => rerankController.abort(), 20000);

  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/baai/bge-reranker-base`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({ query, contexts }),
        signal: rerankController.signal,
      }
    );
  } catch (err: any) {
    clearTimeout(rerankTimeout);
    if (err.name === "AbortError") {
      throw new Error("Cloudflare reranker timed out after 20 seconds");
    }
    throw err;
  }
  clearTimeout(rerankTimeout);

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Cloudflare reranker error (${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as any;
  const rawScores = data?.result?.response || data?.result?.data || data?.result || [];
  const scores: { id: number; score: number }[] = Array.isArray(rawScores) ? rawScores : [];

  const reranked = scores
    .filter((s) => s.id != null && s.id < results.length)
    .map((s) => ({
      ...results[s.id],
      originalScore: results[s.id].score,
      score: s.score,
    }));

  reranked.sort((a, b) => b.score - a.score);

  return reranked;
}

export function isRerankConfigured(): boolean {
  return !!(process.env.R2_ACCOUNT_ID && (process.env.CLOUDFLARE_WORKERS_AI_TOKEN || process.env.CLOUDFLARE_AI_SEARCH_API_TOKEN));
}

let lastQdrantSyncResult: {
  uploaded: number;
  errors: number;
  total: number;
  syncedAt: string;
} | null = null;

export function getLastQdrantSyncResult() {
  return lastQdrantSyncResult;
}

export async function uploadAllPeopleToQdrant(): Promise<{
  uploaded: number;
  errors: number;
  total: number;
}> {
  const presenters = await storage.getAllPresenters();
  let uploaded = 0;
  let errors = 0;
  const total = presenters.length;

  log(`Starting Qdrant upload for ${total} people...`, "qdrant");

  for (let i = 0; i < presenters.length; i += BATCH_SIZE) {
    if (qdrantSyncCancelled) {
      log(`People sync cancelled after ${uploaded} uploads.`, "qdrant");
      return { uploaded, errors, total };
    }

    const batch = presenters.slice(i, i + BATCH_SIZE);
    const prepared: { text: string; payload: Record<string, any>; pointId: string }[] = [];

    for (const presenter of batch) {
      try {
        const presenterDetail = await storage.getPresenterByName(presenter.name);
        const eventTitles = presenterDetail.events.map(e => e.title);
        const personData: PersonData = {
          name: presenter.name,
          title: presenterDetail.speaker?.title,
          company: presenterDetail.speaker?.company,
          imageUrl: presenterDetail.speaker?.imageUrl,
          bio: presenterDetail.speaker?.bio,
          speakerType: presenterDetail.speaker?.speakerType,
          entityId: presenterDetail.speaker?.entityId,
          profileUrl: presenterDetail.speaker?.profileUrl,
        };
        const text = buildPersonVectorizableText(personData, presenterDetail.enrichment, eventTitles);
        const payload = buildPersonPayload(personData, presenterDetail.enrichment, eventTitles);
        const pointId = generateDeterministicId(`person:${personData.name}`);
        prepared.push({ text, payload, pointId });
      } catch (err: any) {
        errors++;
        log(`Error preparing person ${presenter.name}: ${err.message}`, "qdrant");
      }
    }

    if (prepared.length === 0) continue;

    try {
      const vectors = await generateEmbeddingsBatch(prepared.map(p => p.text));
      if (vectors.length !== prepared.length) {
        throw new Error(`Embedding count mismatch: got ${vectors.length}, expected ${prepared.length}`);
      }
      const points = prepared.map((p, idx) => ({ id: p.pointId, vector: vectors[idx], payload: p.payload }));
      const client = getQdrantClient();
      await client.upsert(COLLECTION_NAME, { wait: true, points });
      uploaded += prepared.length;
    } catch (err: any) {
      log(`Batch people upsert failed, falling back to individual: ${err.message}`, "qdrant");
      for (const p of prepared) {
        try {
          const vector = await generateEmbedding(p.text);
          const client = getQdrantClient();
          await client.upsert(COLLECTION_NAME, { wait: true, points: [{ id: p.pointId, vector, payload: p.payload }] });
          uploaded++;
        } catch (innerErr: any) {
          errors++;
          log(`Error uploading person: ${innerErr.message}`, "qdrant");
        }
      }
    }

    qdrantSyncProgress = { uploaded, errors, total, status: "running", phase: "people" };
    log(`Uploaded ${uploaded}/${total} people to Qdrant`, "qdrant");
  }

  log(`People upload complete. ${uploaded} uploaded, ${errors} errors.`, "qdrant");
  return { uploaded, errors, total };
}

export async function uploadAllCompaniesToQdrant(): Promise<{
  uploaded: number;
  errors: number;
  total: number;
}> {
  const companies = await storage.getAllCompanies();
  let uploaded = 0;
  let errors = 0;
  const total = companies.length;

  log(`Starting Qdrant upload for ${total} companies...`, "qdrant");

  for (let i = 0; i < companies.length; i += BATCH_SIZE) {
    if (qdrantSyncCancelled) {
      log(`Companies sync cancelled after ${uploaded} uploads.`, "qdrant");
      return { uploaded, errors, total };
    }

    const batch = companies.slice(i, i + BATCH_SIZE);
    const prepared: { text: string; payload: Record<string, any>; pointId: string }[] = [];

    for (const company of batch) {
      try {
        const companyDetail = await storage.getCompanyByName(company.company);
        const speakerNames = companyDetail.speakers.map(s => s.name);
        const eventTitles = companyDetail.events.map(e => e.title);
        const text = buildCompanyVectorizableText(company.company, companyDetail.enrichment, speakerNames, eventTitles);
        const payload = buildCompanyPayload(company.company, companyDetail.enrichment, speakerNames, eventTitles);
        const pointId = generateDeterministicId(`company:${company.company}`);
        prepared.push({ text, payload, pointId });
      } catch (err: any) {
        errors++;
        log(`Error preparing company ${company.company}: ${err.message}`, "qdrant");
      }
    }

    if (prepared.length === 0) continue;

    try {
      const vectors = await generateEmbeddingsBatch(prepared.map(p => p.text));
      if (vectors.length !== prepared.length) {
        throw new Error(`Embedding count mismatch: got ${vectors.length}, expected ${prepared.length}`);
      }
      const points = prepared.map((p, idx) => ({ id: p.pointId, vector: vectors[idx], payload: p.payload }));
      const client = getQdrantClient();
      await client.upsert(COLLECTION_NAME, { wait: true, points });
      uploaded += prepared.length;
    } catch (err: any) {
      log(`Batch company upsert failed, falling back to individual: ${err.message}`, "qdrant");
      for (const p of prepared) {
        try {
          const vector = await generateEmbedding(p.text);
          const client = getQdrantClient();
          await client.upsert(COLLECTION_NAME, { wait: true, points: [{ id: p.pointId, vector, payload: p.payload }] });
          uploaded++;
        } catch (innerErr: any) {
          errors++;
          log(`Error uploading company: ${innerErr.message}`, "qdrant");
        }
      }
    }

    qdrantSyncProgress = { uploaded, errors, total, status: "running", phase: "companies" };
    log(`Uploaded ${uploaded}/${total} companies to Qdrant`, "qdrant");
  }

  log(`Companies upload complete. ${uploaded} uploaded, ${errors} errors.`, "qdrant");
  return { uploaded, errors, total };
}

export async function uploadAllToQdrant(forceAll: boolean = false): Promise<{
  uploaded: number;
  errors: number;
  total: number;
}> {
  const result = await uploadAllEventsToQdrant(forceAll);

  lastQdrantSyncResult = {
    ...result,
    syncedAt: new Date().toISOString(),
  };

  return result;
}

export async function uploadAllEntitiesToQdrant(forceAll: boolean = false): Promise<{
  events: { uploaded: number; errors: number; total: number };
  people: { uploaded: number; errors: number; total: number };
  companies: { uploaded: number; errors: number; total: number };
}> {
  if (qdrantSyncRunning) {
    throw new Error("Qdrant sync is already running.");
  }

  qdrantSyncRunning = true;
  qdrantSyncCancelled = false;
  qdrantSyncProgress = { uploaded: 0, errors: 0, total: 0, status: "running", phase: "events" };

  try {
    qdrantClient = null;
    await ensureCollection();

    const eventsResult = await uploadAllEventsInternal(forceAll);

    const baseUploaded = eventsResult.uploaded;
    const baseErrors = eventsResult.errors;
    const baseTotal = eventsResult.total;

    qdrantSyncProgress = { uploaded: baseUploaded, errors: baseErrors, total: baseTotal, status: "running", phase: "people" };

    const peopleResult = await uploadAllPeopleToQdrant();
    qdrantSyncProgress = {
      uploaded: baseUploaded + peopleResult.uploaded,
      errors: baseErrors + peopleResult.errors,
      total: baseTotal + peopleResult.total,
      status: "running",
      phase: "companies",
    };

    const companiesResult = await uploadAllCompaniesToQdrant();

    const totalUploaded = baseUploaded + peopleResult.uploaded + companiesResult.uploaded;
    const totalErrors = baseErrors + peopleResult.errors + companiesResult.errors;
    const totalAll = baseTotal + peopleResult.total + companiesResult.total;

    qdrantSyncProgress = { uploaded: totalUploaded, errors: totalErrors, total: totalAll, status: "completed", phase: "completed" };

    lastQdrantSyncResult = {
      uploaded: totalUploaded,
      errors: totalErrors,
      total: totalAll,
      syncedAt: new Date().toISOString(),
    };

    return { events: eventsResult, people: peopleResult, companies: companiesResult };
  } finally {
    qdrantSyncRunning = false;
  }
}
