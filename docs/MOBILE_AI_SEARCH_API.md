# Mobile AI Search API Documentation

**Base URL:** `https://sxsw.replit.app` (production) or your dev URL

---

## Table of Contents

1. [AI Search Endpoint](#1-ai-search-endpoint)
2. [General Search (find anything)](#2-general-search)
3. [Day-by-Day Search (browse a specific day)](#3-day-by-day-search)
4. [Date Range Search](#4-date-range-search)
5. [Using Filters](#5-using-filters)
6. [Available Filters Endpoint](#6-available-filters-endpoint)
7. [Supporting Endpoints](#7-supporting-endpoints)
8. [Response Types](#8-response-types)
9. [Error Handling](#9-error-handling)
10. [Recipes & Common Patterns](#10-recipes--common-patterns)

---

## 1. AI Search Endpoint

```
POST /api/mobile/ai-search
Content-Type: application/json
```

This is the primary search endpoint. It supports two backends:

| Backend | ID | Description | Filter Support |
|---------|-----|-------------|----------------|
| Qdrant | `"qdrant"` | Semantic vector search. Best for finding events by meaning. **Default.** | Full server-side filtering |
| R2 / Cloudflare AutoRAG | `"r2"` | Document-level AI search. Returns events, people, and companies. | Date/time post-filtering on event results only (person and company results are not filtered) |

### Request Body

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `query` | string | Yes | — | Natural language search query |
| `maxResults` | number | No | 20 | Maximum number of results to return |
| `backend` | string | No | `"qdrant"` | `"qdrant"` or `"r2"` |
| `rerank` | boolean | No | `true` | Enable BGE reranking for better relevance (Qdrant only) |
| `filters` | object | No | — | Qdrant filter object (see [Using Filters](#5-using-filters)) |
| `startDate` | string | No | — | ISO date `"YYYY-MM-DD"` — only return events on or after this date |
| `endDate` | string | No | — | ISO date `"YYYY-MM-DD"` — only return events on or before this date |
| `startTime` | string | No | — | Time string `"HH:MM AM/PM"` — only return events starting at or after this time |
| `endTime` | string | No | — | Time string `"HH:MM AM/PM"` — only return events starting at or before this time |

---

## 2. General Search

Use a natural language query to find relevant events across all dates.

### Example: Find AI-related healthcare events

**Request:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/ai-search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "AI in healthcare",
    "maxResults": 10
  }'
```

**Response:**
```json
{
  "success": true,
  "backend": "qdrant",
  "reranked": true,
  "rerankAvailable": true,
  "results": [
    {
      "type": "event",
      "score": 0.82,
      "originalScore": 0.71,
      "data": {
        "id": "abc-123",
        "eventId": "PP1150001",
        "title": "AI-Powered Diagnostics: The Future of Healthcare",
        "description": "Exploring how machine learning is transforming...",
        "date": "Mar 14, 2026",
        "startTime": "2:00 PM",
        "endTime": "3:00 PM",
        "venue": "Room 301",
        "venueBuilding": "Austin Convention Center",
        "eventType": "Panel",
        "tracks": ["Health", "Tech & AI"],
        "speakers": [
          {
            "name": "Dr. Jane Smith",
            "title": "Chief Medical Officer",
            "company": "HealthTech Inc",
            "imageUrl": "https://...",
            "enrichment": {
              "summary": "Dr. Jane Smith is a pioneer in...",
              "personLocation": "San Francisco, CA",
              "keyInterests": "AI diagnostics, precision medicine",
              "linkedinUrl": "https://linkedin.com/in/..."
            },
            "personEnrichment": { ... },
            "companyEnrichment": {
              "companySummary": "HealthTech Inc is a leading...",
              "companyLocation": "San Francisco, CA",
              "companyWebsite": "https://healthtech.example.com"
            }
          }
        ],
        "source": "SXSW"
      }
    }
  ]
}
```

### Example: Search using R2 backend (returns people and companies too)

**Request:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/ai-search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "venture capital startups",
    "backend": "r2",
    "maxResults": 10
  }'
```

**Response** (may include event, person, and company results):
```json
{
  "success": true,
  "backend": "r2",
  "response": "",
  "results": [
    {
      "type": "event",
      "score": 0.88,
      "data": { ... }
    },
    {
      "type": "person",
      "score": 0.75,
      "data": {
        "speaker": {
          "name": "Alex Johnson",
          "title": "Managing Partner",
          "company": "Acme Ventures",
          "imageUrl": "https://..."
        },
        "events": [ ... ],
        "enrichment": { ... },
        "personEnrichment": {
          "summary": "Alex Johnson is a managing partner at...",
          "personLocation": "Austin, TX",
          "keyInterests": "early-stage startups, SaaS, fintech",
          "linkedinUrl": "",
          "citations": ["https://..."]
        },
        "companyEnrichment": {
          "companySummary": "Acme Ventures is an early-stage VC firm...",
          "companyLocation": "Austin, TX",
          "companyWebsite": "https://acmeventures.example.com"
        }
      }
    },
    {
      "type": "company",
      "score": 0.65,
      "data": {
        "company": "TechStart Capital",
        "speakers": [ ... ],
        "events": [ ... ],
        "companyEnrichment": {
          "companySummary": "TechStart Capital is...",
          "companyLocation": "New York, NY",
          "companyWebsite": "https://techstart.example.com"
        }
      }
    }
  ]
}
```

---

## 3. Day-by-Day Search

To search within a **specific day**, set both `startDate` and `endDate` to the same date.

### Example: Find music events on March 15, 2026

**Request:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/ai-search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "live music performances",
    "startDate": "2026-03-15",
    "endDate": "2026-03-15",
    "maxResults": 15
  }'
```

### Example: Find morning sessions on March 12

**Request:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/ai-search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "keynote session",
    "startDate": "2026-03-12",
    "endDate": "2026-03-12",
    "startTime": "8:00 AM",
    "endTime": "12:00 PM"
  }'
```

### Example: Combine day filter with category filter (Qdrant)

**Request:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/ai-search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "AI panel discussion",
    "startDate": "2026-03-14",
    "endDate": "2026-03-14",
    "filters": {
      "tracks": ["Tech & AI"],
      "event_type": ["Panel"]
    },
    "maxResults": 10
  }'
```

---

## 4. Date Range Search

Search across **multiple days** by setting different start and end dates.

### Example: Find all film events during the second half of SXSW

**Request:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/ai-search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "documentary film screening",
    "startDate": "2026-03-15",
    "endDate": "2026-03-18",
    "filters": {
      "event_type": ["Documentary Feature", "Film Screening"]
    }
  }'
```

---

## 5. Using Filters

Filters are only supported with the **Qdrant backend** (the default). Pass them as an object in the `filters` field.

### Available Filter Fields

| Filter Key | Type | Description | Example |
|-----------|------|-------------|---------|
| `tracks` | string or string[] | Conference track | `["Tech & AI", "Health"]` |
| `event_type` | string or string[] | Event format | `["Panel", "Workshop"]` |
| `tags` | string or string[] | Event tags | `["Badge: Platinum Badge"]` |
| `date` | string or string[] | Exact date match | `["Mar 14, 2026"]` |
| `venue` | string or string[] | Venue room | `["Room 301"]` |
| `venue_building` | string or string[] | Venue building | `["Austin Convention Center"]` |
| `source` | string | Event source | `"SXSW"`, `"EDU"`, or `"UNOFFICIAL"` |
| `speaker_names` | string or string[] | Speaker name | `["Jane Smith"]` |
| `company_names` | string or string[] | Company name | `["Google"]` |

All array filters accept either a single string or an array of strings. When multiple values are provided, results matching **any** of the values are returned (OR logic). When multiple filter keys are used, they are combined with **AND** logic.

### Date Filtering: Two Approaches

There are two ways to filter by date. Choose whichever suits your use case:

| Approach | Fields | Best For |
|----------|--------|----------|
| **Date range** | `startDate` + `endDate` (top-level) | "Show me events from March 14-16" |
| **Exact date match** | `filters.date` | "Show me events on exactly March 14, 2026" |

**Important:** When using `filters.date` with the **Qdrant backend**, values are converted internally to integer format (YYYYMMDD) for comparison, so both `"Mar 14, 2026"` and `"2026-03-14"` work. When using `startDate`/`endDate`, always use ISO format: `"YYYY-MM-DD"`.

With the **R2 backend**, `filters` (tracks, event_type, etc.) are **not supported** — only `startDate`, `endDate`, `startTime`, and `endTime` are applied as post-filters on event results. Person and company results from R2 are never date-filtered.

### Example: Source + Track filter

```json
{
  "query": "education technology",
  "filters": {
    "source": "EDU",
    "tracks": ["K-12 Education", "Higher Education"]
  }
}
```

### Example: Venue filter

```json
{
  "query": "panel discussion",
  "filters": {
    "venue_building": ["Hilton Austin Downtown"]
  }
}
```

### Example: Speaker filter

```json
{
  "query": "startup funding",
  "filters": {
    "speaker_names": ["Jane Smith"]
  }
}
```

---

## 6. Available Filters Endpoint

Discover all available filter values and which fields you can filter on.

```
GET /api/mobile/ai-search/filters
```

**Response:**
```json
{
  "filters": [
    {
      "field": "tracks",
      "type": "keyword",
      "description": "Conference tracks (e.g. 'Tech & AI', 'Music')",
      "values": ["24 Beats Per Second", "Accessibility Solutions", "Arts & Culture", "Tech & AI", ...]
    },
    {
      "field": "event_type",
      "type": "keyword",
      "description": "Event format (e.g. 'Panel', 'Session', 'Meetup')",
      "values": ["Activation", "Panel", "Workshop", "Keynote", ...]
    },
    {
      "field": "date",
      "type": "keyword",
      "description": "Event date strings as stored (e.g. 'Mar 12, 2026')",
      "values": ["Mar 10, 2026", "Mar 11, 2026", "Mar 12, 2026", ...]
    },
    {
      "field": "venue",
      "type": "keyword",
      "description": "Venue room name",
      "values": ["Alamo Lamar", "Austin Convention Center", ...]
    },
    {
      "field": "source",
      "type": "keyword",
      "description": "Event source",
      "values": ["SXSW", "EDU", "UNOFFICIAL"]
    },
    {
      "field": "speaker_names",
      "type": "keyword",
      "description": "Speaker names (use /api/mobile/presenters to discover)"
    },
    {
      "field": "company_names",
      "type": "keyword",
      "description": "Company names (use /api/mobile/presenters to discover)"
    }
  ],
  "backends": [
    { "id": "qdrant", "description": "Semantic vector search with optional BGE reranking (default)", "supportsFilters": true },
    { "id": "r2", "description": "Cloudflare AutoRAG document search", "supportsFilters": false }
  ]
}
```

---

## 7. Supporting Endpoints

### List Events (with pagination & filtering)

```
GET /api/mobile/events
```

| Query Param | Type | Description |
|-------------|------|-------------|
| `search` | string | Text search across title, description, speakers |
| `track` | string | Filter by track name |
| `eventType` | string | Filter by event type |
| `venue` | string | Filter by venue |
| `date` | string | Filter by exact date string |
| `startDate` | string | ISO date — events on or after |
| `endDate` | string | ISO date — events on or before |
| `source` | string | `"SXSW"`, `"EDU"`, or `"UNOFFICIAL"` |
| `tag` | string | Filter by tag |
| `page` | number | Page number (default: 1) |
| `limit` | number | Results per page (default: 50) |

**Example — Get all events on March 14:**
```bash
curl "https://sxsw.replit.app/api/mobile/events?date=2026-03-14&limit=20"
```

**Example — Search for AI events from EDU source:**
```bash
curl "https://sxsw.replit.app/api/mobile/events?search=artificial+intelligence&source=EDU"
```

**Response:**
```json
{
  "events": [ ... ],
  "total": 142,
  "page": 1,
  "limit": 50,
  "totalPages": 3
}
```

### Get Single Event

```
GET /api/mobile/events/:id
```

Accepts either the internal UUID `id` or the SXSW `eventId` (e.g., `PP1150001`).

**Example:**
```bash
curl "https://sxsw.replit.app/api/mobile/events/PP1150001"
```

### List Presenters

```
GET /api/mobile/presenters
```

| Query Param | Type | Description |
|-------------|------|-------------|
| `search` | string | Search by speaker name |
| `company` | string | Filter by company name |
| `page` | number | Page number |
| `limit` | number | Results per page |

**Example:**
```bash
curl "https://sxsw.replit.app/api/mobile/presenters?search=smith&limit=10"
```

### Get Single Presenter

```
GET /api/mobile/presenters/:name
```

Returns the presenter's info, their events, and AI enrichment data.

**Example:**
```bash
curl "https://sxsw.replit.app/api/mobile/presenters/Jane%20Smith"
```

### List Filter Options

```
GET /api/mobile/filters
```

Returns available tracks, event types, and sources for use with the events listing endpoint.

### LLM Chat Endpoint

```
POST /api/mobile/llm
Content-Type: application/json
```

Provides access to Claude for conversational AI features.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `query` | string | Yes* | Single-turn query (use `query` OR `messages`) |
| `messages` | array | Yes* | Multi-turn conversation: `[{role, content}, ...]` |
| `model` | string | No | Model name (default: `"claude-sonnet-4-5"`) |
| `system` | string | No | System prompt |
| `max_tokens` | number | No | Max response tokens (default: 4096) |

**Example — Single turn:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/llm \
  -H "Content-Type: application/json" \
  -d '{
    "query": "Summarize the top AI trends at SXSW 2026",
    "system": "You are a helpful SXSW conference assistant."
  }'
```

**Example — Multi-turn conversation:**
```bash
curl -X POST https://sxsw.replit.app/api/mobile/llm \
  -H "Content-Type: application/json" \
  -d '{
    "messages": [
      {"role": "user", "content": "What are the best AI panels?"},
      {"role": "assistant", "content": "Here are some top AI panels..."},
      {"role": "user", "content": "Which ones are on March 14?"}
    ]
  }'
```

---

## 8. Response Types

The AI search endpoint can return three types of results:

### Event Result
```json
{
  "type": "event",
  "score": 0.82,
  "originalScore": 0.71,
  "data": {
    "id": "uuid",
    "eventId": "PP1150001",
    "title": "...",
    "description": "...",
    "date": "Mar 14, 2026",
    "startTime": "2:00 PM",
    "endTime": "3:00 PM",
    "venue": "Room 301",
    "venueBuilding": "Austin Convention Center",
    "venueAddress": "500 E Cesar Chavez St., Austin, TX",
    "venueLat": "30.263",
    "venueLon": "-97.740",
    "eventType": "Panel",
    "eventUrl": "https://schedule.sxsw.com/2026/events/PP1150001",
    "tracks": ["Tech & AI"],
    "tags": ["Badge: Platinum Badge", "Level: Intermediate"],
    "speakers": [ ... ],
    "imageUrl": "https://...",
    "presentedBy": "HealthTech Inc",
    "source": "SXSW",
    "scrapedAt": "2026-01-15T10:30:00.000Z"
  }
}
```

### Person Result (R2 backend only)
```json
{
  "type": "person",
  "score": 0.75,
  "data": {
    "speaker": { "name": "...", "title": "...", "company": "...", "imageUrl": "..." },
    "events": [ ... ],
    "personEnrichment": {
      "summary": "...",
      "personLocation": "...",
      "keyInterests": "...",
      "linkedinUrl": "...",
      "citations": [ ... ]
    },
    "companyEnrichment": {
      "companySummary": "...",
      "companyLocation": "...",
      "companyWebsite": "..."
    }
  }
}
```

### Company Result (R2 backend only)
```json
{
  "type": "company",
  "score": 0.65,
  "data": {
    "company": "Company Name",
    "speakers": [ ... ],
    "events": [ ... ],
    "companyEnrichment": {
      "companySummary": "...",
      "companyLocation": "...",
      "companyWebsite": "..."
    }
  }
}
```

---

## 9. Error Handling

All endpoints return errors in a consistent format:

```json
{
  "message": "Description of what went wrong"
}
```

| HTTP Status | Meaning |
|-------------|---------|
| 400 | Bad request (missing query, backend not configured) |
| 404 | Resource not found (event/presenter endpoints) |
| 500 | Internal server error |
| Other | When using the R2 backend, Cloudflare HTTP errors are passed through with their original status code |

---

## 10. Recipes & Common Patterns

### Recipe: "What's happening today?"

Search for events on a specific day with a broad query:

```json
{
  "query": "interesting events happening today",
  "startDate": "2026-03-14",
  "endDate": "2026-03-14",
  "maxResults": 20
}
```

### Recipe: "What's happening this afternoon?"

```json
{
  "query": "events and sessions",
  "startDate": "2026-03-14",
  "endDate": "2026-03-14",
  "startTime": "12:00 PM",
  "endTime": "6:00 PM",
  "maxResults": 15
}
```

### Recipe: "Find networking events near me"

```json
{
  "query": "networking meetup social mixer",
  "startDate": "2026-03-14",
  "endDate": "2026-03-14",
  "filters": {
    "event_type": ["Meet Up", "Social", "Party"],
    "venue_building": ["Hilton Austin Downtown"]
  }
}
```

### Recipe: "Find all panels by a specific company"

```json
{
  "query": "panel discussion presentation",
  "filters": {
    "company_names": ["Google"],
    "event_type": ["Panel", "Presentation", "Featured Session"]
  }
}
```

### Recipe: "Browse unofficial/fringe events"

```json
{
  "query": "party music networking",
  "filters": {
    "source": "UNOFFICIAL"
  },
  "maxResults": 20
}
```

### Recipe: "Find education events for K-12 teachers"

```json
{
  "query": "classroom teaching strategies",
  "filters": {
    "source": "EDU",
    "tracks": ["K-12 Education", "Teaching & Learning"]
  }
}
```

### Recipe: Full day itinerary builder

Call the search endpoint multiple times with different time windows:

```
Morning:   startTime "8:00 AM"  / endTime "12:00 PM"
Afternoon: startTime "12:00 PM" / endTime "5:00 PM"
Evening:   startTime "5:00 PM"  / endTime "11:59 PM"
```

Each call can have a different query to match different interests across the day.
