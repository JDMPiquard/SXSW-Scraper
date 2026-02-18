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
- **Vector Search**: Qdrant Cloud provides semantic search capabilities using OpenAI `text-embedding-3-small` embeddings. It supports hybrid search with rich payload filtering and BGE reranking via Cloudflare Workers AI.
- **Configuration**: `event-document-config.ts` centrally defines what data is included in Qdrant vectorization, R2 uploads, and Qdrant filterable fields.
- **Feature Flags**: Allow dynamic enabling/disabling of features like `AUTO_ENRICH_ON_SCRAPE`.
- **API**: An Express.js backend serves various endpoints for events, scraping, R2, Qdrant, speaker/company enrichment, and a dedicated `/api/mobile/` suite for external mobile app consumption, including AI-powered search.

### Feature Specifications
- **Event Scraping**: Comprehensive scraping of official and unofficial SXSW events, including deduplication and initial data parsing.
- **AI-powered Enrichment**: Automatic and on-demand enrichment of speaker and company profiles using Perplexity AI.
- **Semantic Search**: Qdrant integration for natural language queries, hybrid filtering, and optional result reranking.
- **User Profiles & Saved Events**: API endpoints to manage user profiles and allow users to save events.
- **Cloudflare AI Search**: Integration with Cloudflare AutoRAG for AI-generated summaries and source document retrieval from R2.
- **Mobile API**: Optimized endpoints for mobile consumption, supporting paginated event listings, presenter searches, and AI search with dual backend (Qdrant/R2) support.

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