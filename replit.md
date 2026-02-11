# SXSW Event Scraper

## Overview
A full-stack application that scrapes all events from the official SXSW 2025 schedule (schedule.sxsw.com), stores them in PostgreSQL, and uploads individual event JSON files to Cloudflare R2 for AI search.

## Architecture
- **Frontend**: React + Vite + TanStack Query dashboard at port 5000
- **Backend**: Express.js API server
- **Database**: PostgreSQL (Neon-backed via Replit)
- **External**: Cloudflare R2 (S3-compatible) for event file storage

## Key Technical Details

### Scraping Strategy
The SXSW schedule site is a SPA (Single Page Application). We discovered hidden internal APIs:
1. **Search API**: `POST /{year}/search` with CSRF token - returns all event IDs
2. **Event Details API**: `GET /api/web/{year}/events/{eventId}` - returns rich JSON for individual events
Currently targeting SXSW 2026.

The scraper:
1. Fetches CSRF token from the HTML page
2. Posts to search API to get all event IDs at once
3. Fetches each event's full details in batches of 10 with 300ms delay
4. Upserts events into PostgreSQL with deduplication

### Database Schema
- `sxsw_events` - Main events table with title, description, speakers (JSONB), tags, tracks, venue, dates, R2 upload status
- `scrape_jobs` - Tracks scraping progress (status, counts, errors)
- `users` - Default user table (unused)

### R2 Upload
Each event is uploaded as `sxsw-events/{eventId}.json` to Cloudflare R2 using S3-compatible API.
Requires: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME

### API Endpoints
- `GET /api/events` - List all scraped events
- `GET /api/events/:id` - Get single event
- `GET /api/stats` - Get aggregate statistics
- `GET /api/scrape/status` - Get latest scrape job status
- `POST /api/scrape/start` - Start scraping
- `GET /api/r2/status` - Check R2 configuration
- `POST /api/r2/upload-all` - Upload all un-uploaded events to R2

## Running
`npm run dev` starts Express + Vite on port 5000
