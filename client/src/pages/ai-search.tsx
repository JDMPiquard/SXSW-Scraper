import { useState, useCallback } from "react";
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
  Loader2,
  ArrowLeft,
  Building2,
  User,
  ChevronRight,
  ChevronDown,
  Filter,
  X,
} from "lucide-react";
import { Link } from "wouter";
import type { SxswEvent, SpeakerEnrichment } from "@shared/schema";
import { useDialogState, DialogStack, formatVenueDisplay } from "@/components/event-dialogs";

interface EnrichedResult {
  type: "event" | "person" | "company" | "unknown";
  score: number;
  filename?: string;
  data: any;
}

interface SearchResponse {
  success: boolean;
  response: string;
  results: EnrichedResult[];
}

interface SearchFilters {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
}

const INITIAL_MAX = 15;
const LOAD_MORE_INCREMENT = 15;

function MatchBadge({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  return (
    <Badge variant="secondary" className="shrink-0 tabular-nums">
      {pct}%
    </Badge>
  );
}

function EventRow({ event, score, onClick }: { event: SxswEvent; score: number; onClick: () => void }) {
  const venueDisplay = formatVenueDisplay(event);

  return (
    <div
      className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
      onClick={onClick}
      data-testid={`card-event-${event.eventId}`}
    >
      <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium truncate" data-testid="text-search-result-title">{event.title}</span>
          {event.source === "UNOFFICIAL" && (
            <Badge variant="outline" className="text-xs">Unofficial</Badge>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
          {event.date && <span>{event.date}</span>}
          {event.startTime && (
            <span className="inline-flex items-center gap-0.5">
              <Clock className="w-3 h-3" />
              {event.startTime}
            </span>
          )}
          {venueDisplay && (
            <span className="inline-flex items-center gap-0.5 truncate">
              <MapPin className="w-3 h-3 shrink-0" />
              {venueDisplay}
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
      <MatchBadge score={score} />
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </div>
  );
}

function PersonRow({ data, score, onClick }: { data: { speaker: any; events: SxswEvent[]; enrichment: SpeakerEnrichment | null }; score: number; onClick: () => void }) {
  const { speaker, events } = data;

  return (
    <div
      className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
      onClick={onClick}
      data-testid={`card-person-${speaker.name}`}
    >
      {speaker.imageUrl ? (
        <img src={speaker.imageUrl} alt={speaker.name} className="w-8 h-8 rounded-full object-cover shrink-0" />
      ) : (
        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
          <User className="w-4 h-4 text-muted-foreground" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{speaker.name}</span>
          <Badge variant="outline" className="text-xs">Person</Badge>
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          {speaker.title}{speaker.title && speaker.company ? " at " : ""}{speaker.company}
          {events.length > 0 && <span className="ml-2">{events.length} event{events.length > 1 ? "s" : ""}</span>}
        </div>
      </div>
      <MatchBadge score={score} />
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </div>
  );
}

function CompanyRow({ data, score, onClick }: { data: { company: string; speakers: any[]; events: SxswEvent[]; enrichment: any | null }; score: number; onClick: () => void }) {
  const { company, speakers, events } = data;

  return (
    <div
      className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
      onClick={onClick}
      data-testid={`card-company-${company}`}
    >
      <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{company}</span>
          <Badge variant="outline" className="text-xs">Company</Badge>
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          {speakers.length > 0 && <span>{speakers.length} speaker{speakers.length > 1 ? "s" : ""}</span>}
          {speakers.length > 0 && events.length > 0 && <span className="mx-1">&middot;</span>}
          {events.length > 0 && <span>{events.length} event{events.length > 1 ? "s" : ""}</span>}
        </div>
      </div>
      <MatchBadge score={score} />
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </div>
  );
}

const emptyFilters: SearchFilters = { startDate: "", endDate: "", startTime: "", endTime: "" };

function getResultKey(r: EnrichedResult): string {
  if (r.type === "event" && r.data?.eventId) return `event-${r.data.eventId}`;
  if (r.type === "person" && r.data?.speaker?.name) return `person-${r.data.speaker.name}`;
  if (r.type === "company" && r.data?.company) return `company-${r.data.company}`;
  return `${r.type}-${r.filename || "no-file"}-${r.score}`;
}

function mergeResults(existing: EnrichedResult[], incoming: EnrichedResult[]): EnrichedResult[] {
  const seen = new Set(existing.map(getResultKey));
  const merged = [...existing];
  for (const r of incoming) {
    const key = getResultKey(r);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(r);
    }
  }
  return merged;
}

export default function AiSearchPage() {
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [currentMax, setCurrentMax] = useState(INITIAL_MAX);
  const [lastQuery, setLastQuery] = useState("");
  const [accumulatedResults, setAccumulatedResults] = useState<EnrichedResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const dialogState = useDialogState();

  const searchMutation = useMutation({
    mutationFn: async ({ query, maxResults, dateFilters }: { query: string; maxResults: number; dateFilters: SearchFilters }) => {
      const body: any = { query, maxResults };
      if (dateFilters.startDate) body.startDate = dateFilters.startDate;
      if (dateFilters.endDate) body.endDate = dateFilters.endDate;
      if (dateFilters.startTime) body.startTime = dateFilters.startTime;
      if (dateFilters.endTime) body.endTime = dateFilters.endTime;
      const res = await apiRequest("POST", "/api/ai-search", body);
      return (await res.json()) as SearchResponse;
    },
    onSuccess: (data) => {
      const incoming = data?.results || [];
      if (isLoadingMore) {
        setAccumulatedResults((prev) => mergeResults(prev, incoming));
      } else {
        setAccumulatedResults(incoming);
      }
      setIsLoadingMore(false);
    },
    onError: () => {
      setIsLoadingMore(false);
    },
  });

  const handleSearch = useCallback(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    setLastQuery(trimmed);
    setCurrentMax(INITIAL_MAX);
    setIsLoadingMore(false);
    setHasSearched(true);
    searchMutation.mutate({ query: trimmed, maxResults: INITIAL_MAX, dateFilters: filters });
  }, [searchInput, filters, searchMutation]);

  const doSearch = useCallback((query: string, max: number, dateFilters: SearchFilters) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setLastQuery(trimmed);
    setCurrentMax(max);
    setIsLoadingMore(false);
    setHasSearched(true);
    searchMutation.mutate({ query: trimmed, maxResults: max, dateFilters });
  }, [searchMutation]);

  const handleLoadMore = () => {
    const newMax = currentMax + LOAD_MORE_INCREMENT;
    setCurrentMax(newMax);
    setIsLoadingMore(true);
    searchMutation.mutate({ query: lastQuery, maxResults: newMax, dateFilters: filters });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  const clearFilters = () => {
    setFilters(emptyFilters);
  };

  const hasActiveFilters = filters.startDate || filters.endDate || filters.startTime || filters.endTime;

  const results = accumulatedResults;

  const handleResultClick = (r: EnrichedResult) => {
    if (r.type === "event" && r.data) {
      dialogState.handleEventClick(r.data as SxswEvent);
    } else if (r.type === "person" && r.data?.speaker?.name) {
      dialogState.handleSpeakerClick(r.data.speaker.name);
    } else if (r.type === "company" && r.data?.company) {
      dialogState.handleCompanyClick(r.data.company);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-dashboard">
              <ArrowLeft />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-semibold" data-testid="text-page-title">
              Search SXSW 2026
            </h1>
            <p className="text-xs text-muted-foreground">
              Search events, speakers, and companies
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="e.g. AI events, music showcases, startup pitches..."
            className="flex-1"
            data-testid="input-ai-search"
          />
          <Button
            variant="outline"
            size="icon"
            onClick={() => setFiltersOpen(!filtersOpen)}
            className={`shrink-0 toggle-elevate ${hasActiveFilters ? "toggle-elevated" : ""}`}
            data-testid="button-toggle-filters"
          >
            <Filter className="w-4 h-4" />
          </Button>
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

        {filtersOpen && (
          <Card className="p-3 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-medium flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5" />
                Date & Time Filters
              </span>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-filters">
                  <X className="w-3 h-3 mr-1" />
                  Clear
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Start Date</label>
                <Input
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
                  data-testid="input-filter-start-date"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">End Date</label>
                <Input
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
                  data-testid="input-filter-end-date"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Earliest Time</label>
                <Input
                  type="time"
                  value={filters.startTime}
                  onChange={(e) => setFilters((f) => ({ ...f, startTime: e.target.value }))}
                  data-testid="input-filter-start-time"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Latest Time</label>
                <Input
                  type="time"
                  value={filters.endTime}
                  onChange={(e) => setFilters((f) => ({ ...f, endTime: e.target.value }))}
                  data-testid="input-filter-end-time"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Filters apply to event results only. Speaker and company results are unaffected.
            </p>
          </Card>
        )}

        {hasActiveFilters && !filtersOpen && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Active filters:</span>
            {filters.startDate && (
              <Badge variant="secondary">
                From {filters.startDate}
              </Badge>
            )}
            {filters.endDate && (
              <Badge variant="secondary">
                Until {filters.endDate}
              </Badge>
            )}
            {filters.startTime && (
              <Badge variant="secondary">
                After {filters.startTime}
              </Badge>
            )}
            {filters.endTime && (
              <Badge variant="secondary">
                Before {filters.endTime}
              </Badge>
            )}
            <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-filters-inline">
              <X className="w-3 h-3" />
            </Button>
          </div>
        )}

        {searchMutation.isPending && !isLoadingMore && (
          <div className="flex items-center justify-center py-8 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Searching...</p>
          </div>
        )}

        {searchMutation.isError && (
          <Card className="p-3 border-destructive">
            <p className="text-sm text-destructive" data-testid="text-search-error">
              Search failed: {searchMutation.error?.message || "Unknown error"}
            </p>
          </Card>
        )}

        {hasSearched && !(searchMutation.isPending && !isLoadingMore) && (
          <div className="space-y-2">
            {results.length > 0 && (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-sm text-muted-foreground" data-testid="text-results-heading">
                    {results.length} result{results.length !== 1 ? "s" : ""}
                  </p>
                  <div className="flex gap-1">
                    {results.some(r => r.type === "event") && (
                      <Badge variant="secondary">
                        {results.filter(r => r.type === "event").length} Events
                      </Badge>
                    )}
                    {results.some(r => r.type === "person") && (
                      <Badge variant="secondary">
                        {results.filter(r => r.type === "person").length} People
                      </Badge>
                    )}
                    {results.some(r => r.type === "company") && (
                      <Badge variant="secondary">
                        {results.filter(r => r.type === "company").length} Companies
                      </Badge>
                    )}
                  </div>
                </div>

                <Card>
                  <div className="divide-y">
                    {results.map((r) => {
                      const key = getResultKey(r);
                      if (r.type === "event" && r.data) {
                        return <EventRow key={key} event={r.data} score={r.score} onClick={() => handleResultClick(r)} />;
                      }
                      if (r.type === "person" && r.data) {
                        return <PersonRow key={key} data={r.data} score={r.score} onClick={() => handleResultClick(r)} />;
                      }
                      if (r.type === "company" && r.data) {
                        return <CompanyRow key={key} data={r.data} score={r.score} onClick={() => handleResultClick(r)} />;
                      }
                      return null;
                    })}
                  </div>
                </Card>

                <div className="flex justify-center pt-2">
                  <Button
                    variant="outline"
                    onClick={handleLoadMore}
                    disabled={searchMutation.isPending}
                    data-testid="button-load-more"
                  >
                    {isLoadingMore && searchMutation.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-1" />
                    ) : (
                      <ChevronDown className="w-4 h-4 mr-1" />
                    )}
                    {isLoadingMore && searchMutation.isPending ? "Loading..." : "Load more results"}
                  </Button>
                </div>
              </>
            )}

            {results.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">
                No results found. Try a different search term{hasActiveFilters ? " or adjust your filters" : ""}.
              </p>
            )}
          </div>
        )}

        {!hasSearched && !searchMutation.isPending && !searchMutation.isError && (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-muted-foreground">
            <Search className="w-10 h-10 opacity-20" />
            <p className="text-sm">Search for topics, speakers, or event types</p>
            <div className="flex flex-wrap justify-center gap-2 mt-1">
              {["AI and machine learning", "Music showcases", "Film screenings", "Startup pitch"].map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchInput(suggestion);
                    doSearch(suggestion, INITIAL_MAX, filters);
                  }}
                  data-testid={`button-suggestion-${suggestion.substring(0, 15).replace(/\s/g, "-")}`}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>

      <DialogStack state={dialogState} />
    </div>
  );
}
