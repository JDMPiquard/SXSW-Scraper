import swaggerUi from "swagger-ui-express";
import type { Express } from "express";

const swaggerDocument = {
  openapi: "3.0.3",
  info: {
    title: "SXSW 2026 Mobile API",
    version: "1.0.0",
    description:
      "REST API for the SXSW 2026 Event Scraper. Provides paginated, filterable access to events, presenters, and AI-powered search across official SXSW, SXSW EDU, and unofficial satellite events.",
    contact: {
      name: "SXSW Event Scraper",
    },
  },
  servers: [
    {
      url: "/api/mobile",
      description: "Mobile API base path",
    },
  ],
  tags: [
    { name: "Events", description: "Browse and search SXSW events" },
    { name: "Presenters", description: "Browse and search speakers/presenters" },
    { name: "AI Search", description: "AI-powered natural language search" },
    { name: "Filters", description: "Available filter options for building UIs" },
  ],
  paths: {
    "/events": {
      get: {
        tags: ["Events"],
        summary: "Search and filter events",
        description:
          "Returns a paginated list of SXSW events. Supports full-text search across title, description, and presentedBy fields, plus filtering by track, tag, source, event type, venue, and date range.",
        parameters: [
          {
            name: "search",
            in: "query",
            schema: { type: "string" },
            description: "Full-text search across event title, description, and presentedBy",
            example: "AI",
          },
          {
            name: "track",
            in: "query",
            schema: { type: "string" },
            description: "Filter by track name (exact match)",
            example: "Brand & Marketing",
          },
          {
            name: "tag",
            in: "query",
            schema: { type: "string" },
            description: "Filter by tag (matches any tag in the event's tags array)",
            example: "AI/ML",
          },
          {
            name: "source",
            in: "query",
            schema: { type: "string", enum: ["SXSW", "EDU", "UNOFFICIAL"] },
            description: "Filter by event source",
          },
          {
            name: "eventType",
            in: "query",
            schema: { type: "string" },
            description: "Filter by event type (e.g. Session, Meetup, Party)",
            example: "Session",
          },
          {
            name: "venue",
            in: "query",
            schema: { type: "string" },
            description: "Filter by venue name (exact match)",
          },
          {
            name: "date",
            in: "query",
            schema: { type: "string" },
            description: "Filter by exact event date string",
            example: "March 7, 2026",
          },
          {
            name: "startDate",
            in: "query",
            schema: { type: "string", format: "date" },
            description: "Filter events on or after this date (ISO format recommended: YYYY-MM-DD)",
            example: "2026-03-07",
          },
          {
            name: "endDate",
            in: "query",
            schema: { type: "string", format: "date" },
            description: "Filter events on or before this date (ISO format recommended: YYYY-MM-DD)",
            example: "2026-03-15",
          },
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
            description: "Page number (1-indexed)",
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
            description: "Number of results per page (max 100)",
          },
        ],
        responses: {
          "200": {
            description: "Paginated list of events",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/EventsPage" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/events/{id}": {
      get: {
        tags: ["Events"],
        summary: "Get a single event by ID",
        description:
          "Retrieves full details for a single event. Accepts either the internal UUID or the original eventId string.",
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
            description: "Internal UUID or original eventId",
          },
        ],
        responses: {
          "200": {
            description: "Event details",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Event" },
              },
            },
          },
          "404": {
            description: "Event not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/presenters": {
      get: {
        tags: ["Presenters"],
        summary: "Search and filter presenters",
        description:
          "Returns a paginated list of speakers/presenters extracted from event data. Supports search by name and filtering by company.",
        parameters: [
          {
            name: "search",
            in: "query",
            schema: { type: "string" },
            description: "Search presenter names (case-insensitive partial match)",
            example: "John",
          },
          {
            name: "company",
            in: "query",
            schema: { type: "string" },
            description: "Filter by company name (case-insensitive partial match)",
            example: "Google",
          },
          {
            name: "page",
            in: "query",
            schema: { type: "integer", minimum: 1, default: 1 },
            description: "Page number (1-indexed)",
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
            description: "Number of results per page (max 100)",
          },
        ],
        responses: {
          "200": {
            description: "Paginated list of presenters",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PresentersPage" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/presenters/{name}": {
      get: {
        tags: ["Presenters"],
        summary: "Get presenter details by name",
        description:
          "Returns full details for a single presenter including their bio, all events they appear in, and any cached AI enrichment data. The name should be URL-encoded.",
        parameters: [
          {
            name: "name",
            in: "path",
            required: true,
            schema: { type: "string" },
            description: "Presenter name (URL-encoded)",
            example: "Jane%20Doe",
          },
        ],
        responses: {
          "200": {
            description: "Presenter details with events and enrichment",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PresenterDetail" },
              },
            },
          },
          "404": {
            description: "Presenter not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/ai-search": {
      post: {
        tags: ["AI Search"],
        summary: "AI-powered natural language search",
        description:
          "Performs a natural language search across SXSW events using either Qdrant semantic vector search (default) or Cloudflare AutoRAG (R2). Qdrant backend supports payload filters for tracks, event type, tags, date, venue, source, speaker names, and company names. Qdrant results are optionally reranked using Cloudflare BGE reranker for improved relevance. R2 backend returns events, people, and companies from Cloudflare AutoRAG with optional date/time filtering.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/AISearchRequest" },
              examples: {
                qdrantSearch: {
                  summary: "Qdrant search with filters",
                  value: {
                    query: "AI and machine learning sessions",
                    maxResults: 10,
                    backend: "qdrant",
                    rerank: true,
                    filters: {
                      tracks: ["Tech & AI"],
                      source: "SXSW",
                    },
                  },
                },
                r2Search: {
                  summary: "R2/AutoRAG search",
                  value: {
                    query: "music showcases downtown",
                    maxResults: 15,
                    backend: "r2",
                  },
                },
                defaultSearch: {
                  summary: "Default search (uses Qdrant)",
                  value: {
                    query: "startup pitch competitions",
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "AI search results with enriched data",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AISearchResponse" },
              },
            },
          },
          "400": {
            description: "Missing or invalid query / backend not configured",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/ai-search/filters": {
      get: {
        tags: ["AI Search"],
        summary: "Get available AI search filter fields and values",
        description:
          "Returns the list of filterable fields supported by the Qdrant backend, along with their available values where applicable. Use this to build filter UIs or understand what can be passed in the `filters` object of POST /ai-search. Also lists available search backends.",
        responses: {
          "200": {
            description: "Available filter fields and backends",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AISearchFilterOptions" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/llm": {
      post: {
        tags: ["LLM"],
        summary: "Route LLM requests via Anthropic",
        description:
          "Sends a natural language query to an Anthropic LLM model and returns the response. Defaults to Claude Sonnet 4.5.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LLMRequest" },
              examples: {
                singleTurn: {
                  summary: "Simple single-turn query",
                  value: { query: "What are the top AI trends at SXSW 2026?" },
                },
                multiTurn: {
                  summary: "Multi-turn conversation",
                  value: {
                    messages: [
                      { role: "user", content: "What is SXSW?" },
                      { role: "assistant", content: "SXSW (South by Southwest) is an annual conference and festival held in Austin, Texas." },
                      { role: "user", content: "When does it take place in 2026?" },
                    ],
                  },
                },
                withSystem: {
                  summary: "With system prompt",
                  value: {
                    system: "You are a helpful SXSW concierge. Keep answers brief and relevant to SXSW 2026.",
                    messages: [
                      { role: "user", content: "Recommend some AI panels for me" },
                    ],
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "LLM response",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LLMResponse" },
              },
            },
          },
          "400": {
            description: "Missing query",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
          "500": {
            description: "LLM error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/filters": {
      get: {
        tags: ["Filters"],
        summary: "Get available filter options",
        description:
          "Returns the full list of tracks, event types, and sources currently available in the database. Useful for populating filter dropdowns/pickers in a mobile UI.",
        responses: {
          "200": {
            description: "Available filter options",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FilterOptions" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Event: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid", description: "Internal UUID" },
          eventId: { type: "string", description: "Original event ID from source" },
          title: { type: "string" },
          description: { type: "string", nullable: true },
          date: { type: "string", nullable: true, description: "Event date (e.g. 'March 7, 2026')" },
          startTime: { type: "string", nullable: true, description: "Start time (e.g. '9:30 AM')" },
          endTime: { type: "string", nullable: true, description: "End time (e.g. '10:30 AM')" },
          venue: { type: "string", nullable: true },
          venueBuilding: { type: "string", nullable: true },
          venueAddress: { type: "string", nullable: true },
          venueLat: { type: "string", nullable: true },
          venueLon: { type: "string", nullable: true },
          venueUrl: { type: "string", nullable: true },
          eventType: { type: "string", nullable: true, description: "e.g. Session, Meetup, Party" },
          eventUrl: { type: "string", description: "URL to event page or RSVP link" },
          tags: {
            type: "array",
            items: { type: "string" },
            nullable: true,
            description: "Categorization tags",
          },
          tracks: {
            type: "array",
            items: { type: "string" },
            nullable: true,
            description: "Conference tracks",
          },
          speakers: {
            type: "array",
            items: { $ref: "#/components/schemas/Speaker" },
            nullable: true,
            description: "Speakers/presenters for this event",
          },
          imageUrl: { type: "string", nullable: true },
          presentedBy: { type: "string", nullable: true },
          source: {
            type: "string",
            enum: ["SXSW", "EDU", "UNOFFICIAL"],
            description: "Event source",
          },
          scrapedAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      Speaker: {
        type: "object",
        description: "Speaker/presenter with optional AI enrichment data. When returned in event objects, each speaker includes cached enrichment if available.",
        properties: {
          name: { type: "string" },
          title: { type: "string", nullable: true, description: "Job title" },
          company: { type: "string", nullable: true },
          imageUrl: { type: "string", nullable: true },
          profileUrl: { type: "string", nullable: true },
          entityId: { type: "integer", nullable: true },
          bio: { type: "string", nullable: true },
          speakerType: { type: "string", nullable: true },
          enrichment: {
            oneOf: [{ $ref: "#/components/schemas/SpeakerEnrichment" }, { type: "null" }],
            description: "Cached AI enrichment data for this speaker (null if not yet enriched)",
          },
        },
      },
      EventsPage: {
        type: "object",
        properties: {
          events: {
            type: "array",
            items: { $ref: "#/components/schemas/Event" },
          },
          total: { type: "integer", description: "Total matching events" },
          page: { type: "integer", description: "Current page number" },
          limit: { type: "integer", description: "Results per page" },
          totalPages: { type: "integer", description: "Total number of pages" },
        },
      },
      PresenterSummary: {
        type: "object",
        description: "Presenter summary returned in list views",
        properties: {
          name: { type: "string" },
          title: { type: "string", nullable: true },
          company: { type: "string", nullable: true },
          imageUrl: { type: "string", nullable: true },
          eventCount: { type: "integer", description: "Number of events this presenter appears in" },
        },
      },
      PresentersPage: {
        type: "object",
        properties: {
          presenters: {
            type: "array",
            items: { $ref: "#/components/schemas/PresenterSummary" },
          },
          total: { type: "integer" },
          page: { type: "integer" },
          limit: { type: "integer" },
          totalPages: { type: "integer" },
        },
      },
      SpeakerEnrichment: {
        type: "object",
        description: "AI-generated enrichment data for a speaker",
        properties: {
          id: { type: "string" },
          speakerName: { type: "string" },
          speakerCompany: { type: "string", nullable: true },
          summary: { type: "string", nullable: true, description: "AI-generated person summary" },
          companySummary: { type: "string", nullable: true },
          personLocation: { type: "string", nullable: true },
          companyLocation: { type: "string", nullable: true },
          keyInterests: { type: "string", nullable: true, description: "Comma-separated interests" },
          linkedinUrl: { type: "string", nullable: true },
          companyWebsite: { type: "string", nullable: true },
          citations: {
            type: "array",
            items: { type: "string" },
            nullable: true,
            description: "Source URLs used for enrichment",
          },
          enrichedAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      PresenterDetail: {
        type: "object",
        properties: {
          speaker: {
            $ref: "#/components/schemas/Speaker",
            description: "Speaker profile info",
          },
          events: {
            type: "array",
            items: { $ref: "#/components/schemas/Event" },
            description: "All events this presenter appears in",
          },
          enrichment: {
            oneOf: [{ $ref: "#/components/schemas/SpeakerEnrichment" }, { type: "null" }],
            description: "Cached AI enrichment data (null if not yet enriched)",
          },
        },
      },
      AISearchRequest: {
        type: "object",
        required: ["query"],
        properties: {
          query: { type: "string", description: "Natural language search query" },
          maxResults: {
            type: "integer",
            default: 20,
            description: "Maximum number of results to return",
          },
          backend: {
            type: "string",
            enum: ["qdrant", "r2"],
            default: "qdrant",
            description: "Search backend to use. 'qdrant' (default) uses semantic vector search with optional filters and reranking. 'r2' uses Cloudflare AutoRAG document search.",
          },
          rerank: {
            type: "boolean",
            default: true,
            description: "Whether to rerank results using Cloudflare BGE reranker (Qdrant backend only). Enabled by default when available.",
          },
          filters: {
            type: "object",
            description: "Filter object for Qdrant backend. Each field accepts a string or array of strings. Use GET /ai-search/filters to see available fields and values.",
            properties: {
              tracks: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by conference track(s)",
              },
              event_type: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by event type(s)",
              },
              tags: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by tag(s)",
              },
              date: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by event date(s) as stored (e.g. 'Mar 12, 2026')",
              },
              venue: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by venue room name(s)",
              },
              venue_building: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by venue building name(s)",
              },
              source: {
                type: "string",
                enum: ["SXSW", "EDU", "UNOFFICIAL"],
                description: "Filter by event source",
              },
              speaker_names: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by speaker name(s)",
              },
              company_names: {
                oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
                description: "Filter by company name(s)",
              },
            },
          },
          startDate: {
            type: "string",
            format: "date",
            description: "Filter events on or after this date (YYYY-MM-DD). Works with both Qdrant and R2 backends.",
          },
          endDate: {
            type: "string",
            format: "date",
            description: "Filter events on or before this date (YYYY-MM-DD). Works with both Qdrant and R2 backends.",
          },
          startTime: {
            type: "string",
            description: "Filter events starting at or after this time (e.g. '9:00 AM'). Works with both Qdrant and R2 backends.",
          },
          endTime: {
            type: "string",
            description: "Filter events starting at or before this time (e.g. '5:00 PM'). Works with both Qdrant and R2 backends.",
          },
        },
      },
      AISearchResult: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["event", "person", "company"],
            description: "Result type. Qdrant backend returns only 'event' type. R2 backend may return 'event', 'person', or 'company'.",
          },
          score: { type: "number", description: "Relevance score (higher is better). When reranked, this is the reranker score." },
          originalScore: { type: "number", nullable: true, description: "Original vector similarity score before reranking (only present when reranked)" },
          data: {
            type: "object",
            description:
              "Result data. Structure varies by type: Event object for 'event', { speaker, events, enrichment } for 'person', { company, speakers, events, enrichment } for 'company'",
          },
        },
      },
      AISearchResponse: {
        type: "object",
        properties: {
          success: { type: "boolean" },
          backend: { type: "string", enum: ["qdrant", "r2"], description: "Which backend was used" },
          reranked: { type: "boolean", description: "Whether results were reranked (Qdrant backend only)" },
          rerankAvailable: { type: "boolean", description: "Whether reranking is available (Qdrant backend only)" },
          response: { type: "string", description: "AI-generated summary (R2 backend only)" },
          results: {
            type: "array",
            items: { $ref: "#/components/schemas/AISearchResult" },
          },
        },
      },
      AISearchFilterField: {
        type: "object",
        properties: {
          field: { type: "string", description: "Field name to use in the filters object" },
          type: { type: "string", enum: ["keyword", "text"], description: "Filter type: 'keyword' for exact match, 'text' for full-text" },
          description: { type: "string", description: "Human-readable description" },
          values: {
            type: "array",
            items: { type: "string" },
            description: "Available values for this field (omitted if too many or dynamic)",
          },
        },
      },
      AISearchBackend: {
        type: "object",
        properties: {
          id: { type: "string", description: "Backend identifier" },
          description: { type: "string" },
          supportsFilters: { type: "boolean", description: "Whether this backend supports the filters object" },
        },
      },
      AISearchFilterOptions: {
        type: "object",
        properties: {
          filters: {
            type: "array",
            items: { $ref: "#/components/schemas/AISearchFilterField" },
            description: "Available filter fields for the Qdrant backend",
          },
          backends: {
            type: "array",
            items: { $ref: "#/components/schemas/AISearchBackend" },
            description: "Available search backends",
          },
        },
      },
      LLMMessage: {
        type: "object",
        required: ["role", "content"],
        properties: {
          role: { type: "string", enum: ["user", "assistant"], description: "Message role" },
          content: { type: "string", description: "Message text content" },
        },
      },
      LLMRequest: {
        type: "object",
        properties: {
          query: { type: "string", description: "Simple single-turn prompt (use this OR messages, not both)" },
          messages: {
            type: "array",
            items: { $ref: "#/components/schemas/LLMMessage" },
            description: "Multi-turn conversation history following Anthropic/OpenAI conventions. Each message has a role ('user' or 'assistant') and content. Send the full conversation history each request to maintain context.",
          },
          model: {
            type: "string",
            default: "claude-sonnet-4-5",
            description: "Anthropic model identifier. Defaults to claude-sonnet-4-5.",
          },
          system: {
            type: "string",
            description: "Optional system prompt to set the assistant's behavior/persona.",
          },
          max_tokens: {
            type: "integer",
            default: 4096,
            description: "Maximum tokens in the response. Defaults to 4096.",
          },
        },
      },
      LLMResponse: {
        type: "object",
        properties: {
          success: { type: "boolean" },
          model: { type: "string", description: "The model that was used" },
          response: { type: "string", description: "The assistant's latest text response" },
          messages: {
            type: "array",
            items: { $ref: "#/components/schemas/LLMMessage" },
            description: "The full conversation history including the new assistant response. Pass this back as 'messages' in the next request to continue the conversation.",
          },
          usage: {
            type: "object",
            properties: {
              inputTokens: { type: "integer", description: "Tokens consumed by the prompt" },
              outputTokens: { type: "integer", description: "Tokens generated in the response" },
            },
          },
          stopReason: { type: "string", description: "Why the model stopped generating (e.g. 'end_turn', 'max_tokens')" },
        },
      },
      TrackCount: {
        type: "object",
        properties: {
          track: { type: "string" },
          eventCount: { type: "integer" },
        },
      },
      EventTypeCount: {
        type: "object",
        properties: {
          eventType: { type: "string" },
          eventCount: { type: "integer" },
        },
      },
      FilterOptions: {
        type: "object",
        properties: {
          tracks: {
            type: "array",
            items: { $ref: "#/components/schemas/TrackCount" },
            description: "Available tracks with event counts",
          },
          eventTypes: {
            type: "array",
            items: { $ref: "#/components/schemas/EventTypeCount" },
            description: "Available event types with event counts",
          },
          sources: {
            type: "array",
            items: { type: "string", enum: ["SXSW", "EDU", "UNOFFICIAL"] },
            description: "Available event sources",
          },
        },
      },
      Error: {
        type: "object",
        properties: {
          message: { type: "string", description: "Error description" },
        },
      },
    },
  },
};

export function setupSwagger(app: Express): void {
  app.get("/api/docs/schema.json", (_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", 'attachment; filename="sxsw-mobile-api-schema.json"');
    res.json(swaggerDocument);
  });

  app.get("/api/docs/schema.yaml", (_req, res) => {
    const toYaml = (obj: any, indent = 0): string => {
      const pad = "  ".repeat(indent);
      if (obj === null || obj === undefined) return "null";
      if (typeof obj === "boolean" || typeof obj === "number") return String(obj);
      if (typeof obj === "string") {
        if (obj.includes("\n") || obj.includes('"') || obj.includes(":") || obj.includes("#") || obj.includes("{") || obj.includes("[") || obj === "" || obj === "true" || obj === "false") {
          return JSON.stringify(obj);
        }
        return obj;
      }
      if (Array.isArray(obj)) {
        if (obj.length === 0) return "[]";
        return obj.map(item => {
          const val = toYaml(item, indent + 1);
          if (typeof item === "object" && item !== null) {
            const lines = val.split("\n");
            return `${pad}- ${lines[0].trim()}\n${lines.slice(1).map(l => `${pad}  ${l.trim() === "" ? "" : l.trim()}`).filter(l => l.trim() !== "").map(l => `${pad}  ${l.trim()}`).join("\n")}`;
          }
          return `${pad}- ${val}`;
        }).join("\n");
      }
      const entries = Object.entries(obj);
      if (entries.length === 0) return "{}";
      return entries.map(([key, value]) => {
        const val = toYaml(value, indent + 1);
        if (typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length > 0) {
          return `${pad}${key}:\n${val}`;
        }
        if (Array.isArray(value) && value.length > 0 && typeof value[0] === "object") {
          return `${pad}${key}:\n${val}`;
        }
        if (Array.isArray(value) && value.length > 0) {
          return `${pad}${key}:\n${val}`;
        }
        return `${pad}${key}: ${val}`;
      }).join("\n");
    };
    res.setHeader("Content-Type", "text/yaml");
    res.setHeader("Content-Disposition", 'attachment; filename="sxsw-mobile-api-schema.yaml"');
    res.send(toYaml(swaggerDocument));
  });

  app.get("/api/docs/download-bar.js", (_req, res) => {
    res.setHeader("Content-Type", "application/javascript");
    res.send(`
      (function() {
        var checkExist = setInterval(function() {
          var wrapper = document.querySelector('.swagger-ui');
          if (wrapper && !document.querySelector('.download-schema-bar')) {
            var bar = document.createElement('div');
            bar.className = 'download-schema-bar';
            bar.innerHTML = '<span>Download Schema:</span><a href="/api/docs/schema.json" download="sxsw-mobile-api-schema.json">JSON</a><a href="/api/docs/schema.yaml" download="sxsw-mobile-api-schema.yaml">YAML</a>';
            wrapper.parentNode.insertBefore(bar, wrapper);
            clearInterval(checkExist);
          }
        }, 200);
      })();
    `);
  });

  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(swaggerDocument, {
      customSiteTitle: "SXSW 2026 Mobile API Docs",
      customCss: `.swagger-ui .topbar { display: none }
.download-schema-bar { background: #1b1b1b; padding: 10px 20px; display: flex; align-items: center; gap: 12px; justify-content: flex-end; border-bottom: 1px solid #333; }
.download-schema-bar a { color: #fff; background: #4990e2; padding: 6px 14px; border-radius: 4px; text-decoration: none; font-size: 13px; font-weight: 600; }
.download-schema-bar a:hover { background: #3a7bd5; }
.download-schema-bar span { color: #aaa; font-size: 13px; }`,
      customJs: "/api/docs/download-bar.js",
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: "list",
        filter: true,
        tryItOutEnabled: true,
      },
    }),
  );
}
