import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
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
  FileText,
} from "lucide-react";
import { Link } from "wouter";

interface AiSearchSource {
  fileName: string;
  score: number;
  content: string;
}

interface AiSearchResult {
  result: {
    response: string;
    sources: AiSearchSource[];
  };
  success: boolean;
}

function parseEventFromSource(source: AiSearchSource): Record<string, any> | null {
  try {
    const parsed = JSON.parse(source.content);
    return parsed;
  } catch {
    return null;
  }
}

function EventResultCard({ source }: { source: AiSearchSource }) {
  const event = parseEventFromSource(source);

  if (!event) {
    return (
      <Card className="p-4">
        <div className="flex items-start gap-3">
          <FileText className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium mb-1">{source.fileName}</p>
            <p className="text-sm text-muted-foreground line-clamp-3">{source.content.substring(0, 300)}</p>
            <div className="mt-2">
              <Badge variant="secondary">{Math.round(source.score * 100)}% match</Badge>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  const title = event.title || event.name || source.fileName;
  const description = event.description || event.summary;
  const date = event.date || event.event_date;
  const startTime = event.startTime || event.start_time;
  const endTime = event.endTime || event.end_time;
  const venue = event.venue || event.venue_name;
  const venueBuilding = event.venueBuilding || event.venue_building;
  const eventUrl = event.eventUrl || event.event_url || event.url;
  const tags = event.tags || [];
  const speakers = event.speakers || event.contributors || [];
  const tracks = event.tracks || [];
  const source_type = event.source;
  const eventType = event.eventType || event.event_type || event.type;

  const venueDisplay = venueBuilding && venue && venueBuilding !== venue
    ? `${venueBuilding} - ${venue}`
    : venueBuilding || venue || "";

  return (
    <Card className="p-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 className="text-base font-semibold leading-tight" data-testid="text-search-result-title">{title}</h3>
              {source_type && (
                <Badge variant={source_type === "UNOFFICIAL" ? "outline" : "secondary"}>
                  {source_type}
                </Badge>
              )}
            </div>
            {eventType && (
              <span className="text-xs text-muted-foreground">{eventType}</span>
            )}
          </div>
          <Badge variant="secondary" className="shrink-0">
            {Math.round(source.score * 100)}%
          </Badge>
        </div>

        {description && (
          <p className="text-sm text-muted-foreground line-clamp-3">{description}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {date && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              {date}
            </span>
          )}
          {startTime && (
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {startTime}{endTime ? ` - ${endTime}` : ""}
            </span>
          )}
          {venueDisplay && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {venueDisplay}
            </span>
          )}
        </div>

        {speakers.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            {speakers.slice(0, 4).map((s: any, i: number) => (
              <span key={i} className="text-sm">
                {s.name}{s.company ? ` (${s.company})` : ""}
                {i < Math.min(speakers.length, 4) - 1 ? "," : ""}
              </span>
            ))}
            {speakers.length > 4 && (
              <span className="text-sm text-muted-foreground">+{speakers.length - 4} more</span>
            )}
          </div>
        )}

        {tracks.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            <Tag className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            {tracks.map((t: string, i: number) => (
              <Badge key={i} variant="secondary">{t}</Badge>
            ))}
          </div>
        )}

        {eventUrl && (
          <a
            href={eventUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary inline-flex items-center gap-1 hover:underline underline-offset-2"
            data-testid="link-event-url"
          >
            View event page
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </Card>
  );
}

export default function AiSearchPage() {
  const [searchInput, setSearchInput] = useState("");
  const [lastQuery, setLastQuery] = useState("");

  const searchMutation = useMutation({
    mutationFn: async (query: string) => {
      const res = await apiRequest("POST", "/api/ai-search", { query, maxResults: 15 });
      return (await res.json()) as AiSearchResult;
    },
  });

  const handleSearch = () => {
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    setLastQuery(trimmed);
    searchMutation.mutate(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  const result = searchMutation.data;
  const sources = result?.result?.sources || [];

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
            {result.result?.response && (
              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-medium mb-2">AI Summary</h3>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed" data-testid="text-ai-summary">
                      {result.result.response}
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {sources.length > 0 && (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold" data-testid="text-results-heading">
                    Related Events
                    <span className="text-muted-foreground font-normal ml-1 text-sm">({sources.length})</span>
                  </h2>
                </div>

                <div className="space-y-3">
                  {sources.map((source, i) => (
                    <EventResultCard key={i} source={source} />
                  ))}
                </div>
              </>
            )}

            {sources.length === 0 && result.result?.response && (
              <p className="text-sm text-muted-foreground text-center py-4">
                No specific event sources matched, but the AI provided a summary above.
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
                    setLastQuery(suggestion);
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
