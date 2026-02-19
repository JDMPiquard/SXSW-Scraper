import type Anthropic from "@anthropic-ai/sdk";

export const agentTools: Anthropic.Tool[] = [
  {
    name: "semantic_search",
    description:
      "Search the SXSW 2026 event database using semantic/vector search powered by Qdrant. Returns events ranked by relevance to the query. Use this to find events matching specific topics, interests, speakers, or themes. You can filter by date, time, tracks, event types, and tags.",
    input_schema: {
      type: "object" as const,
      properties: {
        query: {
          type: "string",
          description:
            "Natural language search query describing what kind of events to find. Be specific and descriptive for better results. Examples: 'AI and machine learning panels about enterprise applications', 'live music performances featuring indie artists', 'startup pitch competitions and investor networking'",
        },
        limit: {
          type: "number",
          description: "Maximum number of results to return (default: 20, max: 50)",
        },
        dates: {
          type: "array",
          items: { type: "string" },
          description:
            "Filter to specific dates in YYYY-MM-DD format. Example: ['2026-03-09', '2026-03-10']",
        },
        startTime: {
          type: "string",
          description:
            "Filter events starting at or after this time. Format: 'H:MM AM/PM'. Example: '2:00 PM'",
        },
        endTime: {
          type: "string",
          description:
            "Filter events starting at or before this time. Format: 'H:MM AM/PM'. Example: '6:00 PM'",
        },
        tracks: {
          type: "array",
          items: { type: "string" },
          description: "Filter by conference tracks",
        },
        eventTypes: {
          type: "array",
          items: { type: "string" },
          description:
            "Filter by event type (e.g., 'Panel', 'Workshop', 'Networking', 'Performance', 'Keynote')",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Filter by tags",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "add_events_to_itinerary",
    description:
      "Add one or more events to the attendee's itinerary. Each event must include a personalized reasoning for why it was selected and a goal for the attendee. Check for time conflicts before adding — do not add events that overlap with already-scheduled ones.",
    input_schema: {
      type: "object" as const,
      properties: {
        events: {
          type: "array",
          items: {
            type: "object",
            properties: {
              eventId: {
                type: "string",
                description: "The unique event ID from the search results (the 'id' field from the payload)",
              },
              reasoning: {
                type: "string",
                description:
                  "2-3 sentences explaining why this event is a strong match for this specific attendee, referencing their interests, goals, or profile",
              },
              goal: {
                type: "string",
                description:
                  "1-2 sentences describing what the attendee should aim to achieve or take away from this event",
              },
            },
            required: ["eventId", "reasoning", "goal"],
          },
          description: "Array of events to add to the itinerary",
        },
      },
      required: ["events"],
    },
  },
  {
    name: "find_schedule_gaps",
    description:
      "Analyze the current itinerary and find time gaps where additional events could be scheduled. Returns gaps sorted by duration (largest first). Use this after adding initial events to identify opportunities for more content.",
    input_schema: {
      type: "object" as const,
      properties: {
        minGapMinutes: {
          type: "number",
          description:
            "Minimum gap duration in minutes to report (default: 60). Gaps shorter than this are ignored.",
        },
        dates: {
          type: "array",
          items: { type: "string" },
          description:
            "Only check gaps for these specific dates (YYYY-MM-DD). If not provided, checks all conference dates.",
        },
      },
      required: [],
    },
  },
  {
    name: "get_event_details",
    description:
      "Get full details for one or more events by their IDs. Use this if you need more information about specific events before deciding to add them.",
    input_schema: {
      type: "object" as const,
      properties: {
        eventIds: {
          type: "array",
          items: { type: "string" },
          description: "Array of event IDs to retrieve details for (max 10)",
        },
      },
      required: ["eventIds"],
    },
  },
];
