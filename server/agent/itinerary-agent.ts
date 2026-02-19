import Anthropic from "@anthropic-ai/sdk";
import { v4 as uuidv4 } from "uuid";
import type { Response } from "express";
import { agentConfig } from "./config";
import { SYSTEM_PROMPT, buildUserContextPrompt } from "./prompts";
import { agentTools } from "./tools";
import type {
  ItineraryEvent,
  ItineraryRequest,
  AgentState,
  StreamMessage,
  ScheduleGap,
  QdrantSearchResult,
  ToolCallResult,
} from "./types";
import { searchQdrant, rerankWithCloudflare, isQdrantConfigured, isRerankConfigured } from "../qdrant";
import { storage } from "../storage";
import { getPostHogClient } from "../posthog";
import type { SxswEvent, UserProfile } from "@shared/schema";

let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (_client) return _client;
  _client = new Anthropic({
    apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
    baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
  });
  return _client;
}

function sendStreamMessage(res: Response, msg: StreamMessage): void {
  try {
    res.write(JSON.stringify(msg) + "\n");
    if (typeof (res as any).flush === "function") {
      (res as any).flush();
    }
  } catch {
  }
}

function normalizeDateToComparable(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const months: Record<string, string> = {
    Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
    Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
  };
  const match = dateStr.match(/^(\w{3})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (match) {
    const m = months[match[1]];
    if (m) return `${match[3]}-${m}-${match[2].padStart(2, "0")}`;
  }
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return dateStr;
}

function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return -1;
  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return -1;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function minutesToTimeStr(minutes: number): string {
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 === 0 ? 12 : hours24 > 12 ? hours24 - 12 : hours24;
  return `${hours12}:${mins.toString().padStart(2, "0")} ${period}`;
}

function formatEventForModel(event: SxswEvent): Record<string, any> {
  return {
    id: event.id,
    eventId: event.eventId,
    title: event.title,
    description: event.description?.substring(0, 300) || null,
    date: event.date,
    startTime: event.startTime,
    endTime: event.endTime,
    venue: event.venue,
    venueBuilding: event.venueBuilding,
    eventType: event.eventType,
    tracks: event.tracks,
    tags: event.tags,
    speakers: event.speakers?.map((s) => ({
      name: s.name,
      title: s.title,
      company: s.company,
    })) || [],
    presentedBy: event.presentedBy,
    source: event.source,
  };
}

function findScheduleGaps(
  itinerary: ItineraryEvent[],
  dates: string[],
  minGapMinutes: number,
  preferredStartTime: string,
  preferredEndTime: string,
): ScheduleGap[] {
  const dayStart = parseTimeToMinutes(preferredStartTime);
  const dayEnd = parseTimeToMinutes(preferredEndTime);
  const gaps: ScheduleGap[] = [];

  for (const date of dates) {
    const normalizedDate = normalizeDateToComparable(date);
    const dayEvents = itinerary
      .filter((e) => normalizeDateToComparable(e.date) === normalizedDate)
      .map((e) => ({
        start: parseTimeToMinutes(e.startTime || ""),
        end: parseTimeToMinutes(e.endTime || ""),
      }))
      .filter((e) => e.start >= 0 && e.end >= 0)
      .sort((a, b) => a.start - b.start);

    if (dayEvents.length === 0) {
      const dur = dayEnd - dayStart;
      if (dur >= minGapMinutes) {
        gaps.push({
          date,
          startTime: minutesToTimeStr(dayStart),
          endTime: minutesToTimeStr(dayEnd),
          durationMinutes: dur,
        });
      }
      continue;
    }

    const firstStart = dayEvents[0].start;
    if (firstStart - dayStart >= minGapMinutes) {
      gaps.push({
        date,
        startTime: minutesToTimeStr(dayStart),
        endTime: minutesToTimeStr(firstStart),
        durationMinutes: firstStart - dayStart,
      });
    }

    for (let i = 0; i < dayEvents.length - 1; i++) {
      const gapStart = dayEvents[i].end;
      const gapEnd = dayEvents[i + 1].start;
      const dur = gapEnd - gapStart;
      if (dur >= minGapMinutes) {
        gaps.push({
          date,
          startTime: minutesToTimeStr(gapStart),
          endTime: minutesToTimeStr(gapEnd),
          durationMinutes: dur,
        });
      }
    }

    const lastEnd = dayEvents[dayEvents.length - 1].end;
    if (dayEnd - lastEnd >= minGapMinutes) {
      gaps.push({
        date,
        startTime: minutesToTimeStr(lastEnd),
        endTime: minutesToTimeStr(dayEnd),
        durationMinutes: dayEnd - lastEnd,
      });
    }
  }

  return gaps.sort((a, b) => b.durationMinutes - a.durationMinutes);
}

async function executeSemanticSearch(input: Record<string, any>): Promise<any> {
  if (!isQdrantConfigured()) {
    return { error: "Qdrant vector search is not configured." };
  }

  const shouldRerank = isRerankConfigured();
  const desiredLimit = Math.min(input.limit || 20, 50);
  const prefetchLimit = shouldRerank ? Math.max(desiredLimit * 3, 100) : desiredLimit;

  let results: QdrantSearchResult[];
  try {
    results = await searchQdrant({
      query: input.query,
      limit: prefetchLimit,
      tracks: input.tracks,
      eventTypes: input.eventTypes,
      tags: input.tags,
      dates: input.dates,
      startTime: input.startTime,
      endTime: input.endTime,
      docTypes: ["event"],
    });
  } catch (err: any) {
    return { error: `Search failed: ${err.message}` };
  }

  if (shouldRerank && results.length > 0) {
    try {
      const reranked = await rerankWithCloudflare(input.query, results);
      results = reranked.slice(0, desiredLimit);
    } catch {
      results = results.slice(0, desiredLimit);
    }
  } else {
    results = results.slice(0, desiredLimit);
  }

  return {
    query: input.query,
    resultCount: results.length,
    events: results.map((r) => ({
      id: r.payload?.event_id || r.id,
      score: Math.round(r.score * 1000) / 1000,
      title: r.payload?.title || "Unknown",
      description: (r.payload?.description || "").substring(0, 200),
      date: r.payload?.date || null,
      startTime: r.payload?.start_time || null,
      endTime: r.payload?.end_time || null,
      venue: r.payload?.venue || null,
      venueBuilding: r.payload?.venue_building || null,
      eventType: r.payload?.event_type || null,
      tracks: r.payload?.tracks || [],
      tags: r.payload?.tags || [],
      speakers: (r.payload?.speakers || []).map((s: any) => ({
        name: s.name,
        company: s.company,
        title: s.title,
      })),
      presentedBy: r.payload?.presented_by || null,
      source: r.payload?.source || null,
    })),
  };
}

async function executeAddEvents(
  input: Record<string, any>,
  state: AgentState,
  res: Response,
): Promise<any> {
  const eventEntries = input.events || [];
  const added: string[] = [];
  const skipped: string[] = [];

  for (const entry of eventEntries) {
    const eventId = entry.eventId;

    if (state.itinerary.some((e) => e.id === eventId || e.eventId === eventId)) {
      skipped.push(`${eventId} (already in itinerary)`);
      continue;
    }

    if (state.itinerary.length >= agentConfig.itinerary.maxTotalEvents) {
      skipped.push(`${eventId} (max events reached)`);
      continue;
    }

    let event: SxswEvent | undefined;
    try {
      event = await storage.getEventById(eventId);
      if (!event) {
        event = await storage.getEventByEventId(eventId);
      }
    } catch {
      skipped.push(`${eventId} (not found)`);
      continue;
    }

    if (!event) {
      skipped.push(`${eventId} (not found)`);
      continue;
    }

    const newStart = parseTimeToMinutes(event.startTime || "");
    const newEnd = parseTimeToMinutes(event.endTime || "");
    const normalizedEventDate = normalizeDateToComparable(event.date);
    if (normalizedEventDate && newStart >= 0 && newEnd >= 0) {
      const conflict = state.itinerary.find((e) => {
        if (normalizeDateToComparable(e.date) !== normalizedEventDate) return false;
        const eStart = parseTimeToMinutes(e.startTime || "");
        const eEnd = parseTimeToMinutes(e.endTime || "");
        if (eStart < 0 || eEnd < 0) return false;
        return newStart < eEnd && newEnd > eStart;
      });
      if (conflict) {
        skipped.push(`${eventId} (conflicts with "${conflict.title}")`);
        continue;
      }
    }

    const itineraryEvent: ItineraryEvent = {
      id: event.id,
      eventId: event.eventId,
      title: event.title,
      description: event.description,
      date: event.date,
      startTime: event.startTime,
      endTime: event.endTime,
      venue: event.venue,
      venueBuilding: event.venueBuilding,
      venueAddress: event.venueAddress,
      venueLat: event.venueLat,
      venueLon: event.venueLon,
      eventType: event.eventType,
      eventUrl: event.eventUrl,
      tags: event.tags,
      tracks: event.tracks,
      speakers: event.speakers,
      imageUrl: event.imageUrl,
      presentedBy: event.presentedBy,
      source: event.source,
      reasoning: entry.reasoning || "",
      goal: entry.goal || "",
      searchScore: 0,
    };

    state.itinerary.push(itineraryEvent);
    added.push(event.title);

    sendStreamMessage(res, {
      type: "event_added",
      event: itineraryEvent,
      message: `Added: ${event.title}`,
    });
  }

  return {
    added,
    skipped,
    totalInItinerary: state.itinerary.length,
  };
}

async function executeGetEventDetails(input: Record<string, any>): Promise<any> {
  const eventIds = (input.eventIds || []).slice(0, 10);
  const events: any[] = [];

  for (const id of eventIds) {
    let event = await storage.getEventById(id);
    if (!event) {
      event = await storage.getEventByEventId(id);
    }
    if (event) {
      events.push(formatEventForModel(event));
    }
  }

  return { events, found: events.length, requested: eventIds.length };
}

function capturePostHogGeneration(params: {
  traceId: string;
  parentTraceId: string;
  model: string;
  messages: any[];
  responseContent: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
  success: boolean;
  error?: string;
  toolCalls?: ToolCallResult[];
  iteration: number;
}): void {
  const phClient = getPostHogClient();
  if (!phClient) return;

  const input = params.messages.map((m: any) =>
    typeof m.content === "string"
      ? `${m.role}: ${m.content.substring(0, 500)}`
      : `${m.role}: [structured content]`,
  ).join("\n");

  phClient.capture({
    distinctId: agentConfig.posthog.distinctId,
    event: "$ai_generation",
    properties: {
      $ai_provider: "anthropic",
      $ai_model: params.model,
      $ai_input: input,
      $ai_output_choices: [{ role: "assistant", content: params.responseContent.substring(0, 2000) }],
      $ai_latency: params.latencyMs / 1000,
      $ai_is_error: !params.success,
      $ai_trace_id: params.traceId,
      $ai_parent_id: params.parentTraceId,
      ...(params.inputTokens !== undefined && { $ai_input_tokens: params.inputTokens }),
      ...(params.outputTokens !== undefined && { $ai_output_tokens: params.outputTokens }),
      ...(params.error && { $ai_error: params.error }),
      agent_iteration: params.iteration,
      tool_calls: params.toolCalls?.map((t) => t.toolName) || [],
    },
  });

  phClient.flush().catch(() => {});
}

function capturePostHogTrace(params: {
  traceId: string;
  userProfileId?: string;
  success: boolean;
  totalIterations: number;
  totalEvents: number;
  totalSearches: number;
  totalLatencyMs: number;
  error?: string;
}): void {
  const phClient = getPostHogClient();
  if (!phClient) return;

  phClient.capture({
    distinctId: agentConfig.posthog.distinctId,
    event: "$ai_trace",
    properties: {
      $ai_trace_id: params.traceId,
      $ai_provider: "anthropic",
      $ai_model: agentConfig.model,
      $ai_latency: params.totalLatencyMs / 1000,
      $ai_is_error: !params.success,
      ...(params.error && { $ai_error: params.error }),
      user_profile_id: params.userProfileId,
      total_iterations: params.totalIterations,
      total_events_added: params.totalEvents,
      total_searches: params.totalSearches,
      agent_type: "itinerary_builder",
    },
  });

  phClient.flush().catch(() => {});
}

export async function runItineraryAgent(
  request: ItineraryRequest,
  res: Response,
): Promise<void> {
  const traceId = uuidv4();
  const startTime = Date.now();

  res.writeHead(200, {
    "Content-Type": "application/x-ndjson",
    "Transfer-Encoding": "chunked",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    "X-Trace-Id": traceId,
  });
  res.flushHeaders();
  if (res.socket) {
    res.socket.setNoDelay(true);
  }

  sendStreamMessage(res, {
    type: "status",
    message: "Starting itinerary generation...",
    step: 0,
  });

  let userProfile: UserProfile | null = null;
  let savedSpeakers: string[] = [];
  let savedCompanies: string[] = [];

  if (request.userProfileId) {
    try {
      userProfile = (await storage.getUserProfileById(request.userProfileId)) || null;
      if (userProfile) {
        const savedSpeakerRecords = await storage.getSavedSpeakers(userProfile.id);
        savedSpeakers = savedSpeakerRecords.map((s) => s.speakerName);
        const savedCompanyRecords = await storage.getSavedCompanies(userProfile.id);
        savedCompanies = savedCompanyRecords.map((c) => c.companyName);
      }
    } catch {
      sendStreamMessage(res, {
        type: "status",
        message: "Could not load user profile, using provided details instead.",
      });
    }
  }

  const profileParams = {
    name: request.profile?.name || userProfile?.name || undefined,
    role: request.profile?.role || userProfile?.role || undefined,
    company: request.profile?.company || userProfile?.company || undefined,
    bio: request.profile?.bio || userProfile?.bio || undefined,
    interests:
      request.profile?.interests ||
      (userProfile?.preferences as any)?.interests ||
      undefined,
    preferredTracks:
      request.profile?.preferredTracks ||
      (userProfile?.preferences as any)?.preferredTracks ||
      undefined,
    preferredEventTypes:
      request.profile?.preferredEventTypes ||
      (userProfile?.preferences as any)?.preferredEventTypes ||
      undefined,
    preferredTags:
      request.profile?.preferredTags ||
      (userProfile?.preferences as any)?.preferredTags ||
      undefined,
    primaryGoals:
      request.profile?.primaryGoals ||
      (userProfile?.preferences as any)?.quizResponses?.primaryGoals ||
      undefined,
    networkingPreference:
      request.profile?.networkingPreference ||
      (userProfile?.preferences as any)?.quizResponses?.networkingPreference ||
      undefined,
    scheduleStyle:
      request.profile?.scheduleStyle ||
      (userProfile?.preferences as any)?.quizResponses?.scheduleStyle ||
      undefined,
    experienceLevel:
      request.profile?.experienceLevel ||
      (userProfile?.preferences as any)?.quizResponses?.experienceLevel ||
      undefined,
    attendeeType:
      request.profile?.attendeeType ||
      (userProfile?.preferences as any)?.quizResponses?.attendeeType ||
      undefined,
    additionalInstructions: request.additionalInstructions,
    dates: request.dates,
    maxEventsPerDay: request.maxEventsPerDay,
    preferredStartTime: request.preferredStartTime,
    preferredEndTime: request.preferredEndTime,
    excludeEventIds: request.excludeEventIds,
    savedSpeakers: savedSpeakers.length > 0 ? savedSpeakers : undefined,
    savedCompanies: savedCompanies.length > 0 ? savedCompanies : undefined,
  };

  const userContextPrompt = buildUserContextPrompt(profileParams);

  const state: AgentState = {
    itinerary: [],
    searchesPerformed: 0,
    eventsConsidered: 0,
    currentStep: "initializing",
    gaps: [],
  };

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: userContextPrompt },
  ];

  const client = getClient();
  let iteration = 0;
  let totalSearches = 0;

  sendStreamMessage(res, {
    type: "status",
    message: "Analyzing your profile and interests...",
    step: 1,
  });

  try {
    while (iteration < agentConfig.maxIterations) {
      iteration++;
      const iterationStart = Date.now();

      let response: Anthropic.Message;
      try {
        response = await client.messages.create({
          model: agentConfig.model,
          max_tokens: agentConfig.maxTokens,
          temperature: agentConfig.temperature,
          system: SYSTEM_PROMPT,
          tools: agentTools,
          messages,
        });
      } catch (err: any) {
        capturePostHogGeneration({
          traceId: `${traceId}-iter-${iteration}`,
          parentTraceId: traceId,
          model: agentConfig.model,
          messages,
          responseContent: "",
          latencyMs: Date.now() - iterationStart,
          success: false,
          error: err.message,
          iteration,
        });
        throw err;
      }

      const textContent = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");

      const toolUseBlocks = response.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
      );

      capturePostHogGeneration({
        traceId: `${traceId}-iter-${iteration}`,
        parentTraceId: traceId,
        model: agentConfig.model,
        messages,
        responseContent: textContent,
        inputTokens: response.usage?.input_tokens,
        outputTokens: response.usage?.output_tokens,
        latencyMs: Date.now() - iterationStart,
        success: true,
        toolCalls: toolUseBlocks.map((b) => ({
          toolName: b.name,
          input: b.input as Record<string, any>,
          output: null,
          durationMs: 0,
        })),
        iteration,
      });

      if (textContent) {
        sendStreamMessage(res, {
          type: "status",
          message: textContent,
          step: iteration,
          totalSteps: agentConfig.maxIterations,
        });
      }

      if (response.stop_reason === "end_turn" || toolUseBlocks.length === 0) {
        break;
      }

      messages.push({ role: "assistant", content: response.content });

      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const toolUse of toolUseBlocks) {
        const toolInput = toolUse.input as Record<string, any>;
        const toolStart = Date.now();
        let result: any;

        try {
          switch (toolUse.name) {
            case "semantic_search": {
              sendStreamMessage(res, {
                type: "search_started",
                searchQuery: toolInput.query,
                message: `Searching: "${toolInput.query}"`,
              });
              result = await executeSemanticSearch(toolInput);
              totalSearches++;
              state.searchesPerformed++;
              state.eventsConsidered += result.resultCount || 0;
              sendStreamMessage(res, {
                type: "search_results",
                resultCount: result.resultCount || 0,
                searchQuery: toolInput.query,
                message: `Found ${result.resultCount || 0} events`,
              });
              break;
            }
            case "add_events_to_itinerary": {
              result = await executeAddEvents(toolInput, state, res);
              break;
            }
            case "find_schedule_gaps": {
              const gapDates = toolInput.dates || request.dates || agentConfig.schedule.defaultDates;
              const minGap = toolInput.minGapMinutes || agentConfig.schedule.minGapMinutes;
              const gaps = findScheduleGaps(
                state.itinerary,
                gapDates,
                minGap,
                request.preferredStartTime || agentConfig.schedule.defaultStartTime,
                request.preferredEndTime || agentConfig.schedule.defaultEndTime,
              );
              state.gaps = gaps;
              result = {
                gaps: gaps.slice(0, 15),
                totalGaps: gaps.length,
                itinerarySize: state.itinerary.length,
              };
              if (gaps.length > 0) {
                sendStreamMessage(res, {
                  type: "gap_identified",
                  message: `Found ${gaps.length} schedule gaps to fill`,
                  gap: gaps[0],
                });
              }
              break;
            }
            case "get_event_details": {
              result = await executeGetEventDetails(toolInput);
              break;
            }
            default: {
              result = { error: `Unknown tool: ${toolUse.name}` };
            }
          }
        } catch (err: any) {
          result = { error: `Tool execution failed: ${err.message}` };
        }

        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: JSON.stringify(result),
        });
      }

      messages.push({ role: "user", content: toolResults });
    }

    state.itinerary.sort((a, b) => {
      const aDate = normalizeDateToComparable(a.date);
      const bDate = normalizeDateToComparable(b.date);
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      const aStart = parseTimeToMinutes(a.startTime || "");
      const bStart = parseTimeToMinutes(b.startTime || "");
      return aStart - bStart;
    });

    const uniqueDays = new Set(state.itinerary.map((e) => normalizeDateToComparable(e.date)).filter(Boolean));
    sendStreamMessage(res, {
      type: "complete",
      itinerary: state.itinerary,
      message: `Itinerary complete! ${state.itinerary.length} events across ${uniqueDays.size} days.`,
    });

    capturePostHogTrace({
      traceId,
      userProfileId: request.userProfileId,
      success: true,
      totalIterations: iteration,
      totalEvents: state.itinerary.length,
      totalSearches: totalSearches,
      totalLatencyMs: Date.now() - startTime,
    });
  } catch (err: any) {
    sendStreamMessage(res, {
      type: "error",
      error: err.message || "An unexpected error occurred",
      message: "Failed to generate itinerary",
    });

    capturePostHogTrace({
      traceId,
      userProfileId: request.userProfileId,
      success: false,
      totalIterations: iteration,
      totalEvents: state.itinerary.length,
      totalSearches: totalSearches,
      totalLatencyMs: Date.now() - startTime,
      error: err.message,
    });
  } finally {
    res.end();
  }
}
