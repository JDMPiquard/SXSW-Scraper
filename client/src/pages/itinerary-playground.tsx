import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Calendar,
  MapPin,
  Clock,
  Users,
  Loader2,
  Play,
  Square,
  ArrowLeft,
  Sparkles,
  Target,
  MessageSquare,
  Search,
  Plus,
  X,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Zap,
} from "lucide-react";
import { Link } from "wouter";

interface ItineraryEvent {
  id: string;
  eventId: string;
  title: string;
  description: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  venue: string | null;
  venueBuilding: string | null;
  eventType: string | null;
  eventUrl: string;
  tags: string[] | null;
  tracks: string[] | null;
  speakers: { name: string; company?: string }[] | null;
  source: string | null;
  reasoning: string;
  goal: string;
  searchScore: number;
}

interface StreamMessage {
  type: string;
  message?: string;
  event?: ItineraryEvent;
  gap?: { date: string; startTime: string; endTime: string; durationMinutes: number };
  itinerary?: ItineraryEvent[];
  searchQuery?: string;
  resultCount?: number;
  step?: number;
  totalSteps?: number;
  error?: string;
}

interface ProfileForm {
  name: string;
  role: string;
  company: string;
  bio: string;
  interests: string;
  preferredTracks: string;
  preferredEventTypes: string;
  primaryGoals: string;
  networkingPreference: string;
  scheduleStyle: string;
  experienceLevel: string;
  attendeeType: string;
}

const defaultProfile: ProfileForm = {
  name: "Test User",
  role: "Software Engineer",
  company: "Acme Inc",
  bio: "Interested in AI, startups, and emerging technology",
  interests: "artificial intelligence, machine learning, startups, music tech, VR/AR",
  preferredTracks: "",
  preferredEventTypes: "",
  primaryGoals: "Discover AI startups, Network with founders, Learn about emerging tech",
  networkingPreference: "balanced",
  scheduleStyle: "balanced",
  experienceLevel: "intermediate",
  attendeeType: "professional",
};

const defaultDates = [
  "2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10",
  "2026-03-11", "2026-03-12", "2026-03-13", "2026-03-14", "2026-03-15",
];

function StreamLogEntry({ msg, index }: { msg: StreamMessage; index: number }) {
  const icon = {
    status: <MessageSquare className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400 shrink-0" />,
    search_started: <Search className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />,
    search_results: <CheckCircle2 className="w-3.5 h-3.5 text-green-600 dark:text-green-400 shrink-0" />,
    event_added: <Plus className="w-3.5 h-3.5 text-green-600 dark:text-green-400 shrink-0" />,
    gap_identified: <Clock className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />,
    error: <AlertCircle className="w-3.5 h-3.5 text-destructive shrink-0" />,
    complete: <Sparkles className="w-3.5 h-3.5 text-green-600 dark:text-green-400 shrink-0" />,
  }[msg.type] || <Zap className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;

  let content = msg.message || "";
  if (msg.type === "search_started" && msg.searchQuery) {
    content = `Searching: "${msg.searchQuery}"`;
  }
  if (msg.type === "search_results" && msg.resultCount !== undefined) {
    content = `Found ${msg.resultCount} results`;
  }
  if (msg.type === "event_added" && msg.event) {
    content = `Added: ${msg.event.title}`;
  }

  return (
    <div className="flex items-start gap-2 py-1" data-testid={`stream-log-${index}`}>
      <div className="mt-0.5">{icon}</div>
      <span className="text-xs text-muted-foreground leading-relaxed">{content}</span>
    </div>
  );
}

