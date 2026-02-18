# SXSW Mobile API Documentation

Base URL: `/api/mobile`

All endpoints are public unless noted otherwise. Authenticated endpoints require a Stytch session token sent as `Authorization: Bearer <token>`.

---

## Events

### List / Search Events

```
GET /api/mobile/events
```

Search and filter events with pagination.

**Query Parameters:**

| Parameter   | Type   | Default | Description |
|-------------|--------|---------|-------------|
| `search`    | string | —       | Full-text search across title, description, and presentedBy |
| `track`     | string | —       | Filter by track (exact match, e.g. `Tech & AI`) |
| `tag`       | string | —       | Filter by tag (exact match) |
| `source`    | string | —       | Filter by source: `SXSW`, `EDU`, or `UNOFFICIAL` |
| `eventType` | string | —       | Filter by event type (e.g. `Panel`, `Session`, `Keynote`) |
| `venue`     | string | —       | Filter by venue building name (partial match) |
| `date`      | string | —       | Filter by date (partial match, e.g. `Mar 13`) |
| `startDate` | string | —       | Filter events on or after this date |
| `endDate`   | string | —       | Filter events on or before this date |
| `page`      | number | 1       | Page number |
| `limit`     | number | 20      | Results per page (max 100) |

**Response:**

```json
{
  "events": [Event],
  "total": 1500,
  "page": 1,
  "limit": 20,
  "totalPages": 75
}
```

---

### Get Event by ID

```
GET /api/mobile/events/:id
```

Retrieve a single event by its internal UUID or event ID. Returns the event with all speakers enriched with AI-generated data.

**Path Parameters:**

| Parameter | Description |
|-----------|-------------|
| `id`      | Internal UUID or original event ID (e.g. `PP1150667`) |

**Response:** `Event` object (see schema below)

**Error Responses:**
- `404` — Event not found

---

## Presenters (Speakers)

### List / Search Presenters

```
GET /api/mobile/presenters
```

Search and filter presenters with pagination.

**Query Parameters:**

| Parameter | Type   | Default | Description |
|-----------|--------|---------|-------------|
| `search`  | string | —       | Search by presenter name (partial match) |
| `company` | string | —       | Filter by company name (partial match) |
| `page`    | number | 1       | Page number |
| `limit`   | number | 20      | Results per page (max 100) |

**Response:**

```json
{
  "presenters": [
    {
      "name": "Jane Doe",
      "title": "CEO",
      "company": "Acme Corp",
      "imageUrl": "https://...",
      "eventCount": 3
    }
  ],
  "total": 4200,
  "page": 1,
  "limit": 20,
  "totalPages": 210
}
```

---

### Get Presenter Detail

```
GET /api/mobile/presenters/:name
```

Retrieve detailed information about a specific presenter, including their events (with enriched speaker data) and AI enrichment.

**Path Parameters:**

| Parameter | Description |
|-----------|-------------|
| `name`    | URL-encoded presenter name (e.g. `Jane%20Doe`) |

**Response:**

```json
{
  "speaker": {
    "name": "Jane Doe",
    "title": "CEO",
    "company": "Acme Corp",
    "imageUrl": "https://...",
    "bio": "Full biography text...",
    "speakerType": "Speaker",
    "entityId": 123456,
    "profileUrl": "https://schedule.sxsw.com/2026/contributors/123456"
  },
  "events": [Event],
  "enrichment": SpeakerEnrichment | null,
  "personEnrichment": {
    "summary": "AI-generated person summary...",
    "personLocation": "Austin, TX, USA",
    "keyInterests": "AI, Machine Learning, Ethics",
    "linkedinUrl": "https://linkedin.com/in/...",
    "citations": ["https://source1.com", "https://source2.com"]
  } | null,
  "companyEnrichment": {
    "companySummary": "AI-generated company summary...",
    "companyLocation": "San Francisco, CA, USA",
    "companyWebsite": "https://acmecorp.com"
  } | null
}
```

**Error Responses:**
- `404` — Presenter not found

---

## Companies

### List / Search Companies

```
GET /api/mobile/companies
```

Search and list companies with pagination. Companies are derived from speakers associated with events.

**Query Parameters:**

| Parameter | Type   | Default | Description |
|-----------|--------|---------|-------------|
| `search`  | string | —       | Search by company name (partial match) |
| `page`    | number | 1       | Page number |
| `limit`   | number | 20      | Results per page (max 100) |

**Response:**

```json
{
  "companies": [
    {
      "company": "Google",
      "speakerCount": 10,
      "eventCount": 10
    }
  ],
  "total": 2500,
  "page": 1,
  "limit": 20,
  "totalPages": 125
}
```

---

### Get Company Detail

```
GET /api/mobile/companies/:name
```

