import type { SpeakerInfo } from "@shared/schema";

export interface ItineraryEvent {
  id: string;
  eventId: string;
  title: string;
  description: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  venue: string | null;
  venueBuilding: string | null;
  venueAddress: string | null;
  venueLat: string | null;
  venueLon: string | null;
  eventType: string | null;
  eventUrl: string;
  tags: string[] | null;
  tracks: string[] | null;
  speakers: SpeakerInfo[] | null;
  imageUrl: string | null;
  presentedBy: string | null;
  source: string | null;
  reasoning: string;
  goal: string;
  searchScore: number;
}

export interface ScheduleGap {
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export interface AgentState {
  itinerary: ItineraryEvent[];
  searchesPerformed: number;
  eventsConsidered: number;
  currentStep: string;
  gaps: ScheduleGap[];
}

export type StreamMessageType =
  | "status"
  | "event_added"
  | "gap_identified"
  | "search_started"
  | "search_results"
  | "error"
  | "complete";

export interface StreamMessage {
  type: StreamMessageType;
  message?: string;
  event?: ItineraryEvent;
  gap?: ScheduleGap;
  itinerary?: ItineraryEvent[];
  searchQuery?: string;
  resultCount?: number;
  step?: number;
  totalSteps?: number;
  error?: string;
}

export interface ItineraryRequest {
  userProfileId?: string;
  additionalInstructions?: string;
  dates?: string[];
  maxEventsPerDay?: number;
  preferredStartTime?: string;
  preferredEndTime?: string;
  excludeEventIds?: string[];
  profile?: InlineProfile;
}

export interface InlineProfile {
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
}

export interface QdrantSearchResult {
  id: string | number;
  score: number;
  payload: Record<string, any>;
}

export interface ToolCallResult {
  toolName: string;
  input: Record<string, any>;
  output: any;
  durationMs: number;
}
