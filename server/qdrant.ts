import { QdrantClient } from "@qdrant/js-client-rest";
import { storage } from "./storage";
import { log } from "./index";
import type { SxswEvent, SpeakerEnrichment } from "@shared/schema";

const COLLECTION_NAME = "sxsw-events-2026";
const VECTOR_SIZE = 1536;
const EMBEDDING_MODEL = "text-embedding-3-small";

let qdrantClient: QdrantClient | null = null;

function getQdrantClient(): QdrantClient {
  if (qdrantClient) return qdrantClient;

  const url = process.env.QDRANT_URL;
  const apiKey = process.env.QDRANT_API_KEY;

  if (!url) {
    throw new Error("QDRANT_URL not configured.");
  }

  qdrantClient = new QdrantClient({
    url,
    apiKey: apiKey || undefined,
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
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY not configured for embedding generation.");
  }

  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: text,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI embedding error (${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as any;
  return data.data[0].embedding;
}

function buildVectorizableText(
  event: SxswEvent,
  speakerEnrichments: Map<string, SpeakerEnrichment>,
): string {
  const parts: string[] = [];

  parts.push(`Event: ${event.title}`);

  if (event.description) {
    parts.push(`Description: ${event.description}`);
  }

  if (event.speakers && event.speakers.length > 0) {
    for (const speaker of event.speakers) {
      const speakerParts: string[] = [];
      speakerParts.push(`Speaker: ${speaker.name}`);

      if (speaker.company) {
        speakerParts.push(`Company: ${speaker.company}`);
      }

      if (speaker.title) {
        speakerParts.push(`Title: ${speaker.title}`);
      }

      if (speaker.bio) {
        speakerParts.push(`Bio: ${speaker.bio}`);
      }

      if (speaker.speakerType) {
        speakerParts.push(`Role: ${speaker.speakerType}`);
      }

      const enrichmentKey = `${speaker.name}|||${speaker.company || ""}`;
      const enrichment = speakerEnrichments.get(enrichmentKey);

      if (enrichment) {
        if (enrichment.summary) {
          speakerParts.push(`Speaker Details: ${enrichment.summary}`);
        }
        if (enrichment.keyInterests) {
          speakerParts.push(`Key Interests: ${enrichment.keyInterests}`);
        }
        if (enrichment.personLocation) {
          speakerParts.push(`Location: ${enrichment.personLocation}`);
        }
        if (enrichment.companySummary) {
          speakerParts.push(`Company Details: ${enrichment.companySummary}`);
        }
        if (enrichment.companyLocation) {
          speakerParts.push(`Company Location: ${enrichment.companyLocation}`);
        }
      }

      parts.push(speakerParts.join(". "));
    }
  }

  if (event.presentedBy) {
    parts.push(`Presented by: ${event.presentedBy}`);
  }

  if (event.tracks && event.tracks.length > 0) {
    parts.push(`Tracks: ${event.tracks.join(", ")}`);
  }

  if (event.tags && event.tags.length > 0) {
    parts.push(`Tags: ${event.tags.join(", ")}`);
  }

  if (event.eventType) {
    parts.push(`Event Type: ${event.eventType}`);
  }

  const text = parts.join("\n");
  return text.substring(0, 8000);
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
    event_id: event.eventId,
    title: event.title,
    description: event.description || "",
    date: event.date || "",
    start_time: event.startTime || "",
    end_time: event.endTime || "",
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
    company_names: [...new Set(companyNames)],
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

  const indexFields = [
    { field: "tracks", schema: "keyword" as const },
    { field: "event_type", schema: "keyword" as const },
    { field: "tags", schema: "keyword" as const },
    { field: "date", schema: "keyword" as const },
    { field: "venue", schema: "keyword" as const },
    { field: "venue_building", schema: "keyword" as const },
    { field: "source", schema: "keyword" as const },
    { field: "speaker_names", schema: "keyword" as const },
    { field: "company_names", schema: "keyword" as const },
    { field: "searchable_text", schema: "text" as const },
  ];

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
  let hash = 0;
  for (let i = 0; i < eventId.length; i++) {
    const char = eventId.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }

  const hexParts = [
    ((hash >>> 0) & 0xffffffff).toString(16).padStart(8, "0"),
    (simpleHash(eventId, 1) >>> 0).toString(16).padStart(8, "0"),
    (simpleHash(eventId, 2) >>> 0).toString(16).padStart(8, "0"),
    (simpleHash(eventId, 3) >>> 0).toString(16).padStart(8, "0"),
  ];

  return `${hexParts[0]}${hexParts[1]}-${hexParts[2].substring(0, 4)}-4${hexParts[2].substring(5, 8)}-${hexParts[3].substring(0, 4)}-${hexParts[3]}${hexParts[0].substring(0, 4)}${hexParts[1].substring(0, 4)}`;
}

function simpleHash(str: string, seed: number): number {
  let h = seed;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 2654435761);
  }
  return h;
}

let qdrantSyncRunning = false;
let qdrantSyncCancelled = false;
let qdrantSyncProgress: {
  uploaded: number;
  errors: number;
  total: number;
  status: "running" | "completed" | "cancelled" | "idle";
} = { uploaded: 0, errors: 0, total: 0, status: "idle" };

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

export async function uploadAllEventsToQdrant(): Promise<{
  uploaded: number;
  errors: number;
  total: number;
}> {
  if (qdrantSyncRunning) {
    throw new Error("Qdrant sync is already running.");
  }

  qdrantSyncRunning = true;
  qdrantSyncCancelled = false;
  qdrantSyncProgress = { uploaded: 0, errors: 0, total: 0, status: "running" };

  let uploaded = 0;
  let errors = 0;
  let total = 0;

  try {
    await ensureCollection();

    const events = await storage.getQdrantUnuploadedEvents();
    total = events.length;
    qdrantSyncProgress = { uploaded: 0, errors: 0, total, status: "running" };

    log(`Starting Qdrant upload for ${total} events...`, "qdrant");

    for (const event of events) {
      if (qdrantSyncCancelled) {
        log(`Qdrant sync cancelled after ${uploaded} uploads.`, "qdrant");
        qdrantSyncProgress = { uploaded, errors, total, status: "cancelled" };
        return { uploaded, errors, total };
      }

      try {
        const pointId = await uploadEventToQdrant(event);
        await storage.markEventQdrantUploaded(event.id, pointId);
        uploaded++;
        qdrantSyncProgress = { uploaded, errors, total, status: "running" };

        if (uploaded % 20 === 0) {
          log(`Uploaded ${uploaded}/${total} events to Qdrant`, "qdrant");
        }
      } catch (err: any) {
        errors++;
        qdrantSyncProgress = { uploaded, errors, total, status: "running" };
        log(`Error uploading event ${event.eventId} to Qdrant: ${err.message}`, "qdrant");
      }
    }

    qdrantSyncProgress = { uploaded, errors, total, status: "completed" };
    log(`Qdrant upload complete. ${uploaded} uploaded, ${errors} errors.`, "qdrant");
    return { uploaded, errors, total };
  } catch (err: any) {
    log(`Qdrant sync failed: ${err.message}`, "qdrant");
    qdrantSyncProgress = { uploaded, errors, total, status: "cancelled" };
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
  source?: string;
}): Promise<any[]> {
  const client = getQdrantClient();

  const queryVector = await generateEmbedding(params.query);

  const mustFilters: any[] = [];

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
    mustFilters.push({
      key: "date",
      match: { any: params.dates },
    });
  }

  if (params.venues && params.venues.length > 0) {
    mustFilters.push({
      key: "venue_building",
      match: { any: params.venues },
    });
  }

  if (params.source) {
    mustFilters.push({
      key: "source",
      match: { value: params.source },
    });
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

let lastQdrantSyncResult: {
  uploaded: number;
  errors: number;
  total: number;
  syncedAt: string;
} | null = null;

export function getLastQdrantSyncResult() {
  return lastQdrantSyncResult;
}

export async function uploadAllToQdrant(): Promise<{
  uploaded: number;
  errors: number;
  total: number;
}> {
  const result = await uploadAllEventsToQdrant();

  lastQdrantSyncResult = {
    ...result,
    syncedAt: new Date().toISOString(),
  };

  return result;
}
