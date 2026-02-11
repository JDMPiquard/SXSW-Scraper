# SXSW Event Scraper

## Overview
A full-stack application that scrapes all events from the official SXSW 2026 schedule (schedule.sxsw.com), stores them in PostgreSQL, and uploads individual event JSON files to Cloudflare R2 for AI search. Features interactive venue maps and AI-powered speaker enrichment via Perplexity API.

## Architecture
- **Frontend**: React + Vite + TanStack Query dashboard at port 5000
- **Backend**: Express.js API server
- **Database**: PostgreSQL (Neon-backed via Replit)
- **External**: Cloudflare R2 (S3-compatible) for event file storage, Perplexity API for speaker enrichment

## Key Technical Details

### Scraping Strategy
The SXSW schedule sites are SPAs (Single Page Applications). We discovered hidden internal APIs:
1. **Search API**: `POST /{year}/search` with CSRF token - returns all event IDs
2. **Event Details API**: `GET /api/web/{year}/events/{eventId}` - returns rich JSON for individual events
Currently targeting SXSW 2026.

**Two sources are scraped:**
- **SXSW** (`schedule.sxsw.com`) - Main SXSW schedule. Events tagged with source="SXSW".
- **SXSW EDU** (`schedule.sxswedu.com`) - EDU events. Events tagged with source="EDU" and have "EDU" in their tags array.

The scraper:
1. Fetches CSRF token from each source's HTML page
2. Posts to search API to get all event IDs at once
3. Fetches each event's full details in batches of 10 with 300ms delay
4. Upserts events into PostgreSQL with deduplication
5. Captures speaker bio, entityId, and speakerType from API contributors
6. SXSW is scraped first; EDU events with the same eventId as an existing SXSW event are skipped to prevent duplicates
7. Triggering a scrape runs both sources sequentially in a single job

### Database Schema
- `sxsw_events` - Main events table with title, description, speakers (JSONB with name/title/company/bio/entityId/speakerType), tags, tracks, venue, dates, source (SXSW or EDU), R2 upload status
- `scrape_jobs` - Tracks scraping progress (status, counts, errors)
- `speaker_enrichments` - Caches Perplexity AI enrichment data per speaker (summary, companySummary, personLocation, companyLocation, keyInterests, linkedinUrl, companyWebsite, citations)
- `users` - Default user table (unused)

### Speaker Enrichment (Perplexity API)
- Uses "sonar" model with structured prompt requesting: person summary, location, key interests, LinkedIn URL, company summary, company location, company website
- Results cached in speaker_enrichments table (lookup by name+company)
- Parser handles varying markdown formats (### headers, **bold:** labels, plain labels)
- Requires: PERPLEXITY_API_KEY secret

### R2 Upload
Each event is uploaded as `sxsw-events/{eventId}.json` to Cloudflare R2 using S3-compatible API.
Requires: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME

### API Endpoints
- `GET /api/events` - List all scraped events (paginated with search/filter)
- `GET /api/events/:id` - Get single event
- `GET /api/stats` - Get aggregate statistics
- `GET /api/scrape/status` - Get latest scrape job status
- `POST /api/scrape/start` - Start scraping
- `GET /api/r2/status` - Check R2 configuration
- `POST /api/r2/upload-all` - Upload all un-uploaded events to R2
- `GET /api/speakers/search?name=X&company=Y` - Search speaker with events and cached enrichment
- `POST /api/speakers/enrich` - Trigger Perplexity enrichment for a speaker
- `GET /api/companies/search?company=X` - Search company: returns speakers, events, and enrichment data
- `POST /api/companies/enrich` - Trigger Perplexity enrichment for a company (summary, website, location, products)

### Frontend Features
- Event list with search, filter by track/tag, and pagination
- Event detail dialog with speakers, venue, schedule info
- Clickable venue names open venue dialog with Leaflet/OpenStreetMap map, address, and chronological event list
- Clickable speaker names open speaker dialog with bio, profile image, events list, and AI enrichment button
- Clickable company names (in event and speaker dialogs) open company dialog with company details, people list, events list, and AI enrichment
- AI enrichment shows: summary, location, key interests (as badges), LinkedIn link, company info with location and website, source citations
- Company AI enrichment shows: company summary, location, website URL, industry, size, key products/services, and source citations

## Running
`npm run dev` starts Express + Vite on port 5000
