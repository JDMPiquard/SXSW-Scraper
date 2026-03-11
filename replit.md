# SXSW Event Scraper

## Overview
This full-stack application scrapes all events from the official SXSW 2026 schedule and unofficial sources. It stores event data in PostgreSQL, uploads individual event JSON files to Cloudflare R2 for AI search, and integrates with a Qdrant vector database for advanced semantic search and filtering. The project aims to provide comprehensive event discovery, AI-powered speaker and company enrichment, and interactive venue maps, offering a robust platform for SXSW attendees to navigate and plan their experience.

## User Preferences
I want iterative development. Ask before making major changes. I prefer detailed explanations.

## System Architecture

### UI/UX Decisions
The frontend, built with React, Vite, and TanStack Query, provides an interactive dashboard. Key UI elements include:
- Event list with search, filter (track, tag, source), and pagination.
- Source filter buttons (All / Official / Unofficial) for event categorization.
- Detail dialogs for events, speakers, and companies, displaying comprehensive information, including AI enrichments.
- Clickable venue names open a dialog with Leaflet/OpenStreetMap maps and chronological event lists.
- AI enrichment results are displayed with summaries, locations, key interests (as badges), and external links (LinkedIn, company website).

### Technical Implementations
- **Scraping**: Targets official SXSW/EDU sites and unofficial sources (rsvpatx.com). It leverages internal APIs for official sites and a combination of DOM scraping, JSON-LD, Open Graph, and LLM enrichment (Anthropic Claude Sonnet 4.5) for unofficial events.
- **Data Storage**: PostgreSQL stores event metadata, scrape job statuses, speaker enrichments, and user profiles.
- **File Storage**: Cloudflare R2 (S3-compatible) stores individual event JSON files for AI search.
- **Speaker/Company Enrichment**: Utilizes Perplexity API ("sonar" model) to generate summaries, locations, and key interests for speakers and companies, cached in the database.
- **LLM Integration**: Anthropic Claude Sonnet 4.5 is used for robust extraction and tag generation for unofficial events. Prompts are externalized for flexibility.
- **Vector Search**: Qdrant Cloud provides semantic search capabilities using OpenAI `text-embedding-3-small` embeddings. It supports hybrid search with rich payload filtering and BGE reranking via Cloudflare Workers AI. The same Qdrant collection stores events, people (speakers), and companies as separate document types, distinguished by a `doc_type` field (`event`, `person`, `company`).
- **Configuration**: `event-document-config.ts` centrally defines what data is included in Qdrant vectorization (including `personVectorizationConfig` and `companyVectorizationConfig`), R2 uploads, and Qdrant filterable fields.
- **Feature Flags**: Allow dynamic enabling/disabling of features like `AUTO_ENRICH_ON_SCRAPE`.
- **API**: An Express.js backend serves various endpoints for events, scraping, R2, Qdrant, speaker/company enrichment, and a dedicated `/api/mobile/` suite for external mobile app consumption, including AI-powered search.

### Feature Specifications
- **Event Scraping**: Comprehensive scraping of official and unofficial SXSW events, including deduplication and initial data parsing. Both official and unofficial scrapers support cancellation via stop buttons on the dashboard. Stale scrape jobs (left in "running" state after a server restart) are automatically cleaned up when the status endpoint is polled.
- **AI-powered Enrichment**: Automatic and on-demand enrichment of speaker and company profiles using Perplexity AI.
- **Semantic Search**: Qdrant integration for natural language queries, hybrid filtering, and optional result reranking.
- **User Profiles & Saved Items**: API endpoints to manage user profiles and allow users to save events, speakers, and companies. Profile quiz for personalization preferences. Device-based profile endpoint (`PUT/GET /api/user/profile/:deviceId`) for mobile app onboarding quiz flow — upserts profile by device ID with deep-merged preferences/quiz responses.
- **Cloudflare AI Search**: Integration with Cloudflare AutoRAG for AI-generated summaries and source document retrieval from R2.
- **Mobile API**: Optimized endpoints for mobile consumption, supporting paginated event listings, presenter searches, and AI search with dual backend (Qdrant/R2) support.
- **Icebreaker Generator**: AI-powered conversation starter tool using Claude Sonnet 4.5. Takes a user profile ID (optional) and speaker name, retrieves enrichment data from DB, optionally searches Perplexity for recent news, and generates 3 distinct icebreakers (casual, panel question, value-first). Prompt template in `server/prompts/icebreaker.txt`. API: `POST /api/icebreaker`. UI at `/icebreaker`.

