# Qdrant AI Search — Complete Technical Documentation

This document describes how AI search works in this application end-to-end, specifically the Qdrant-backed semantic search pipeline. It covers data ingestion, how Qdrant is queried, how results are returned, how they are enriched with data from the PostgreSQL database, and how the frontend consumes and displays those results.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Environment Variables & Configuration](#environment-variables--configuration)
3. [Qdrant Collection & Schema](#qdrant-collection--schema)
4. [Data Ingestion into Qdrant](#data-ingestion-into-qdrant)
   - [Event Documents](#event-documents)
   - [Person Documents](#person-documents)
   - [Company Documents](#company-documents)
   - [Vectorization (Text-to-Embedding)](#vectorization-text-to-embedding)
   - [Batch Upload Process](#batch-upload-process)
5. [Search Flow — Step by Step](#search-flow--step-by-step)
   - [Step 1: Client Request](#step-1-client-request)
   - [Step 2: Embedding the Query](#step-2-embedding-the-query)
   - [Step 3: Filter Construction](#step-3-filter-construction)
   - [Step 4: Qdrant Vector Search](#step-4-qdrant-vector-search)
   - [Step 5: Reranking (Optional)](#step-5-reranking-optional)
   - [Step 6: Database Enrichment](#step-6-database-enrichment)
   - [Step 7: Response to Client](#step-7-response-to-client)
6. [API Endpoints](#api-endpoints)
   - [Web Dashboard: POST /api/qdrant/search](#web-dashboard-post-apiqdr antsearch)
   - [Mobile API: POST /api/mobile/ai-search](#mobile-api-post-apimobileai-search)
   - [Filter Options: GET /api/qdrant/filters](#filter-options-get-apiqdrantfilters)
7. [Database Tables Accessed](#database-tables-accessed)
8. [Frontend Consumption](#frontend-consumption)
9. [Key Source Files](#key-source-files)

---

## Architecture Overview

```
┌────────────┐       ┌──────────────┐       ┌──────────────┐       ┌──────────────┐
│  Frontend   │──────▶│  Express API │──────▶│  OpenAI API  │       │   Qdrant     │
│  (React)    │       │  (routes.ts  │       │ (embeddings) │       │  (Cloud DB)  │
│             │◀──────│   or mobile- │──────▶│              │       │              │
│             │       │   routes.ts) │       └──────────────┘       │              │
│             │       │              │──────────────────────────────▶│              │
│             │       │              │◀──────────────────────────────│              │
│             │       │              │                               └──────────────┘
│             │       │              │       ┌──────────────┐
│             │       │              │──────▶│  PostgreSQL   │
│             │       │              │◀──────│  (Neon DB)    │
│             │       │              │       └──────────────┘
│             │       │              │       ┌──────────────┐
│             │       │              │──────▶│  Cloudflare   │ (optional reranking)
│             │       │              │◀──────│  Workers AI   │
└────────────┘       └──────────────┘       └──────────────┘
```

The search pipeline follows this flow:

1. User enters a natural language query in the frontend.
2. The backend sends the query text to OpenAI's embedding API to get a 1536-dimension vector.
3. That vector is used to perform a cosine-similarity search against the Qdrant collection.
4. Optionally, results are reranked using Cloudflare Workers AI (`bge-reranker-base`).
5. Raw Qdrant results are enriched by fetching full records from the PostgreSQL database.
6. The enriched results are returned to the frontend.

---

## Environment Variables & Configuration

| Variable | Purpose |
|---|---|
| `QDRANT_URL` | URL of the Qdrant instance (e.g., a Qdrant Cloud endpoint) |
| `QDRANT_API_KEY` | API key for authenticating with Qdrant |
| `OPENAI_API_KEY` | Used to generate text embeddings via OpenAI's `text-embedding-3-small` model |
| `R2_ACCOUNT_ID` | Cloudflare account ID — used for the reranking API |
| `CLOUDFLARE_WORKERS_AI_TOKEN` | Cloudflare Workers AI API token — used for reranking (falls back to `CLOUDFLARE_AI_SEARCH_API_TOKEN`) |

The function `isQdrantConfigured()` returns `true` only when all three of `QDRANT_URL`, `QDRANT_API_KEY`, and `OPENAI_API_KEY` are set.

The function `isRerankConfigured()` returns `true` when `R2_ACCOUNT_ID` and either `CLOUDFLARE_WORKERS_AI_TOKEN` or `CLOUDFLARE_AI_SEARCH_API_TOKEN` are set.

---

## Qdrant Collection & Schema

- **Collection name:** `sxsw-events-2026`
- **Vector size:** 1536 (matches OpenAI `text-embedding-3-small` output)
- **Distance metric:** Cosine similarity
- **Score threshold:** 0.3 (results below this score are not returned)

### Payload Indexes

The following fields are indexed in Qdrant for filtering. These are defined in `server/event-document-config.ts`:

| Field | Index Type | Purpose |
|---|---|---|
| `doc_type` | keyword | Distinguishes between `"event"`, `"person"`, `"company"` |
| `tracks` | keyword | Event track categories (array) |
| `event_type` | keyword | Type of event (e.g., "Session", "Workshop") |
| `tags` | keyword | Event tags (array) |
| `date` | keyword | Event date string |
| `date_int` | integer | Numeric date (YYYYMMDD format) for range filtering |
| `start_time_minutes` | integer | Start time in minutes-from-midnight for range filtering |
| `end_time_minutes` | integer | End time in minutes-from-midnight for range filtering |
| `venue` | keyword | Venue name |
| `venue_building` | keyword | Venue building name |
| `source` | keyword | Data source (e.g., "SXSW", "EDU", "UNOFFICIAL") |
| `speaker_names` | keyword | Array of speaker names associated with the event |
| `company_names` | keyword | Array of company names associated with the event |
| `searchable_text` | text | Full vectorized text content (full-text search index) |

### Document Types in the Collection

The collection holds three types of points, distinguished by the `doc_type` payload field:

1. **`event`** — One point per event. Contains event metadata, speaker details, and enrichment data.
2. **`person`** — One point per unique speaker/presenter. Contains speaker profile data and their associated events.
3. **`company`** — One point per unique company. Contains company info, associated speakers, and events.

Note: Legacy event points may not have a `doc_type` field set. The search logic treats points with no `doc_type` (or an empty `doc_type`) as events.

---

## Data Ingestion into Qdrant

All ingestion logic lives in `server/qdrant.ts`. Data flows from the PostgreSQL database into Qdrant — the database is the source of truth.

### Event Documents

**Function:** `uploadEventToQdrant(event)` / `uploadAllEventsToQdrant(forceAll)`

For each event:

1. **Fetch enrichments from the database:** For every speaker on the event, the system calls `storage.getSpeakerEnrichment(speaker.name, speaker.company)` to retrieve any cached AI enrichment data from the `speaker_enrichments` PostgreSQL table.

2. **Build vectorizable text:** The function `buildVectorizableText(event, enrichmentMap)` constructs a single text string by concatenating (controlled by `vectorizationConfig` in `server/event-document-config.ts`):
   - Event title and description
   - For each speaker: name, company, title, bio, speaker type
   - For each speaker's enrichment (if available): summary, key interests, location, company summary, company location
   - Presented by, event type
   - Tracks (comma-separated)
   - Tags (comma-separated)
   - The result is truncated to 8000 characters maximum.

3. **Build the payload:** The function `buildQdrantPayload(event, enrichmentMap)` creates a structured payload object containing all event metadata plus speaker details and enrichment data. This payload is stored alongside the vector in Qdrant. Key fields include:
   - `doc_type: "event"`
   - `event_id` — the event's unique identifier (used later to look up the event from PostgreSQL)
   - `title`, `description`, `date`, `start_time`, `end_time`, `venue`, etc.
   - `date_int` — numeric date for range queries
   - `start_time_minutes` / `end_time_minutes` — for time range queries
   - `tracks`, `tags` — arrays
   - `speaker_names`, `company_names` — arrays for keyword filtering
   - `speakers` — array of speaker detail objects including enrichment fields
   - `searchable_text` — the full vectorizable text

4. **Generate embedding:** The vectorizable text is sent to OpenAI `text-embedding-3-small` to produce a 1536-dimension vector.

5. **Generate deterministic point ID:** A UUID-formatted ID is generated deterministically from the `eventId` string using a hash function. This ensures the same event always maps to the same Qdrant point ID, allowing upserts.

6. **Upsert to Qdrant:** The point (ID + vector + payload) is upserted into the `sxsw-events-2026` collection.

7. **Mark as uploaded:** After successful upsert, `storage.markEventQdrantUploaded(event.id, pointId)` is called to record in PostgreSQL that this event has been synced to Qdrant.

### Person Documents

**Function:** `uploadPersonToQdrant(person, enrichment, eventTitles)` / `uploadAllPeopleToQdrant()`

For each unique presenter in the database:

1. `storage.getPresenterByName(name)` fetches the speaker's profile, their events, and any enrichment data from PostgreSQL.
2. `buildPersonVectorizableText(person, enrichment, eventTitles)` constructs text from (controlled by `personVectorizationConfig`):
   - Person name, title, company, bio, role
   - Enrichment: about/summary, key interests, location, company details, company location
   - Event titles the person is speaking at
   - Truncated to 8000 characters.
3. `buildPersonPayload(...)` creates the payload with `doc_type: "person"` and fields like `person_name`, `title`, `company`, `event_titles`, `event_count`, enrichment fields, etc.
4. The text is embedded via OpenAI, a deterministic ID is generated from `"person:{name}"`, and the point is upserted.

### Company Documents

**Function:** `uploadCompanyToQdrant(companyName, enrichment, speakerNames, eventTitles)` / `uploadAllCompaniesToQdrant()`

For each unique company:

1. `storage.getCompanyByName(company)` fetches speakers, events, and enrichment from PostgreSQL.
2. `buildCompanyVectorizableText(companyName, enrichment, speakerNames, eventTitles)` constructs text from (controlled by `companyVectorizationConfig`):
   - Company name
   - Enrichment: about/summary, location, website
   - Speaker names
   - Event titles
   - Truncated to 8000 characters.
3. `buildCompanyPayload(...)` creates the payload with `doc_type: "company"` and fields like `company_name`, `speaker_names`, `speaker_count`, `event_titles`, `event_count`, company enrichment fields.
4. Embedded, deterministic ID from `"company:{name}"`, and upserted.

### Vectorization (Text-to-Embedding)

**Model:** OpenAI `text-embedding-3-small`
**Endpoint:** `https://api.openai.com/v1/embeddings`
**Output dimension:** 1536
**Timeout:** 60 seconds

The function `generateEmbedding(text)` calls `generateEmbeddingsBatch([text])` under the hood. The batch function sends up to `BATCH_SIZE` (50) texts in a single API call, improving efficiency during bulk uploads.

### Batch Upload Process

The `uploadAllEntitiesToQdrant(forceAll)` function orchestrates a full sync:

1. Ensures the Qdrant collection and indexes exist (`ensureCollection()`).
2. Uploads all events in batches of 50 (`uploadAllEventsInternal`).
   - In incremental mode (`forceAll=false`), only events not yet uploaded are synced (checked via `storage.getQdrantUnuploadedEvents()`).
   - In full resync mode (`forceAll=true`), all events are re-uploaded.
3. Uploads all people (`uploadAllPeopleToQdrant()`).
4. Uploads all companies (`uploadAllCompaniesToQdrant()`).
5. Each batch generates embeddings in a single OpenAI API call, then upserts all points in one Qdrant call. If the batch fails, it falls back to individual uploads.
6. Progress is tracked via `qdrantSyncProgress` and can be queried/cancelled.

---

## Search Flow — Step by Step

This section traces a search request from the moment the user presses "Search" to the moment results appear on screen.

### Step 1: Client Request

**Web dashboard** (`client/src/pages/ai-search.tsx`):
- The frontend sends a `POST` to `/api/qdrant/search` with:
  ```json
  {
    "query": "AI startups in healthcare",
    "limit": 30,
    "rerank": true,
    "docTypes": ["event", "person", "company"],
    "tracks": ["Health & MedTech"],
    "eventTypes": [],
    "venues": [],
    "dates": [],
    "source": ""
  }
  ```

**Mobile API** (`server/mobile-routes.ts`):
- The mobile app sends a `POST` to `/api/mobile/ai-search` with:
  ```json
  {
    "query": "AI startups in healthcare",
    "maxResults": 20,
    "backend": "qdrant",
    "rerank": true,
    "types": ["event", "person", "company"],
    "filters": {
      "tracks": ["Health & MedTech"],
      "event_type": ["Session"],
      "speaker_names": ["Jane Doe"]
    },
    "startDate": "2026-03-07",
    "endDate": "2026-03-15"
  }
  ```

### Step 2: Embedding the Query

The `searchQdrant()` function in `server/qdrant.ts` is called. Its first action:

```
const queryVector = await generateEmbedding(params.query);
```

This sends the raw query text (e.g., `"AI startups in healthcare"`) to OpenAI's `text-embedding-3-small` model and receives back a 1536-dimensional float vector. This vector represents the semantic meaning of the query.

### Step 3: Filter Construction

Before querying Qdrant, the function builds a `filter` object from the request parameters. All specified filters are combined as `must` conditions (AND logic). The filter types include:

| Parameter | Qdrant Filter | Behavior |
|---|---|---|
| `docTypes` | `doc_type` match (with special handling) | Filters by document type. When "event" is included, it also matches points with empty/missing `doc_type` (legacy data). Uses `should` (OR) clauses. |
| `tracks` | `tracks` match any | Event must have at least one of the specified tracks. |
| `eventTypes` | `event_type` match any | Event must be one of the specified types. |
| `tags` | `tags` match any | Event must have at least one of the specified tags. |
| `dates` | `date_int` match/should | If one date: exact match. If multiple: OR across date values. |
| `venues` | `venue` match any | Event must be at one of the specified venues. |
| `venueBuildings` | `venue_building` match any | Event must be in one of the specified buildings. |
| `source` | `source` exact match | Event must be from this source (e.g., "SXSW"). |
| `speakerNames` | `speaker_names` match any | Event must feature at least one of these speakers. |
| `companyNames` | `company_names` match any | Event must feature at least one of these companies. |
| `startDate` | `date_int` range gte | Events on or after this date. |
| `endDate` | `date_int` range lte | Events on or before this date. |
| `startTime` | `start_time_minutes` range gte | Events starting at or after this time. |
| `endTime` | `start_time_minutes` range lte | Events starting at or before this time. |

The final filter is `{ must: [...allFilters] }` or `undefined` if no filters are specified.

### Step 4: Qdrant Vector Search

The actual Qdrant query:

```typescript
const results = await client.search(COLLECTION_NAME, {
  vector: queryVector,
  limit: params.limit || 20,
  filter,
  with_payload: true,
  score_threshold: 0.3,
});
```

- **`vector`**: The 1536-dim query embedding.
- **`limit`**: When reranking is enabled, this is set to `max(desiredLimit * 3, 100)` to over-fetch candidates for reranking. Otherwise, it equals the requested limit.
- **`filter`**: The constructed filter object (or undefined for unfiltered search).
- **`with_payload: true`**: Returns the full payload stored with each point.
- **`score_threshold: 0.3`**: Only returns points with cosine similarity >= 0.3.

Qdrant returns results sorted by descending cosine similarity score. Each result contains:
- `id` — the point's UUID
- `score` — cosine similarity (0.0 to 1.0)
- `payload` — the full stored payload object

### Step 5: Reranking (Optional)

If reranking is enabled (`rerank !== false` and Cloudflare credentials are configured), the system sends the over-fetched results to Cloudflare Workers AI for cross-encoder reranking:

**Function:** `rerankWithCloudflare(query, results)`

1. Extracts the `searchable_text` (or `title` fallback) from each result's payload, truncated to 2000 characters.
2. Sends a POST to `https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/run/@cf/baai/bge-reranker-base` with:
   ```json
   {
     "query": "AI startups in healthcare",
     "contexts": [
       { "text": "Event: Building AI-Powered Health Solutions..." },
       { "text": "Person: Dr. Jane Smith, CEO of HealthTech..." },
       ...
     ]
   }
   ```
3. The reranker returns new relevance scores for each result based on a cross-encoder model.
4. Results are re-sorted by the reranker's scores (descending).
5. Each result retains both `score` (the reranker score) and `originalScore` (the original cosine similarity score).
6. The top `desiredLimit` results are kept.

If reranking fails (timeout, API error), the system gracefully falls back to the original vector similarity order and simply trims to `desiredLimit`.

### Step 6: Database Enrichment

After obtaining the final ranked list of Qdrant results, the backend enriches each result by fetching fresh data from the PostgreSQL database. This is necessary because:

- The Qdrant payload is a snapshot from the time of upload and may be stale.
- The database contains the canonical, up-to-date records.
- Some data (like live event counts, full event objects) is not stored in Qdrant.

The enrichment process differs by document type:

#### Event Enrichment

1. Extract `event_id` from the Qdrant payload.
2. Call `storage.getEventByEventId(eventId)` to fetch the full event record from the `sxsw_events` PostgreSQL table.
3. **Web route (`/api/qdrant/search`):** Call `enrichEventSpeakers(event)` which, for each speaker on the event, calls `storage.getSpeakerEnrichment(speaker.name, speaker.company)` to fetch enrichment data from the `speaker_enrichments` table. The enrichment data (summary, location, key interests, LinkedIn URL, citations, company summary, company location, company website) is attached to each speaker object.
4. **Mobile route (`/api/mobile/ai-search`):** Calls `enrichEvent(event)` which performs the same speaker enrichment but formats the output slightly differently (includes both `enrichment`, `personEnrichment`, and `companyEnrichment` sub-objects on each speaker).
5. If the database lookup fails, the raw Qdrant payload is returned as a fallback.

#### Person Enrichment

1. Extract `person_name` from the Qdrant payload.
2. Call `storage.getPresenterByName(personName)` which:
   - Queries all events from `sxsw_events` where the speaker's name appears in the `speakers` JSONB array.
   - Finds the speaker's profile info (name, title, company, image URL, bio, speaker type, entity ID, profile URL) from the first matching event.
   - Calls `storage.getSpeakerEnrichment(name, company)` to get AI-generated enrichment data from `speaker_enrichments`.
   - Returns `{ speaker, events, enrichment }`.
3. **Web route:** Merges database data with Qdrant payload data. Uses the database values preferentially (e.g., `presenterDetail.speaker?.title`) and falls back to payload values (e.g., `result.payload?.title`). Enrichment fields (`enrichedSummary`, `enrichedLocation`, `enrichedKeyInterests`) are taken directly from the Qdrant payload (since they were baked in during ingestion).
4. **Mobile route:** Merges similarly but includes the full enrichment object with fields like `summary`, `keyInterests`, `personLocation`, `linkedinUrl`, `companySummary`, `companyLocation`, `companyWebsite`.
5. If the database lookup fails, data is constructed purely from the Qdrant payload.

#### Company Enrichment

1. Extract `company_name` from the Qdrant payload.
2. Call `storage.getCompanyByName(companyName)` which:
   - Calls `storage.getSpeakersByCompany(company)` to find all speakers from that company across all events.
   - Calls `storage.getEventsByCompany(company)` to find all events featuring speakers from that company.
   - Calls `storage.getCompanyEnrichments(company)` to get enrichment records from `speaker_enrichments` where `speaker_company` matches.
   - Selects the "best" enrichment (one with a `companySummary` value, or the first available).
   - Returns `{ company, speakers, events, enrichment }`.
3. **Web route:** Returns `name`, `speakerCount`, `eventCount`, `companySummary`, `companyLocation`, `companyWebsite` — counts come from the database, enrichment text comes from the Qdrant payload.
4. **Mobile route:** Returns the same core fields plus a list of speaker objects and the full enrichment object.
5. If the database lookup fails, data is constructed purely from the Qdrant payload.

### Step 7: Response to Client

The enriched results are returned in a JSON response.

**Web route response format (`/api/qdrant/search`):**

```json
{
  "success": true,
  "reranked": true,
  "rerankAvailable": true,
  "results": [
    {
      "score": 0.89,
      "originalScore": 0.72,
      "docType": "event",
      "event": { /* full SxswEvent object with enriched speakers */ }
    },
    {
      "score": 0.85,
      "originalScore": 0.68,
      "docType": "person",
      "person": {
        "name": "Jane Doe",
        "title": "CEO",
        "company": "HealthTech Inc",
        "imageUrl": "https://...",
        "bio": "...",
        "eventCount": 3,
        "enrichedSummary": "Jane Doe is a health tech entrepreneur...",
        "enrichedLocation": "Austin, TX",
        "enrichedKeyInterests": "AI, Healthcare, Digital Health"
      },
      "payload": { /* raw Qdrant payload */ }
    },
    {
      "score": 0.82,
      "originalScore": 0.65,
      "docType": "company",
      "company": {
        "name": "HealthTech Inc",
        "speakerCount": 4,
        "eventCount": 6,
        "companySummary": "HealthTech Inc is a leading...",
        "companyLocation": "San Francisco, CA",
        "companyWebsite": "https://healthtech.com"
      },
      "payload": { /* raw Qdrant payload */ }
    }
  ]
}
```

**Mobile route response format (`/api/mobile/ai-search` with `backend: "qdrant"`):**

```json
{
  "success": true,
  "backend": "qdrant",
  "reranked": true,
  "rerankAvailable": true,
  "results": [
    {
      "type": "event",
      "score": 0.89,
      "originalScore": 0.72,
      "data": { /* full enriched event with personEnrichment/companyEnrichment per speaker */ }
    },
    {
      "type": "person",
      "score": 0.85,
      "originalScore": 0.68,
      "data": {
        "name": "Jane Doe",
        "title": "CEO",
        "company": "HealthTech Inc",
        "imageUrl": "...",
        "bio": "...",
        "speakerType": "...",
        "profileUrl": "...",
        "entityId": 12345,
        "eventCount": 3,
        "enrichment": {
          "summary": "...",
          "keyInterests": "...",
          "personLocation": "...",
          "linkedinUrl": "...",
          "companySummary": "...",
          "companyLocation": "...",
          "companyWebsite": "..."
        }
      }
    },
    {
      "type": "company",
      "score": 0.82,
      "originalScore": 0.65,
      "data": {
        "company": "HealthTech Inc",
        "speakerCount": 4,
        "eventCount": 6,
        "speakers": [
          { "name": "Jane Doe", "title": "CEO", "imageUrl": "...", "entityId": 12345 }
        ],
        "enrichment": {
          "companySummary": "...",
          "companyLocation": "...",
          "companyWebsite": "..."
        }
      }
    }
  ]
}
```

---

## API Endpoints

### Web Dashboard: POST /api/qdrant/search

**File:** `server/routes.ts`

| Field | Type | Required | Description |
|---|---|---|---|
| `query` | string | Yes | Natural language search query |
| `limit` | number | No | Max results to return (default: 20) |
| `rerank` | boolean | No | Enable/disable reranking (default: true if configured) |
| `docTypes` | string[] | No | Filter by document type: `"event"`, `"person"`, `"company"` |
| `tracks` | string[] | No | Filter events by track |
| `eventTypes` | string[] | No | Filter events by event type |
| `tags` | string[] | No | Filter events by tag |
| `dates` | string[] | No | Filter events by date |
| `venues` | string[] | No | Filter events by venue building |
| `source` | string | No | Filter events by source |

### Mobile API: POST /api/mobile/ai-search

**File:** `server/mobile-routes.ts`

| Field | Type | Required | Description |
|---|---|---|---|
| `query` | string | Yes | Natural language search query |
| `maxResults` | number | No | Max results (default: 20) |
| `backend` | string | No | `"qdrant"` (default) or `"r2"` |
| `rerank` | boolean | No | Enable/disable reranking (default: true if configured) |
| `types` | string[] | No | Document types to search: `"event"`, `"person"`, `"company"` |
| `filters` | object | No | Filter object with keys: `tracks`, `event_type`, `tags`, `date`, `venue`, `venue_building`, `source`, `speaker_names`, `company_names` |
| `startDate` | string | No | ISO date string for range filtering (YYYY-MM-DD) |
| `endDate` | string | No | ISO date string for range filtering (YYYY-MM-DD) |
| `startTime` | string | No | Time string for range filtering (e.g., "9:00 AM") |
| `endTime` | string | No | Time string for range filtering (e.g., "5:00 PM") |

### Filter Options: GET /api/qdrant/filters

**File:** `server/routes.ts`

Returns available filter values from the PostgreSQL database (not from Qdrant). Used by the frontend to populate filter dropdowns.

```json
{
  "tracks": ["AI & ML", "Health & MedTech", ...],
  "eventTypes": ["Session", "Workshop", ...],
  "venues": ["Austin Convention Center", ...],
  "dates": ["March 7, 2026", ...],
  "sources": ["SXSW", "EDU", "UNOFFICIAL"]
}
```

This endpoint queries the database via:
- `storage.getAllTracks()`
- `storage.getAllEventTypes()`
- `storage.getAllVenues()`
- `storage.getAllDates()`
- Sources are hardcoded: `["SXSW", "EDU", "UNOFFICIAL"]`

---

## Database Tables Accessed

The following PostgreSQL tables are accessed during the search and enrichment process:

### `sxsw_events`

The primary events table. Accessed via:
- `storage.getEventByEventId(eventId)` — fetches a single event by its `event_id` field (used during enrichment of Qdrant event results).
- `storage.getEventsBySpeakerName(name)` — finds all events where a speaker name appears in the `speakers` JSONB array (used during person enrichment).
- `storage.getEventsByCompany(company)` — finds all events where a company appears in the `speakers` JSONB array (used during company enrichment).
- `storage.getAllEvents()` / `storage.getQdrantUnuploadedEvents()` — used during data ingestion.

Key columns: `id`, `event_id`, `title`, `description`, `date`, `start_time`, `end_time`, `venue`, `venue_building`, `venue_address`, `venue_lat`, `venue_lon`, `event_type`, `event_url`, `image_url`, `presented_by`, `source`, `tags` (text array), `tracks` (text array), `speakers` (JSONB array), `r2_uploaded`, `r2_key`, `qdrant_point_id`.

The `speakers` JSONB column stores an array of objects, each with: `name`, `title`, `company`, `imageUrl`, `profileUrl`, `bio`, `speakerType`, `entityId`.

### `speaker_enrichments`

Stores AI-generated enrichment data about speakers and their companies, typically generated via the Perplexity API enrichment pipeline. Accessed via:
- `storage.getSpeakerEnrichment(speakerName, speakerCompany)` — fetches a single enrichment record for a specific speaker. Used during both ingestion (baking enrichment into Qdrant payloads) and search-time enrichment.
- `storage.getCompanyEnrichments(company)` — fetches all enrichment records where `speaker_company` matches. Used for company enrichment.

Key columns: `id`, `speaker_name`, `speaker_company`, `entity_id`, `summary`, `company_summary`, `person_location`, `company_location`, `key_interests`, `linkedin_url`, `company_website`, `citations` (text array), `enriched_at`.

---

## Frontend Consumption

**File:** `client/src/pages/ai-search.tsx`

The frontend AI search page (`/ai-search` route) communicates exclusively with the `/api/qdrant/search` endpoint.

### Request Flow

1. User types a query into the search input.
2. User optionally selects document types (Events, Speakers, Companies), toggles reranking, and applies filters (Track, Event Type, Venue, Date, Source).
3. On pressing Enter or clicking Search, a `POST` request is sent to `/api/qdrant/search`.
4. The frontend uses TanStack Query's `useMutation` to manage the request lifecycle and displays a loading spinner while waiting.

### Response Handling

The frontend receives `QdrantSearchResponse`:

```typescript
interface QdrantSearchResponse {
  success: boolean;
  reranked: boolean;
  rerankAvailable: boolean;
  results: QdrantResult[];
}
```

Each `QdrantResult` has:
- `score` — the relevance score (reranker score if reranked, otherwise cosine similarity)
- `originalScore` — the original cosine similarity score (only present when reranked)
- `docType` — `"event"`, `"person"`, or `"company"`
- `event` / `person` / `company` — the enriched data object (one will be populated based on `docType`)
- `payload` — fallback raw Qdrant payload

### Display

Results are separated by type and displayed in sections:
- **Events** — rendered via `EventRow` component showing title, type, date, time, venue, speaker count, and match score.
- **Speakers** — rendered via `PersonRow` component showing name, title, company, image, location (from enrichment), summary (from enrichment), key interests (from enrichment), event count, and match score.
- **Companies** — rendered via `CompanyRow` component showing name, speaker count, event count, location, website, summary, and match score.

Each result shows a match percentage badge. When reranking was applied, both the reranked score and the original cosine score are displayed. Clicking a result opens a detail dialog (event detail, speaker detail, or company detail).

The filter options for the dropdowns (tracks, event types, venues, dates) are fetched from `GET /api/qdrant/filters` on page load, which queries the PostgreSQL database directly.

---

## Key Source Files

| File | Responsibility |
|---|---|
| `server/qdrant.ts` | Qdrant client setup, embedding generation, collection management, document upload (events/people/companies), search (`searchQdrant`), reranking (`rerankWithCloudflare`), sync management |
| `server/event-document-config.ts` | Configuration for what fields are included in vectorized text, Qdrant payloads, and filterable indexes |
| `server/routes.ts` | Web dashboard API routes including `/api/qdrant/search`, `/api/qdrant/filters`, and enrichment via `enrichEventSpeakers()` |
| `server/mobile-routes.ts` | Mobile API route `/api/mobile/ai-search` with its own enrichment flow via `enrichEvent()` |
| `server/storage.ts` | Database access layer — all PostgreSQL queries for events, speakers, companies, and enrichments |
| `shared/schema.ts` | Database schema definitions including `sxswEvents` and `speakerEnrichments` tables, and their TypeScript types |
| `client/src/pages/ai-search.tsx` | Frontend search UI — query input, filters, result display, dialog interactions |
