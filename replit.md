# SXSW Event Scraper

## Overview
A full-stack application that scrapes all events from the official SXSW 2026 schedule (schedule.sxsw.com), stores them in PostgreSQL, and uploads individual event JSON files to Cloudflare R2 for AI search. Features interactive venue maps, AI-powered speaker enrichment via Perplexity API, and Qdrant vector database integration for semantic search with hybrid filtering.

## Architecture
- **Frontend**: React + Vite + TanStack Query dashboard at port 5000
- **Backend**: Express.js API server
- **Database**: PostgreSQL (Neon-backed via Replit)
- **External**: Cloudflare R2 (S3-compatible) for event file storage, Perplexity API for speaker enrichment, Qdrant Cloud for vector search, OpenAI for embeddings

## Key Technical Details

### Scraping Strategy
The SXSW schedule sites are SPAs (Single Page Applications). We discovered hidden internal APIs:
1. **Search API**: `POST /{year}/search` with CSRF token - returns all event IDs
2. **Event Details API**: `GET /api/web/{year}/events/{eventId}` - returns rich JSON for individual events
Currently targeting SXSW 2026.

**Three sources are scraped:**
- **SXSW** (`schedule.sxsw.com`) - Main SXSW schedule. Events tagged with source="SXSW".
- **SXSW EDU** (`schedule.sxswedu.com`) - EDU events. Events tagged with source="EDU" and have "EDU" in their tags array.
- **Unofficial** (`rsvpatx.com/rsvp-list`) - Unofficial/satellite SXSW events. Events tagged with source="UNOFFICIAL". Scraped via `server/unofficial-scraper.ts`.

**Official scraper** (`server/scraper.ts`):
1. Fetches CSRF token from each source's HTML page
2. Posts to search API to get all event IDs at once
3. Fetches each event's full details in batches of 10 with 300ms delay
4. Upserts events into PostgreSQL with deduplication
5. Captures speaker bio, entityId, and speakerType from API contributors
6. SXSW is scraped first; EDU events with the same eventId as an existing SXSW event are skipped to prevent duplicates
7. Triggering a scrape runs both sources sequentially in a single job
8. After scraping completes, auto-enrichment runs via Perplexity for all unenriched speakers and companies

**Unofficial scraper** (`server/unofficial-scraper.ts`):
1. Fetches the rsvpatx.com/rsvp-list page and parses event listings (bullet-pointed entries with RSVP links)
2. Follows each RSVP link to extract details from Eventbrite, Luma, Splashthat, and other platforms
3. Uses JSON-LD structured data, Open Graph meta tags, and DOM scraping as initial data extraction
4. **LLM enrichment** via Anthropic Claude Sonnet 4.5 (`server/llm-event-analyzer.ts`) for robust extraction:
   - Extracts comprehensive event details (title, description, speakers with titles/companies, venue, dates, times, pricing)
   - Generates rich contextual tags (15+ per event) with correct "SXSW 2026" year tagging
   - Falls back to traditional scraping if LLM is unavailable
5. Detects multi-event pages (e.g., "Fast Company House" with multiple sub-events) via schedule/agenda sections and JSON-LD ItemList
6. Converts scraped data into InsertSxswEvent format with source="UNOFFICIAL"
7. Preserves RSVP URLs in eventUrl field for easy user access
8. Batches requests (2 at a time) with 1.5s delay between batches, 500ms LLM delay

### LLM Integration (Anthropic Claude Sonnet 4.5)
- Uses Replit AI Integrations (no API key required, billed to Replit credits)
- Model: `claude-sonnet-4-5` via `@anthropic-ai/sdk` with Replit base URL
- **Prompts stored in dedicated files** for easy editing:
  - `server/prompts/unofficial-event-extraction.txt` - Event data extraction prompt
  - `server/prompts/unofficial-event-tagging.txt` - Event tag generation prompt
- Module: `server/llm-event-analyzer.ts` with two main functions:
  - `analyzeEventWithLLM()` - Extracts structured event data from page content
  - `generateEventTags()` - Creates contextual tags from extracted data
- Page content is prepared by stripping HTML to text, truncating to 8000 chars

### Database Schema
- `sxsw_events` - Main events table with title, description, speakers (JSONB with name/title/company/bio/entityId/speakerType), tags, tracks, venue, dates, source (SXSW, EDU, or UNOFFICIAL), R2 upload status, Qdrant upload status (qdrantUploaded, qdrantPointId)
- `scrape_jobs` - Tracks scraping progress (status, counts, errors)
- `speaker_enrichments` - Caches Perplexity AI enrichment data per speaker (summary, companySummary, personLocation, companyLocation, keyInterests, linkedinUrl, companyWebsite, citations)
- `users` - Default user table (unused)
- `user_profiles` - User profiles keyed by email, with name, phone, role, company, bio, and JSONB preferences (interests, preferredTracks, preferredEventTypes, preferredTags, extensible with index signature)
- `saved_events` - Junction table linking user profiles to saved events (unique constraint on userProfileId + eventId, cascading deletes)

