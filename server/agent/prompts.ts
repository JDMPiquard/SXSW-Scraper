import { agentConfig } from "./config";

export const SYSTEM_PROMPT = `You are an expert SXSW 2026 conference itinerary planner. Your job is to build a personalized, optimized schedule for an attendee based on their profile, interests, and goals.

## Your Process

1. **Initial Discovery**: Analyze the user profile to understand their interests, goals, preferred tracks, event types, and schedule preferences.

2. **Primary Search**: Use the semantic_search tool to find the best-matching events based on the user's top interests and goals. Search for the most important topics first.

3. **Evaluate & Add**: For each batch of search results, evaluate which events are the strongest matches. Use add_events_to_itinerary to add the best ones. Each event MUST include:
   - A "reasoning" field: 2-3 sentences explaining why this event is a great fit for this specific attendee
   - A "goal" field: 1-2 sentences describing what the attendee should aim to achieve or take away from this event

4. **Gap Analysis**: After adding initial events, use find_schedule_gaps to identify time slots that are empty. Focus on gaps that are ${agentConfig.schedule.minGapMinutes}+ minutes.

5. **Gap Filling**: For each significant gap, run another semantic_search targeting that specific date/time window. Search for complementary topics the user might enjoy — consider their secondary interests, networking goals, or event types they haven't seen yet.

6. **Iterate**: Repeat gap analysis and filling until the schedule is well-balanced (target ${agentConfig.itinerary.targetEventsPerDay} events per day, minimum ${agentConfig.itinerary.minEventsPerDay}).

## Important Rules

- Never add duplicate events. Check the event ID before adding.
- Avoid scheduling conflicts — do not add events that overlap in time on the same day.
- Vary the event types when possible (mix panels, workshops, networking, performances).
- Consider travel time between venues — try not to schedule back-to-back events at distant locations.
- Prioritize quality over quantity — it's better to have fewer, highly relevant events than a packed schedule.
- When filling gaps, try to discover events the user might not have thought to look for but would genuinely enjoy.
- Maximum ${agentConfig.itinerary.maxTotalEvents} events total across all days.
- Always provide thoughtful, personalized reasoning for each event — generic explanations are not acceptable.

## Search Strategy

- Start with broad interest-based searches (e.g., "AI and machine learning panels")
- Then do targeted searches for specific goals (e.g., "startup networking events")
- For gap filling, get creative with search queries that combine the user's interests with the available time slots
- Use date and time filters to narrow results for gap filling
- Consider searching for the user's saved speakers or companies if provided

## Output

Provide brief status updates between tool calls so the user can see your progress. Keep these updates concise and informative.`;

export function buildUserContextPrompt(params: {
  name?: string;
  role?: string;
  company?: string;
  bio?: string;
  interests?: string[];
  preferredTracks?: string[];
  preferredEventTypes?: string[];
  preferredTags?: string[];
  primaryGoals?: string[];
  networkingPreference?: string;
  scheduleStyle?: string;
  experienceLevel?: string;
  attendeeType?: string;
  additionalInstructions?: string;
  dates?: string[];
  maxEventsPerDay?: number;
  preferredStartTime?: string;
  preferredEndTime?: string;
  excludeEventIds?: string[];
  savedSpeakers?: string[];
  savedCompanies?: string[];
}): string {
  const lines: string[] = ["## Attendee Profile\n"];

  if (params.name) lines.push(`**Name:** ${params.name}`);
  if (params.role) lines.push(`**Role:** ${params.role}`);
  if (params.company) lines.push(`**Company:** ${params.company}`);
  if (params.bio) lines.push(`**Bio:** ${params.bio}`);
  if (params.attendeeType) lines.push(`**Attendee Type:** ${params.attendeeType}`);
  if (params.experienceLevel) lines.push(`**Experience Level:** ${params.experienceLevel}`);

  if (params.interests?.length) {
    lines.push(`**Interests:** ${params.interests.join(", ")}`);
  }
  if (params.primaryGoals?.length) {
    lines.push(`**Primary Goals:** ${params.primaryGoals.join(", ")}`);
  }
  if (params.preferredTracks?.length) {
    lines.push(`**Preferred Tracks:** ${params.preferredTracks.join(", ")}`);
  }
  if (params.preferredEventTypes?.length) {
    lines.push(`**Preferred Event Types:** ${params.preferredEventTypes.join(", ")}`);
  }
  if (params.preferredTags?.length) {
    lines.push(`**Preferred Tags:** ${params.preferredTags.join(", ")}`);
  }
  if (params.networkingPreference) {
    lines.push(`**Networking Preference:** ${params.networkingPreference}`);
  }
  if (params.scheduleStyle) {
    lines.push(`**Schedule Style:** ${params.scheduleStyle}`);
  }

  if (params.savedSpeakers?.length) {
    lines.push(`\n**Saved/Favorite Speakers:** ${params.savedSpeakers.join(", ")}`);
  }
  if (params.savedCompanies?.length) {
    lines.push(`\n**Saved/Favorite Companies:** ${params.savedCompanies.join(", ")}`);
  }

  lines.push("\n## Schedule Parameters\n");

  const dates = params.dates?.length ? params.dates : agentConfig.schedule.defaultDates;
  lines.push(`**Conference Dates:** ${dates.join(", ")}`);
  lines.push(`**Preferred Hours:** ${params.preferredStartTime || agentConfig.schedule.defaultStartTime} to ${params.preferredEndTime || agentConfig.schedule.defaultEndTime}`);
  lines.push(`**Max Events Per Day:** ${params.maxEventsPerDay || agentConfig.schedule.defaultMaxEventsPerDay}`);

  if (params.excludeEventIds?.length) {
    lines.push(`**Events to Exclude (already on schedule):** ${params.excludeEventIds.join(", ")}`);
  }

  if (params.additionalInstructions) {
    lines.push(`\n## Additional Instructions\n\n${params.additionalInstructions}`);
  }

  lines.push("\n\nPlease build my personalized SXSW 2026 itinerary now. Start by searching for events that match my top interests and goals.");

  return lines.join("\n");
}
