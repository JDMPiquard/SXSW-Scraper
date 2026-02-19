export const agentConfig = {
  model: "claude-sonnet-4-20250514" as const,
  maxTokens: 8192,
  maxIterations: 12,
  temperature: 0.3,

  search: {
    defaultLimit: 25,
    rerankLimit: 100,
    minScoreThreshold: 0.35,
    maxResultsPerSearch: 20,
  },

  schedule: {
    conferenceName: "SXSW 2026",
    defaultDates: [
      "2026-03-07",
      "2026-03-08",
      "2026-03-09",
      "2026-03-10",
      "2026-03-11",
      "2026-03-12",
      "2026-03-13",
      "2026-03-14",
      "2026-03-15",
    ],
    defaultStartTime: "9:00 AM",
    defaultEndTime: "10:00 PM",
    defaultMaxEventsPerDay: 6,
    minGapMinutes: 60,
    maxGapMinutes: 240,
  },

  itinerary: {
    maxTotalEvents: 45,
    targetEventsPerDay: 4,
    minEventsPerDay: 2,
  },

  posthog: {
    distinctId: "sxsw-itinerary-agent",
    tracePrefix: "itinerary",
  },
};