## External Dependencies
- **PostgreSQL**: Primary database for all structured data.
- **Cloudflare R2**: S3-compatible object storage for event JSON files.
- **Perplexity API**: Used for AI-powered speaker and company enrichment.
- **Qdrant Cloud**: Vector database for semantic search and filtering.
- **OpenAI API**: Provides embedding models (`text-embedding-3-small`) for Qdrant.
- **Anthropic Claude Sonnet 4.5**: LLM for advanced unofficial event data extraction and tag generation.
- **Cloudflare Workers AI**: Utilized for BGE reranking in Qdrant search.
- **Cloudflare AutoRAG**: Used for Cloudflare AI Search integration.
- **Leaflet/OpenStreetMap**: For interactive venue maps.
- **Stytch**: Authentication platform for passwordless login (Email Magic Links). Supports both web (cookie-based) and API (Bearer token) authentication.

## Authentication (Stytch)

### Architecture
- **Backend**: `server/stytch.ts` - Stytch client initialization, session validation middleware (`requireAuth`, `optionalAuth`), and auto-creation of user profiles on first login.
- **Frontend**: `client/src/lib/auth.tsx` - React auth context with login/logout/session state management.
- **Login flow**: User enters email -> receives magic link -> clicks link -> redirected to `/authenticate` -> token validated -> session cookie set -> profile auto-created/linked.
- **Mobile/API flow**: Mobile app authenticates via Stytch SDK, sends session token as `Authorization: Bearer <token>` header. Backend validates and links to user profile.

### Auth Middleware
- `requireAuth` - Validates session token (from cookie or Authorization header), auto-creates user profile by email if needed, attaches `req.auth` with profile/session data. Returns 401 if invalid.
- `optionalAuth` - Same but silently continues if no token present.
- Protected routes: profile updates, profile deletion, saved events CRUD. Public routes: event listing, search, speakers, companies, stats.

### Secrets Required
- `STYTCH_PROJECT_ID` - Stytch project ID from dashboard
- `STYTCH_SECRET` - Stytch secret key from dashboard
- `VITE_STYTCH_PUBLIC_TOKEN` - Stytch public token (for frontend SDK if needed)

### Auth API Endpoints
- `GET /api/auth/status` - Check if Stytch is configured
- `POST /api/auth/login-magic-link` - Send magic link email (body: `{ email }`)
- `POST /api/auth/authenticate` - Validate magic link token and create session (body: `{ token, type? }`)
- `GET /api/auth/me` - Get authenticated user profile (requires auth)
- `POST /api/auth/logout` - Revoke session and clear cookie

### Mobile User Endpoints
- `GET /api/mobile/me` - Get authenticated user profile
- `PATCH /api/mobile/me` - Update authenticated user profile
- `GET /api/mobile/me/quiz` - Get quiz completion state and responses
- `PUT /api/mobile/me/quiz` - Submit/update profile quiz responses
- `GET /api/mobile/me/saved-events` - List saved events
- `POST /api/mobile/me/saved-events` - Save an event (body: `{ eventId }`)
- `DELETE /api/mobile/me/saved-events/:eventId` - Unsave an event
- `GET /api/mobile/me/saved-events/:eventId/check` - Check if event is saved
- `GET /api/mobile/me/saved-speakers` - List saved speakers (enriched)
- `POST /api/mobile/me/saved-speakers` - Save a speaker (body: `{ speakerName, speakerCompany? }`)
- `DELETE /api/mobile/me/saved-speakers/:speakerName` - Unsave a speaker
- `GET /api/mobile/me/saved-speakers/:speakerName/check` - Check if speaker is saved
- `GET /api/mobile/me/saved-companies` - List saved companies (enriched)
- `POST /api/mobile/me/saved-companies` - Save a company (body: `{ companyName }`)
- `DELETE /api/mobile/me/saved-companies/:companyName` - Unsave a company
- `GET /api/mobile/me/saved-companies/:companyName/check` - Check if company is saved

See `MOBILE_API_INTEGRATION_GUIDE.md` for full integration documentation with request/response examples.

### Mobile Data Endpoints
- `GET /api/mobile/events` - Search/filter events with pagination
- `GET /api/mobile/events/:id` - Get specific event by ID (with enriched speakers)
- `GET /api/mobile/presenters` - Search/filter presenters with pagination
- `GET /api/mobile/presenters/:name` - Get specific presenter with enriched events
- `GET /api/mobile/companies` - Search/filter companies with pagination
- `GET /api/mobile/companies/:name` - Get specific company with speakers, enriched events
- `GET /api/mobile/search?q=` - Unified search across events, presenters, and companies
- `GET /api/mobile/filters` - Get available filter options (tracks, event types, sources)
- `GET /api/mobile/ai-search/filters` - Get AI search filter options and backends
- `POST /api/mobile/ai-search` - AI-powered semantic search
- `POST /api/mobile/llm` - Direct LLM proxy
- `POST /api/mobile/icebreaker` - Generate AI icebreakers (optionalAuth, returns sourceLinks from Perplexity)