function EventCard({ event, index }: { event: ItineraryEvent; index: number }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Card className="p-3 space-y-2" data-testid={`card-itinerary-event-${index}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium">{event.title}</span>
            {event.source && (
              <Badge variant="outline" className="text-[10px]">{event.source}</Badge>
            )}
            <Badge variant="secondary" className="text-[10px] tabular-nums">
              {Math.round(event.searchScore * 100)}%
            </Badge>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1 flex-wrap">
            {event.date && (
              <span className="inline-flex items-center gap-0.5">
                <Calendar className="w-3 h-3" />
                {event.date}
              </span>
            )}
            {event.startTime && (
              <span className="inline-flex items-center gap-0.5">
                <Clock className="w-3 h-3" />
                {event.startTime}{event.endTime ? ` - ${event.endTime}` : ""}
              </span>
            )}
            {(event.venue || event.venueBuilding) && (
              <span className="inline-flex items-center gap-0.5 truncate">
                <MapPin className="w-3 h-3 shrink-0" />
                {event.venueBuilding || event.venue}
              </span>
            )}
            {event.speakers && event.speakers.length > 0 && (
              <span className="inline-flex items-center gap-0.5">
                <Users className="w-3 h-3" />
                {event.speakers.length}
              </span>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setExpanded(!expanded)}
          data-testid={`button-expand-event-${index}`}
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </Button>
      </div>

      {expanded && (
        <div className="space-y-2 pt-1">
          <Separator />
          <div className="space-y-1.5">
            <div className="flex items-start gap-2">
              <Target className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-medium">Goal</span>
                <p className="text-xs text-muted-foreground">{event.goal}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-medium">Reasoning</span>
                <p className="text-xs text-muted-foreground">{event.reasoning}</p>
              </div>
            </div>
          </div>
          {event.description && (
            <>
              <Separator />
              <p className="text-xs text-muted-foreground line-clamp-3">{event.description}</p>
            </>
          )}
          {event.tags && event.tags.length > 0 && (
            <div className="flex gap-1 flex-wrap">
              {event.tags.slice(0, 8).map((tag) => (
                <Badge key={tag} variant="outline" className="text-[10px]">{tag}</Badge>
              ))}
            </div>
          )}
          {event.eventUrl && (
            <a
              href={event.eventUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
              data-testid={`link-event-url-${index}`}
            >
              View event details
            </a>
          )}
        </div>
      )}
    </Card>
  );
}

function groupByDate(events: ItineraryEvent[]): Map<string, ItineraryEvent[]> {
  const groups = new Map<string, ItineraryEvent[]>();
  for (const event of events) {
    const key = event.date || "Unknown Date";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(event);
  }
  return groups;
}

export default function ItineraryPlayground() {
  const [profile, setProfile] = useState<ProfileForm>(defaultProfile);
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [selectedDates, setSelectedDates] = useState<string[]>(defaultDates.slice(0, 5));
  const [maxEventsPerDay, setMaxEventsPerDay] = useState("4");
  const [preferredStartTime, setPreferredStartTime] = useState("9:00 AM");
  const [preferredEndTime, setPreferredEndTime] = useState("10:00 PM");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamLog, setStreamLog] = useState<StreamMessage[]>([]);
  const [finalItinerary, setFinalItinerary] = useState<ItineraryEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [profileCollapsed, setProfileCollapsed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  const updateProfile = useCallback((field: keyof ProfileForm, value: string) => {
    setProfile((p) => ({ ...p, [field]: value }));
  }, []);

  const toggleDate = useCallback((date: string) => {
    setSelectedDates((prev) =>
      prev.includes(date) ? prev.filter((d) => d !== date) : [...prev, date].sort()
    );
  }, []);

  const startGeneration = useCallback(async () => {
    setIsStreaming(true);
    setStreamLog([]);
    setFinalItinerary([]);
    setError(null);
    setProfileCollapsed(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const splitTrim = (s: string) => s.split(",").map((v) => v.trim()).filter(Boolean);

    const body = {
      profile: {
        name: profile.name || undefined,
        role: profile.role || undefined,
        company: profile.company || undefined,
        bio: profile.bio || undefined,
        interests: splitTrim(profile.interests),
        preferredTracks: splitTrim(profile.preferredTracks),
        preferredEventTypes: splitTrim(profile.preferredEventTypes),
        primaryGoals: splitTrim(profile.primaryGoals),
        networkingPreference: profile.networkingPreference || undefined,
        scheduleStyle: profile.scheduleStyle || undefined,
        experienceLevel: profile.experienceLevel || undefined,
        attendeeType: profile.attendeeType || undefined,
      },
      additionalInstructions: additionalInstructions || undefined,
      dates: selectedDates.length > 0 ? selectedDates : undefined,
      maxEventsPerDay: parseInt(maxEventsPerDay) || undefined,
      preferredStartTime: preferredStartTime || undefined,
      preferredEndTime: preferredEndTime || undefined,
    };

    try {
      const res = await fetch("/api/mobile/itinerary/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
        signal: controller.signal,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error((errData as any)?.message || `Request failed (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const msg: StreamMessage = JSON.parse(trimmed);
            setStreamLog((prev) => [...prev, msg]);

            if (msg.type === "complete" && msg.itinerary) {
              setFinalItinerary(msg.itinerary);
            }
            if (msg.type === "error") {
              setError(msg.error || msg.message || "Unknown error");
            }

            setTimeout(() => logEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
          } catch {
          }
        }
      }

      if (buffer.trim()) {
        try {
          const msg: StreamMessage = JSON.parse(buffer.trim());
          setStreamLog((prev) => [...prev, msg]);
          if (msg.type === "complete" && msg.itinerary) {
            setFinalItinerary(msg.itinerary);
          }
        } catch {
        }
      }
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setError(err.message || "Failed to generate itinerary");
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [profile, additionalInstructions, selectedDates, maxEventsPerDay, preferredStartTime, preferredEndTime]);

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const dateGroups = groupByDate(finalItinerary);

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-home">
              <ArrowLeft />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-semibold" data-testid="text-page-title">
              Itinerary Builder Playground
            </h1>
            <p className="text-xs text-muted-foreground">
              Test the AI-powered itinerary generator with custom profiles and parameters
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setProfileCollapsed(!profileCollapsed)}
            data-testid="button-toggle-profile"
          >
            {profileCollapsed ? <ChevronDown className="w-4 h-4 mr-1" /> : <ChevronUp className="w-4 h-4 mr-1" />}
            {profileCollapsed ? "Show Profile & Settings" : "Hide Profile & Settings"}
          </Button>
          <div className="flex gap-2">
            {!isStreaming ? (
              <Button onClick={startGeneration} data-testid="button-generate">
                <Play className="w-4 h-4 mr-1" />
                Generate Itinerary
              </Button>
            ) : (
              <Button variant="destructive" onClick={stopGeneration} data-testid="button-stop">
                <Square className="w-4 h-4 mr-1" />
                Stop
              </Button>
            )}
          </div>
        </div>

        {!profileCollapsed && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 space-y-3" data-testid="card-profile">
              <h2 className="text-sm font-semibold">Profile</h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Name</Label>
                  <Input
                    value={profile.name}
                    onChange={(e) => updateProfile("name", e.target.value)}
                    data-testid="input-profile-name"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Role</Label>
                  <Input
                    value={profile.role}
                    onChange={(e) => updateProfile("role", e.target.value)}
                    data-testid="input-profile-role"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Company</Label>
                  <Input
                    value={profile.company}
                    onChange={(e) => updateProfile("company", e.target.value)}
                    data-testid="input-profile-company"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Attendee Type</Label>
                  <Input
                    value={profile.attendeeType}
                    onChange={(e) => updateProfile("attendeeType", e.target.value)}
                    placeholder="professional, student, creator..."
                    data-testid="input-profile-attendee-type"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Bio</Label>
                <Textarea
                  value={profile.bio}
                  onChange={(e) => updateProfile("bio", e.target.value)}
                  className="resize-none text-sm"
                  rows={2}
                  data-testid="input-profile-bio"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Interests (comma separated)</Label>
                <Input
                  value={profile.interests}
                  onChange={(e) => updateProfile("interests", e.target.value)}
                  placeholder="AI, music tech, startups..."
                  data-testid="input-profile-interests"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Primary Goals (comma separated)</Label>
                <Input
                  value={profile.primaryGoals}
                  onChange={(e) => updateProfile("primaryGoals", e.target.value)}
                  placeholder="Network with founders, Learn about AI..."
                  data-testid="input-profile-goals"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Networking Preference</Label>
                  <Input
                    value={profile.networkingPreference}
                    onChange={(e) => updateProfile("networkingPreference", e.target.value)}
                    placeholder="heavy, balanced, minimal"
                    data-testid="input-profile-networking"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Schedule Style</Label>
                  <Input
                    value={profile.scheduleStyle}
                    onChange={(e) => updateProfile("scheduleStyle", e.target.value)}
                    placeholder="packed, balanced, relaxed"
                    data-testid="input-profile-schedule-style"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Experience Level</Label>
                  <Input
                    value={profile.experienceLevel}
                    onChange={(e) => updateProfile("experienceLevel", e.target.value)}
                    placeholder="beginner, intermediate, expert"
                    data-testid="input-profile-experience"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Preferred Tracks (comma separated)</Label>
                <Input
                  value={profile.preferredTracks}
                  onChange={(e) => updateProfile("preferredTracks", e.target.value)}
                  placeholder="Leave blank to let AI choose"
                  data-testid="input-profile-tracks"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Preferred Event Types (comma separated)</Label>
                <Input
                  value={profile.preferredEventTypes}
                  onChange={(e) => updateProfile("preferredEventTypes", e.target.value)}
                  placeholder="Leave blank to let AI choose"
                  data-testid="input-profile-event-types"
                />
              </div>
            </Card>

            <Card className="p-4 space-y-3" data-testid="card-settings">
              <h2 className="text-sm font-semibold">Schedule Settings</h2>
              <div className="space-y-1">
                <Label className="text-xs">Dates</Label>
                <div className="flex gap-1.5 flex-wrap">
                  {defaultDates.map((date) => {
                    const isSelected = selectedDates.includes(date);
                    const label = new Date(date + "T12:00:00").toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    });
                    return (
                      <Button
                        key={date}
                        variant="outline"
                        size="sm"
                        className={`toggle-elevate text-xs ${isSelected ? "toggle-elevated" : ""}`}
                        onClick={() => toggleDate(date)}
                        data-testid={`button-date-${date}`}
                      >
                        {label}
                      </Button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Max Events/Day</Label>
                  <Input
                    type="number"
                    min="1"
                    max="15"
                    value={maxEventsPerDay}
                    onChange={(e) => setMaxEventsPerDay(e.target.value)}
                    data-testid="input-max-events"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Start Time</Label>
                  <Input
                    value={preferredStartTime}
                    onChange={(e) => setPreferredStartTime(e.target.value)}
                    placeholder="9:00 AM"
                    data-testid="input-start-time"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">End Time</Label>
                  <Input
                    value={preferredEndTime}
                    onChange={(e) => setPreferredEndTime(e.target.value)}
                    placeholder="10:00 PM"
                    data-testid="input-end-time"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Additional Instructions</Label>
                <Textarea
                  value={additionalInstructions}
                  onChange={(e) => setAdditionalInstructions(e.target.value)}
                  className="resize-none text-sm"
                  rows={3}
                  placeholder="Any special requests for the AI agent..."
                  data-testid="input-additional-instructions"
                />
              </div>
            </Card>
          </div>
        )}

        {(isStreaming || streamLog.length > 0 || finalItinerary.length > 0 || error) && (
          <Tabs defaultValue="stream" data-testid="tabs-results">
            <TabsList>
              <TabsTrigger value="stream" data-testid="tab-stream">
                Agent Log
                {isStreaming && <Loader2 className="w-3 h-3 ml-1 animate-spin" />}
                {!isStreaming && streamLog.length > 0 && (
                  <Badge variant="secondary" className="ml-1">{streamLog.length}</Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="itinerary" data-testid="tab-itinerary">
                Itinerary
                {finalItinerary.length > 0 && (
                  <Badge variant="secondary" className="ml-1">{finalItinerary.length}</Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="raw" data-testid="tab-raw">
                Raw JSON
              </TabsTrigger>
            </TabsList>

            <TabsContent value="stream">
              <Card className="p-3">
                <ScrollArea className="h-[400px]">
                  <div className="space-y-0.5 pr-4">
                    {streamLog.length === 0 && !isStreaming && (
                      <p className="text-xs text-muted-foreground py-4 text-center">
                        Click "Generate Itinerary" to start
                      </p>
                    )}
                    {isStreaming && streamLog.length === 0 && (
                      <div className="flex items-center gap-2 py-4 justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">Connecting to agent...</span>
                      </div>
                    )}
                    {streamLog.map((msg, i) => (
                      <StreamLogEntry key={i} msg={msg} index={i} />
                    ))}
                    <div ref={logEndRef} />
                  </div>
                </ScrollArea>
              </Card>
            </TabsContent>

            <TabsContent value="itinerary">
              {error && (
                <Card className="p-3 border-destructive mb-3">
                  <p className="text-sm text-destructive flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {error}
                  </p>
                </Card>
              )}

              {finalItinerary.length === 0 && !isStreaming && !error && (
                <Card className="p-6">
                  <p className="text-sm text-muted-foreground text-center">
                    No itinerary yet. Generate one to see results here.
                  </p>
                </Card>
              )}

              {isStreaming && finalItinerary.length === 0 && (
                <Card className="p-6">
                  <div className="flex items-center gap-2 justify-center">
                    <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Building itinerary...</span>
                  </div>
                </Card>
              )}

              {finalItinerary.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 flex-wrap">
                    <Badge variant="secondary">
                      {finalItinerary.length} events
                    </Badge>
                    <Badge variant="secondary">
                      {dateGroups.size} days
                    </Badge>
                  </div>

                  {Array.from(dateGroups.entries()).map(([date, events]) => (
                    <div key={date} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-muted-foreground" />
                        <h3 className="text-sm font-semibold">{date}</h3>
                        <Badge variant="outline" className="text-[10px]">
                          {events.length} event{events.length !== 1 ? "s" : ""}
                        </Badge>
                      </div>
                      <div className="space-y-2 pl-6">
                        {events.map((event, i) => (
                          <EventCard
                            key={event.id}
                            event={event}
                            index={finalItinerary.indexOf(event)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="raw">
              <Card className="p-3">
                <ScrollArea className="h-[500px]">
                  <pre className="text-xs text-muted-foreground whitespace-pre-wrap break-all font-mono" data-testid="text-raw-json">
                    {streamLog.length > 0
                      ? streamLog.map((m) => JSON.stringify(m, null, 2)).join("\n---\n")
                      : "No data yet"
                    }
                  </pre>
                </ScrollArea>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