### User Profile API Endpoints
- `POST /api/user-profiles` - Create a new user profile (email required, unique)
- `GET /api/user-profiles/by-email/:email` - Look up profile by email
- `GET /api/user-profiles/:id` - Get profile by ID
- `PATCH /api/user-profiles/:id` - Update profile fields
- `DELETE /api/user-profiles/:id` - Delete profile (cascades to saved events)
- `POST /api/user-profiles/:id/saved-events` - Save an event (body: `{ eventId }`)
- `DELETE /api/user-profiles/:id/saved-events/:eventId` - Unsave an event
- `GET /api/user-profiles/:id/saved-events` - List all saved events for a profile
- `GET /api/user-profiles/:id/saved-events/:eventId/check` - Check if event is saved

### Feature Flags (`server/feature-flags.ts`)
- `AUTO_ENRICH_ON_SCRAPE` (default: `true`) - When enabled, AI enrichment of speakers and companies via Perplexity runs automatically after scraping completes. When disabled, scraping skips auto-enrichment but manual enrichment via the UI/API still works.

### Speaker Enrichment (Perplexity API)
- Uses "sonar" model with structured prompt requesting: person summary, location, key interests, LinkedIn URL, company summary, company location, company website
- Results cached in speaker_enrichments table (lookup by name+company)
- Parser handles varying markdown formats (### headers, **bold:** labels, plain labels)
- Requires: PERPLEXITY_API_KEY secret

### R2 Upload
Each event is uploaded as `sxsw-events/{eventId}.json` to Cloudflare R2 using S3-compatible API.
Requires: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME

### Event Document Configuration (`server/event-document-config.ts`)
Standalone config file that defines what data gets included in Qdrant vectorization, R2 uploads, and Qdrant filterable fields. Edit this file to change:
- **Vectorization template**: Which event/speaker/enrichment fields are combined into the vector embedding text, with labels and enabled toggles
- **R2 event document fields**: Which fields are included in JSON files uploaded to Cloudflare R2, including core fields, speaker fields, and enrichment fields
- **Qdrant filterable fields**: Which payload fields get indexed in Qdrant for keyword/text filtering

### Qdrant Vector Database Integration (`server/qdrant.ts`)
Alternative/complementary search backend using Qdrant for vectorized semantic search with hybrid filtering.
- **Embedding model**: OpenAI `text-embedding-3-small` (1536 dimensions)
- **Collection**: `sxsw-events-2026` with cosine distance metric
- **Rich text vectorization**: Configured via `server/event-document-config.ts` — combines event title, description, speaker names/bios, company names, speaker enrichment summaries, and company enrichment summaries into a single text for embedding
- **Filterable payload fields**: Configured via `server/event-document-config.ts` — indexed in Qdrant for filtering (tracks, event_type, tags, date, date_int, start_time_minutes, end_time_minutes, venue, venue_building, source, speaker_names, company_names, searchable_text)
- **Date/time range filtering**: `date_int` (integer YYYYMMDD), `start_time_minutes` and `end_time_minutes` (integer minutes-since-midnight) enable range queries via `startDate`, `endDate`, `startTime`, `endTime` parameters
- **Deterministic point IDs**: Generated from event IDs via UUID v5 for idempotent uploads
- **Hybrid search**: Combines vector similarity with Qdrant payload filters
- **BGE Reranking**: Optional reranking via Cloudflare Workers AI `@cf/baai/bge-reranker-base` model. Prefetches 3x candidates, reranks, returns top N. Toggle via `rerank` parameter (default: true).
- **DB tracking**: `qdrantUploaded` boolean and `qdrantPointId` text fields on sxsw_events table
- Requires: QDRANT_URL, QDRANT_API_KEY, OPENAI_API_KEY secrets
- Reranking requires: CLOUDFLARE_WORKERS_AI_TOKEN, R2_ACCOUNT_ID secrets

### API Endpoints
- `GET /api/events` - List all scraped events (paginated with search/filter)
- `GET /api/events/:id` - Get single event
- `GET /api/stats` - Get aggregate statistics
- `GET /api/scrape/status` - Get latest scrape job status
- `POST /api/scrape/start` - Start scraping (body: `{ source: "SXSW" | "EDU" | "UNOFFICIAL" }` optional)
- `GET /api/r2/status` - Check R2 configuration
- `POST /api/r2/upload-all` - Upload all un-uploaded events to R2
- `GET /api/speakers/search?name=X&company=Y` - Search speaker with events and cached enrichment
- `POST /api/speakers/enrich` - Trigger Perplexity enrichment for a speaker
- `GET /api/companies/search?company=X` - Search company: returns speakers, events, and enrichment data
- `POST /api/companies/enrich` - Trigger Perplexity enrichment for a company (summary, website, location, products)
- `POST /api/ai-search` - Proxy to Cloudflare AI Search (body: `{ query: string, maxResults?: number }`)
- `GET /api/qdrant/status` - Check Qdrant configuration and collection status
- `POST /api/qdrant/upload-all` - Vectorize and upload all un-uploaded events to Qdrant
- `POST /api/qdrant/ensure-collection` - Create/verify Qdrant collection with indexes
- `POST /api/qdrant/search` - Semantic search via Qdrant (body: `{ query, limit?, filters? }`)
- `POST /api/qdrant/cancel` - Cancel running Qdrant sync job
- `GET /api/qdrant/progress` - Get current Qdrant sync progress (running, uploaded, errors, total, status)

### Mobile API Endpoints (for external mobile app consumption)
All mobile endpoints are under `/api/mobile/` and return paginated, filterable JSON responses.
- `GET /api/mobile/events` - Search/filter events with pagination
  - Query params: `search`, `track`, `tag`, `source` (SXSW|EDU|UNOFFICIAL), `eventType`, `venue`, `date`, `startDate`, `endDate`, `page` (default 1), `limit` (default 20, max 100)
  - Returns: `{ events[], total, page, limit, totalPages }`
- `GET /api/mobile/events/:id` - Get single event by ID (supports both internal UUID and eventId)
- `GET /api/mobile/presenters` - Search/filter presenters with pagination
  - Query params: `search`, `company`, `page`, `limit`
  - Returns: `{ presenters[], total, page, limit, totalPages }`
- `GET /api/mobile/presenters/:name` - Get presenter details with events and enrichment
  - Returns: `{ speaker, events[], enrichment }`
- `POST /api/mobile/ai-search` - AI-powered search with dual backend support
  - Body: `{ query: string, maxResults?: number, backend?: "qdrant"|"r2", rerank?: boolean, filters?: { tracks?, event_type?, tags?, date?, venue?, venue_building?, source?, speaker_names?, company_names? }, startDate?, endDate?, startTime?, endTime? }`
  - Defaults to Qdrant backend with BGE reranking enabled
  - Qdrant: Returns `{ success, backend, reranked, rerankAvailable, results[] }` with enriched event results and optional rerank scores
  - R2: Returns `{ success, backend, response, results[] }` with enriched event/person/company results
- `GET /api/mobile/ai-search/filters` - Get available filter fields and values for Qdrant backend, plus list of available backends
  - Returns: `{ filters[{ field, type, description, values? }], backends[{ id, description, supportsFilters }] }`
- `POST /api/mobile/llm` - Route LLM requests via Anthropic
  - Body: `{ query: string, model?: string }` (defaults to `claude-sonnet-4-5`)
  - Returns: `{ success, model, response, usage: { inputTokens, outputTokens }, stopReason }`
  - Supports multi-turn conversations: pass `messages` array (role/content pairs) instead of `query`
  - Response includes full `messages` array with the new assistant reply appended — pass it back as `messages` in the next request
  - Optional `system` string for system prompt, `max_tokens` integer (default 4096)
- `GET /api/mobile/filters` - Get available filter options (tracks, eventTypes, sources)
- Implementation file: `server/mobile-routes.ts`
- Storage methods for pagination/filtering: `searchEvents()`, `searchPresenters()`, `getPresenterByName()` in `server/storage.ts`

### Cloudflare AI Search Integration
- Instance name: `sxsw-search` (AutoRAG connected to R2 bucket `sxsw-events-2026`)
- Backend proxies to `https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/autorag/rags/sxsw-search/ai-search`
- Returns AI-generated summary (`result.response`) and source documents (`result.data[]` with filename, score, content chunks)
- Frontend search page at `/search` with natural language input and event result cards
- Requires: R2_ACCOUNT_ID, CLOUDFLARE_AI_SEARCH_API_TOKEN secrets

### Frontend Features
- Event list with search, filter by track/tag/source, and pagination
- Source filter buttons (All / Official / Unofficial) to toggle between event sources
- Event detail dialog with speakers, venue, schedule info
- Unofficial events show prominent RSVP button linking to the external RSVP page
- Unofficial events display "Unofficial" badge on event cards and detail view
- Clickable venue names open venue dialog with Leaflet/OpenStreetMap map, address, and chronological event list
- Clickable speaker names open speaker dialog with bio, profile image, events list, and AI enrichment button
- Clickable company names (in event and speaker dialogs) open company dialog with company details, people list, events list, and AI enrichment
- AI enrichment shows: summary, location, key interests (as badges), LinkedIn link, company info with location and website, source citations
- Company AI enrichment shows: company summary, location, website URL, industry, size, key products/services, and source citations

## Running
`npm run dev` starts Express + Vite on port 5000