Retrieve detailed information about a specific company, including all associated speakers (with individual enrichments), their events (with enriched speaker data), and AI-generated company enrichment.

**Path Parameters:**

| Parameter | Description |
|-----------|-------------|
| `name`    | URL-encoded company name (e.g. `Google%20DeepMind`) |

**Response:**

```json
{
  "company": "Google",
  "speakers": [
    {
      "name": "Jane Doe",
      "title": "Engineering Lead",
      "company": "Google",
      "imageUrl": "https://...",
      "bio": "...",
      "speakerType": "Speaker",
      "entityId": 123456,
      "profileUrl": "https://...",
      "enrichment": SpeakerEnrichment | null,
      "personEnrichment": {
        "summary": "...",
        "personLocation": "...",
        "keyInterests": "...",
        "linkedinUrl": "...",
        "citations": []
      } | null
    }
  ],
  "events": [Event],
  "enrichment": SpeakerEnrichment | null,
  "companyEnrichment": {
    "companySummary": "AI-generated company summary...",
    "companyLocation": "Mountain View, CA, USA",
    "companyWebsite": "https://google.com"
  } | null
}
```

**Error Responses:**
- `404` — Company not found (no speakers or events associated)

---

## Unified Search

### Search Across All Entities

```
GET /api/mobile/search
```

Search across events, presenters, and companies simultaneously. Returns top results from each category.

**Query Parameters:**

| Parameter | Type   | Default | Description |
|-----------|--------|---------|-------------|
| `q`       | string | **required** | Search query |
| `limit`   | number | 10      | Max results per category (max 50) |

**Response:**

```json
{
  "query": "AI",
  "events": {
    "results": [Event],
    "total": 350
  },
  "presenters": {
    "results": [
      {
        "name": "...",
        "title": "...",
        "company": "...",
        "imageUrl": "...",
        "eventCount": 3
      }
    ],
    "total": 120
  },
  "companies": {
    "results": [
      {
        "company": "...",
        "speakerCount": 5,
        "eventCount": 8
      }
    ],
    "total": 45
  }
}
```

**Error Responses:**
- `400` — `q` query parameter is required

---

## AI-Powered Search

### Semantic Search

```
POST /api/mobile/ai-search
```

Perform AI-powered semantic search using either Qdrant vector search or Cloudflare AutoRAG.

**Request Body:**

```json
{
  "query": "AI ethics panels on Friday",
  "maxResults": 20,
  "backend": "qdrant",
  "rerank": true,
  "types": ["event", "person", "company"],
  "filters": {
    "tracks": ["Tech & AI"],
    "event_type": ["Panel"],
    "date": ["Mar 14, 2026"],
    "source": "SXSW",
    "speaker_names": ["Jane Doe"],
    "company_names": ["Google"],
    "venue": ["JW Marriott"],
    "venue_building": ["JW Marriott"]
  },
  "startDate": "2026-03-12",
  "endDate": "2026-03-16",
  "startTime": "09:00 AM",
  "endTime": "05:00 PM"
}
```

| Field        | Type     | Default   | Description |
|--------------|----------|-----------|-------------|
| `query`      | string   | **required** | Natural language search query |
| `maxResults` | number   | 20        | Maximum number of results |
| `backend`    | string   | `qdrant`  | Search backend: `qdrant` or `r2` |
| `rerank`     | bool     | true      | Enable BGE reranking (Qdrant only) |
| `types`      | string[] | all       | Filter by entity type: `event`, `person`, `company`. Omit to search all types. |
| `filters`    | object   | —         | Filter object (Qdrant only, see below) |
| `startDate`  | string   | —         | Filter events on or after (YYYY-MM-DD) |
| `endDate`    | string   | —         | Filter events on or before (YYYY-MM-DD) |
| `startTime`  | string   | —         | Filter events starting at or after (e.g. `09:00 AM`) |
| `endTime`    | string   | —         | Filter events starting at or before (e.g. `05:00 PM`) |

**Response:**

Results are a mixed array of events, people, and companies, each with a `type` field to distinguish them:

