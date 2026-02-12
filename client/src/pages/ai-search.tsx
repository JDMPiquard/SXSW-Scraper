import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Search,
  Calendar,
  MapPin,
  Clock,
  Users,
  Tag,
  Loader2,
  ArrowLeft,
  Sparkles,
  ExternalLink,
  Building2,
  User,
  Briefcase,
  Globe,
  Linkedin,
} from "lucide-react";
import { Link } from "wouter";
import type { SxswEvent, SpeakerEnrichment } from "@shared/schema";

interface EnrichedResult {
  type: "event" | "person" | "company" | "unknown";
  score: number;
  filename?: string;
  data: any;
}

interface AiSearchResponse {
  success: boolean;
  response: string;
  results: EnrichedResult[];
}

function MatchBadge({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  return (
    <Badge variant="secondary" className="shrink-0 tabular-nums">
      {pct}% match
    </Badge>
  );
}

function EventCard({ event, score }: { event: SxswEvent; score: number }) {
  const venueDisplay = event.venueBuilding && event.venue && event.venueBuilding !== event.venue
    ? `${event.venueBuilding} - ${event.venue}`
    : event.venueBuilding || event.venue || "";

  return (
    <Card className="p-4" data-testid={`card-event-${event.eventId}`}>
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
              <h3 className="text-base font-semibold leading-tight" data-testid="text-search-result-title">{event.title}</h3>
              {event.source && (
                <Badge variant={event.source === "UNOFFICIAL" ? "outline" : "secondary"}>
                  {event.source}
                </Badge>
              )}
            </div>
            {event.eventType && (
              <span className="text-xs text-muted-foreground ml-6">{event.eventType}</span>
            )}
          </div>
          <MatchBadge score={score} />
        </div>

        {event.description && (
          <p className="text-sm text-muted-foreground line-clamp-2">{event.description}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {event.date && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              {event.date}
            </span>
          )}
          {event.startTime && (
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {event.startTime}{event.endTime ? ` - ${event.endTime}` : ""}
            </span>
          )}
          {venueDisplay && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {venueDisplay}
            </span>
          )}
        </div>

        {event.speakers && event.speakers.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            {event.speakers.slice(0, 4).map((s, i) => (
              <span key={i} className="text-sm">
                {s.name}{s.company ? ` (${s.company})` : ""}
                {i < Math.min(event.speakers!.length, 4) - 1 ? "," : ""}
              </span>
            ))}
            {event.speakers.length > 4 && (
              <span className="text-sm text-muted-foreground">+{event.speakers.length - 4} more</span>
            )}
          </div>
        )}

        {event.tracks && event.tracks.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            <Tag className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            {event.tracks.map((t, i) => (
              <Badge key={i} variant="secondary">{t}</Badge>
            ))}
          </div>
        )}

        {event.eventUrl && (
          <a
            href={event.eventUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary inline-flex items-center gap-1 hover:underline underline-offset-2"
            data-testid="link-event-url"
          >
            {event.source === "UNOFFICIAL" ? "View RSVP page" : "View on SXSW"}
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </Card>
  );
}

function PersonCard({ data, score }: { data: { speaker: any; events: SxswEvent[]; enrichment: SpeakerEnrichment | null }; score: number }) {
  const { speaker, events, enrichment } = data;

  return (
    <Card className="p-4" data-testid={`card-person-${speaker.name}`}>
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {speaker.imageUrl ? (
              <img src={speaker.imageUrl} alt={speaker.name} className="w-10 h-10 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0">
                <User className="w-5 h-5 text-muted-foreground" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <User className="w-4 h-4 text-muted-foreground shrink-0" />
                <h3 className="text-base font-semibold leading-tight">{speaker.name}</h3>
                <Badge variant="outline">Person</Badge>
              </div>
              {(speaker.title || speaker.company) && (
                <p className="text-sm text-muted-foreground mt-0.5">
                  {speaker.title}{speaker.title && speaker.company ? " at " : ""}{speaker.company}
                </p>
              )}
            </div>
          </div>
          <MatchBadge score={score} />
        </div>

        {speaker.bio && (
          <p className="text-sm text-muted-foreground line-clamp-2">{speaker.bio}</p>
        )}

        {enrichment?.summary && (
          <div className="text-sm text-muted-foreground border-l-2 border-primary/30 pl-3">
            <span className="font-medium text-foreground">AI Summary: </span>
            {enrichment.summary}
          </div>
        )}

        {enrichment?.linkedinUrl && (
          <a
            href={enrichment.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary inline-flex items-center gap-1 hover:underline underline-offset-2"
          >
            <Linkedin className="w-3.5 h-3.5" />
            LinkedIn Profile
          </a>
        )}

        {events.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1.5">
              Speaking at {events.length} event{events.length > 1 ? "s" : ""}:
            </p>
            <div className="space-y-1">
              {events.slice(0, 3).map((ev) => (
                <div key={ev.id} className="text-sm flex items-center gap-2">
                  <Calendar className="w-3 h-3 text-muted-foreground shrink-0" />
                  <span className="truncate">{ev.title}</span>
                  {ev.date && <span className="text-xs text-muted-foreground shrink-0">{ev.date}</span>}
                </div>
              ))}
              {events.length > 3 && (
                <span className="text-xs text-muted-foreground">+{events.length - 3} more events</span>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

function CompanyCard({ data, score }: { data: { company: string; speakers: any[]; events: SxswEvent[]; enrichment: any | null }; score: number }) {
  const { company, speakers, events, enrichment } = data;

  return (
    <Card className="p-4" data-testid={`card-company-${company}`}>
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
              <h3 className="text-base font-semibold leading-tight">{company}</h3>
              <Badge variant="outline">Company</Badge>
            </div>
          </div>
          <MatchBadge score={score} />
        </div>

        {enrichment?.companySummary && (
          <p className="text-sm text-muted-foreground line-clamp-2">{enrichment.companySummary}</p>
        )}

        {enrichment?.companyWebsite && (
          <a
            href={enrichment.companyWebsite.startsWith("http") ? enrichment.companyWebsite : `https://${enrichment.companyWebsite}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary inline-flex items-center gap-1 hover:underline underline-offset-2"
          >
            <Globe className="w-3.5 h-3.5" />
            {enrichment.companyWebsite}
          </a>
        )}

        {speakers.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1.5">
              {speakers.length} speaker{speakers.length > 1 ? "s" : ""}:
            </p>
            <div className="flex flex-wrap gap-1">
              {speakers.slice(0, 5).map((s, i) => (
                <Badge key={i} variant="secondary">{s.name}</Badge>
              ))}
              {speakers.length > 5 && (
                <span className="text-xs text-muted-foreground self-center">+{speakers.length - 5} more</span>
              )}
            </div>
          </div>
        )}

        {events.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1.5">
              {events.length} event{events.length > 1 ? "s" : ""}:
            </p>
            <div className="space-y-1">
              {events.slice(0, 3).map((ev) => (
                <div key={ev.id} className="text-sm flex items-center gap-2">
                  <Calendar className="w-3 h-3 text-muted-foreground shrink-0" />
                  <span className="truncate">{ev.title}</span>
                </div>
              ))}
              {events.length > 3 && (
                <span className="text-xs text-muted-foreground">+{events.length - 3} more events</span>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

function ResultCard({ result }: { result: EnrichedResult }) {
  if (result.type === "event" && result.data) {
    return <EventCard event={result.data} score={result.score} />;
  }
  if (result.type === "person" && result.data) {
    return <PersonCard data={result.data} score={result.score} />;
  }
  if (result.type === "company" && result.data) {
    return <CompanyCard data={result.data} score={result.score} />;
  }
  return null;
}

export default function AiSearchPage() {
  const [searchInput, setSearchInput] = useState("");

  const searchMutation = useMutation({
    mutationFn: async (query: string) => {
      const res = await apiRequest("POST", "/api/ai-search", { query, maxResults: 15 });
      return (await res.json()) as AiSearchResponse;
    },
  });

  const handleSearch = () => {
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    searchMutation.mutate(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  const result = searchMutation.data;
  const results = result?.results || [];

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-dashboard">
              <ArrowLeft />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-page-title">
              <Sparkles className="w-6 h-6" />
              AI Event Search
            </h1>
            <p className="text-sm text-muted-foreground">
              Ask anything about SXSW 2026 events, speakers, or topics
            </p>
          </div>
        </div>

        <Card className="p-4">
          <div className="flex gap-2">
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. What AI events are happening on March 10?"
              className="flex-1"
              data-testid="input-ai-search"
            />
            <Button
              onClick={handleSearch}
              disabled={searchMutation.isPending || !searchInput.trim()}
              data-testid="button-ai-search"
            >
              {searchMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              Search
            </Button>
          </div>
        </Card>

        {searchMutation.isPending && (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Searching SXSW events with AI...</p>
          </div>
        )}

        {searchMutation.isError && (
          <Card className="p-4 border-destructive">
            <p className="text-sm text-destructive" data-testid="text-search-error">
              Search failed: {searchMutation.error?.message || "Unknown error"}
            </p>
          </Card>
        )}

        {result && !searchMutation.isPending && (
          <div className="space-y-4">
            {result.response && (
              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-medium mb-2">AI Summary</h3>
                    <div className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed" data-testid="text-ai-summary">
                      {result.response}
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {results.length > 0 && (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-lg font-semibold" data-testid="text-results-heading">
                    Results
                    <span className="text-muted-foreground font-normal ml-1 text-sm">({results.length})</span>
                  </h2>
                  <div className="flex gap-1">
                    {results.some(r => r.type === "event") && (
                      <Badge variant="secondary">
                        <Calendar className="w-3 h-3 mr-1" />
                        {results.filter(r => r.type === "event").length} Events
                      </Badge>
                    )}
                    {results.some(r => r.type === "person") && (
                      <Badge variant="secondary">
                        <User className="w-3 h-3 mr-1" />
                        {results.filter(r => r.type === "person").length} People
                      </Badge>
                    )}
                    {results.some(r => r.type === "company") && (
                      <Badge variant="secondary">
                        <Building2 className="w-3 h-3 mr-1" />
                        {results.filter(r => r.type === "company").length} Companies
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {results.map((r, i) => (
                    <ResultCard key={i} result={r} />
                  ))}
                </div>
              </>
            )}

            {results.length === 0 && result.response && (
              <p className="text-sm text-muted-foreground text-center py-4">
                No specific records matched, but the AI provided a summary above.
              </p>
            )}
          </div>
        )}

        {!result && !searchMutation.isPending && !searchMutation.isError && (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
            <Search className="w-12 h-12 opacity-30" />
            <p className="text-sm">Try searching for topics, speakers, or event types</p>
            <div className="flex flex-wrap justify-center gap-2 mt-2">
              {["AI and machine learning events", "Music showcases on March 12", "Film screenings at Paramount Theatre", "Startup pitch competitions"].map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchInput(suggestion);
                    searchMutation.mutate(suggestion);
                  }}
                  data-testid={`button-suggestion-${suggestion.substring(0, 20).replace(/\s/g, "-")}`}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