## Agentic Itinerary Builder

### Architecture
Located in `server/agent/` with clean separation of concerns:
- **`config.ts`** — Model settings, schedule parameters, search thresholds, PostHog config
- **`types.ts`** — TypeScript types for itinerary events, schedule gaps, streaming messages, requests
- **`prompts.ts`** — System prompt and user context builder for the agent
- **`tools.ts`** — Claude tool definitions (semantic_search, add_events_to_itinerary, find_schedule_gaps, get_event_details)
- **`itinerary-agent.ts`** — Main orchestration loop with Qdrant integration, Claude tool-calling, PostHog tracing, and NDJSON streaming

### How It Works
1. Receives user profile (from DB or inline) with interests, goals, preferred tracks/event types
2. Builds context prompt from profile and schedule parameters
3. Runs Claude in a tool-calling loop (max 12 iterations):
   - Claude calls `semantic_search` → executes Qdrant vector search with optional Cloudflare reranking
   - Claude evaluates results and calls `add_events_to_itinerary` with personalized reasoning + goals
   - Claude calls `find_schedule_gaps` to identify empty time slots
   - Claude searches for gap-filling events and repeats
4. Each step streams NDJSON messages for real-time frontend updates
5. All Claude generations are captured in PostHog with `$ai_generation` events

### API Endpoint
- `POST /api/mobile/itinerary/generate` — Streams NDJSON response
  - Accepts authenticated user (via auth middleware) or inline profile
  - Body: `{ profile?, additionalInstructions?, dates?, maxEventsPerDay?, preferredStartTime?, preferredEndTime?, excludeEventIds? }`
  - Response: Newline-delimited JSON with types: `status`, `event_added`, `gap_identified`, `search_started`, `search_results`, `error`, `complete`

### Frontend Pages
- `/login` - Email magic link login form
- `/authenticate` - Callback page that handles magic link token validation

## Contact Enrichment

### Architecture
- **`server/contact-enrichment.ts`** — Core enrichment logic: email parsing, Perplexity person/company/news search, PostHog tracking
- **`server/prompts/contact-person-enrichment.txt`** — Configurable prompt template for person research via Perplexity
- **`server/prompts/contact-company-enrichment.txt`** — Configurable prompt template for company research via Perplexity
- **`server/prompts/contact-news-enrichment.txt`** — Configurable prompt template for recent news search about person and company
- **`shared/schema.ts`** — `contacts` table with input fields, enrichment JSONB data (including news items), status tracking
- **`client/src/pages/contacts.tsx`** — Frontend testing UI at `/contacts`

### How It Works
1. User provides an email address (required) plus optional: firstName, lastName, companyName, companyUrl, phone
2. Email is parsed into local part and domain (e.g., `jane.smith` + `company.com`)
3. A Perplexity person search uses all available signals (email, name, company, domain) to identify the person
4. If company data is insufficient, a second Perplexity company search runs using the email domain
5. A third Perplexity news search finds recent news about the identified person and company (past 12 months)
6. Enrichment data (person summary, role, location, interests, LinkedIn, Twitter, company info, person news, company news) is stored as JSONB
7. All Perplexity calls are tracked through PostHog `$ai_generation` events for Prompt Hub analysis

### API Endpoints
- `POST /api/mobile/contacts` — Public mobile endpoint (optionalAuth). Body: `{ email, firstName?, lastName?, companyName?, companyUrl?, phone? }`. Returns contact with enrichment processing in background.
- `GET /api/mobile/contacts/:id` — Get contact with enrichment data (optionalAuth)
- `POST /api/contacts` — Web UI endpoint (same behavior)
- `GET /api/contacts` — List all contacts
- `GET /api/contacts/:id` — Get specific contact

### Prompt Configuration
All prompts are externalized in `server/prompts/` for easy modification:
- `contact-person-enrichment.txt` — Template variables: `{{EMAIL}}`, `{{EMAIL_LOCAL}}`, `{{EMAIL_DOMAIN}}`, `{{FIRST_NAME_LINE}}`, `{{LAST_NAME_LINE}}`, `{{COMPANY_NAME_LINE}}`, `{{COMPANY_URL_LINE}}`
- `contact-company-enrichment.txt` — Template variables: `{{EMAIL_DOMAIN}}`, `{{COMPANY_NAME_LINE}}`, `{{COMPANY_URL_LINE}}`
- `contact-news-enrichment.txt` — Template variables: `{{PERSON_CONTEXT}}`, `{{COMPANY_CONTEXT}}`