```json
{
  "success": true,
  "backend": "qdrant",
  "reranked": true,
  "rerankAvailable": true,
  "results": [
    {
      "type": "event",
      "score": 0.95,
      "originalScore": 0.87,
      "data": Event
    },
    {
      "type": "person",
      "score": 0.82,
      "data": {
        "name": "Jane Doe",
        "title": "CEO",
        "company": "Acme Corp",
        "imageUrl": "...",
        "bio": "...",
        "speakerType": "Primary",
        "profileUrl": "...",
        "eventCount": 3,
        "enrichment": {
          "summary": "...",
          "keyInterests": "...",
          "personLocation": "Austin, TX",
          "linkedinUrl": "...",
          "companySummary": "...",
          "companyLocation": "...",
          "companyWebsite": "..."
        }
      }
    },
    {
      "type": "company",
      "score": 0.75,
      "data": {
        "company": "Acme Corp",
        "speakerCount": 5,
        "eventCount": 8,
        "speakers": [
          { "name": "Jane Doe", "title": "CEO", "imageUrl": "..." }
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

**Note:** Speaker and company profiles must be uploaded to Qdrant first using the upload endpoints below. Use `POST /api/qdrant/upload-all-entities` to upload all events, people, and companies at once.

---

### Get AI Search Filters

```
GET /api/mobile/ai-search/filters
```

Returns available filter fields and values for AI search, plus available search backends.

**Response:**

```json
{
  "filters": [
    {
      "field": "doc_type",
      "type": "keyword",
      "description": "Document type (use 'types' parameter in search body instead for convenience)",
      "values": ["event", "person", "company"]
    },
    {
      "field": "tracks",
      "type": "keyword[]",
      "description": "Conference tracks",
      "values": ["Tech & AI", "Music", ...]
    },
    {
      "field": "event_type",
      "type": "keyword",
      "description": "Event format",
      "values": ["Panel", "Session", ...]
    }
  ],
  "types": {
    "description": "Filter results by entity type. Pass as array in 'types' field of the search request body.",
    "values": ["event", "person", "company"],
    "default": "all types returned when not specified"
  },
  "backends": [
    { "id": "qdrant", "description": "Semantic vector search with optional BGE reranking (default)", "supportsFilters": true },
    { "id": "r2", "description": "Cloudflare AutoRAG document search", "supportsFilters": false }
  ]
}
```

---

## Qdrant Entity Upload Endpoints

These endpoints are used to upload events, people, and company profiles to Qdrant for vector search. All endpoints run uploads in the background.

### Upload Events Only

```
POST /api/qdrant/upload-all
```

Uploads all un-uploaded events to Qdrant. Each event gets `doc_type: "event"`.

### Upload People Only

```
POST /api/qdrant/upload-people
```

Uploads all unique speakers/presenters as standalone Qdrant points with `doc_type: "person"`. Each person point includes their bio, enrichment data, and associated event titles.

### Upload Companies Only

```
POST /api/qdrant/upload-companies
```

Uploads all unique companies as standalone Qdrant points with `doc_type: "company"`. Each company point includes enrichment data, associated speaker names, and event titles.

### Upload All Entities (Events + People + Companies)

```
POST /api/qdrant/upload-all-entities
```

Uploads events, people, and companies to Qdrant sequentially. This is the recommended endpoint for a full sync.

### Check Upload Progress

```
GET /api/qdrant/progress
```

Returns current sync status and progress counters.

### Cancel Upload

```
POST /api/qdrant/cancel
```

Cancels an in-progress upload.

---

## Filters

### Get General Filters

```
GET /api/mobile/filters
```

Returns available filter options for events.

**Response:**

```json
{
  "tracks": [
    { "track": "Tech & AI", "eventCount": 150 }
  ],
  "eventTypes": [
    { "eventType": "Panel", "eventCount": 200 }
  ],
  "sources": ["SXSW", "EDU", "UNOFFICIAL"]
}
```

---

## LLM Proxy

### Send LLM Query

```
POST /api/mobile/llm
```

Send messages to Claude for AI-powered responses.

**Request Body:**

```json
{
  "query": "What are the best AI panels at SXSW?",
  "model": "claude-sonnet-4-5",
  "system": "You are a helpful SXSW assistant.",
  "max_tokens": 4096,
  "messages": [
    { "role": "user", "content": "What are the best panels?" },
    { "role": "assistant", "content": "Here are some great panels..." },
    { "role": "user", "content": "Tell me more about the first one" }
  ]
}
```

| Field        | Type   | Default           | Description |
|--------------|--------|-------------------|-------------|
| `query`      | string | —                 | Single query (use this OR `messages`) |
| `messages`   | array  | —                 | Conversation history (use this OR `query`) |
| `model`      | string | `claude-sonnet-4-5` | Model to use |
| `system`     | string | —                 | System prompt |
| `max_tokens` | number | 4096              | Max response tokens |

**Response:**

```json
{
  "success": true,
  "model": "claude-sonnet-4-5",
  "response": "Here are the best AI panels...",
  "messages": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ],
  "usage": {
    "inputTokens": 150,
    "outputTokens": 500
  },
  "stopReason": "end_turn"
}
```

---

## User Profile & Saved Events

*All endpoints require authentication via `Authorization: Bearer <token>`*

### Get My Profile

```
GET /api/mobile/me
```

**Response (authenticated):**

```json
{
  "profile": {
    "id": "uuid",
    "email": "user@example.com",
    "name": "John Doe",
    "phone": "+1234567890",
    "role": "Developer",
    "company": "Acme Corp",
    "bio": "...",
    "preferences": {},
    "createdAt": "2026-01-15T00:00:00.000Z",
    "updatedAt": "2026-02-18T00:00:00.000Z"
  },
  "email": "user@example.com",
  "authenticated": true
}
```

**Response (unauthenticated):**

```json
{
  "profile": null,
  "email": null,
  "authenticated": false
}
```

### Update My Profile

```
PATCH /api/mobile/me
```

**Request Body:** Any profile fields to update (except `id`, `email`, `createdAt`).

```json
{
  "name": "Jane Doe",
  "company": "New Corp",
  "bio": "Updated bio"
}
```

### List Saved Events

```
GET /api/mobile/me/saved-events
```

Returns all saved events with full enriched event data.

### Save an Event

```
POST /api/mobile/me/saved-events
```

**Request Body:**

```json
{ "eventId": "event-uuid" }
```

### Unsave an Event

```
DELETE /api/mobile/me/saved-events/:eventId
```

### Check if Event is Saved

```
GET /api/mobile/me/saved-events/:eventId/check
```

**Response:**

```json
{ "saved": true }
```

---

## Data Schemas

### Event Object

```json
{
  "id": "uuid",
  "eventId": "PP1150667",
  "title": "Event Title",
  "description": "Full description...",
  "date": "Mar 13, 2026",
  "startTime": "11:30 AM",
  "endTime": "12:30 PM",
  "venue": "Room 201-202",
  "venueBuilding": "JW Marriott",
  "venueAddress": "110 E 2nd St., Austin, TX",
  "venueLat": "30.2645713",
  "venueLon": "-97.7403547",
  "venueUrl": "https://schedule.sxsw.com/2026/venues/V0123",
  "eventType": "Panel",
  "eventUrl": "https://schedule.sxsw.com/2026/events/PP1150667",
  "tags": ["Badge: Platinum Badge", "Level: Intermediate"],
  "tracks": ["Tech & AI"],
  "speakers": [EnrichedSpeaker],
  "imageUrl": "https://images.sxsw.com/...",
  "presentedBy": "Company Name",
  "source": "SXSW",
  "scrapedAt": "2026-02-11T03:53:12.276Z"
}
```

### EnrichedSpeaker Object

```json
{
  "name": "Jane Doe",
  "title": "CEO",
  "company": "Acme Corp",
  "imageUrl": "https://...",
  "profileUrl": "https://schedule.sxsw.com/2026/contributors/123456",
  "entityId": 123456,
  "bio": "Full biography...",
  "speakerType": "Speaker",
  "enrichment": {
    "id": "uuid",
    "speakerName": "Jane Doe",
    "speakerCompany": "Acme Corp",
    "entityId": null,
    "summary": "AI-generated summary...",
    "companySummary": "AI-generated company summary...",
    "personLocation": "Austin, TX",
    "companyLocation": "San Francisco, CA",
    "keyInterests": "AI, Machine Learning",
    "linkedinUrl": "https://linkedin.com/in/...",
    "companyWebsite": "https://acmecorp.com",
    "citations": ["https://source1.com"],
    "enrichedAt": "2026-02-13T06:41:02.678Z"
  },
  "personEnrichment": {
    "summary": "AI-generated summary...",
    "personLocation": "Austin, TX",
    "keyInterests": "AI, Machine Learning",
    "linkedinUrl": "https://linkedin.com/in/...",
    "citations": ["https://source1.com"]
  },
  "companyEnrichment": {
    "companySummary": "AI-generated company summary...",
    "companyLocation": "San Francisco, CA",
    "companyWebsite": "https://acmecorp.com"
  }
}
```

### SpeakerEnrichment Object

```json
{
  "id": "uuid",
  "speakerName": "Jane Doe",
  "speakerCompany": "Acme Corp",
  "entityId": null,
  "summary": "AI-generated person summary...",
  "companySummary": "AI-generated company summary...",
  "personLocation": "Austin, TX, USA",
  "companyLocation": "San Francisco, CA, USA",
  "keyInterests": "AI, Machine Learning, Ethics",
  "linkedinUrl": "https://linkedin.com/in/janedoe",
  "companyWebsite": "https://acmecorp.com",
  "citations": ["https://source1.com", "https://source2.com"],
  "enrichedAt": "2026-02-13T06:41:02.678Z"
}
```

---

## Error Responses

All endpoints return errors in this format:

```json
{
  "message": "Description of the error"
}
```

Common HTTP status codes:
- `400` — Bad request (missing required parameters)
- `401` — Authentication required
- `404` — Resource not found
- `500` — Internal server error
