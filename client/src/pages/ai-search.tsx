import { useState, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Search,
  Calendar,
  MapPin,
  Clock,
  Users,
  Loader2,
  ArrowLeft,
  ChevronRight,
  X,
  SlidersHorizontal,
  Building2,
  User,
  AlertCircle,
  ArrowUpDown,
} from "lucide-react";
import { Link } from "wouter";
import type { SxswEvent } from "@shared/schema";
import { useDialogState, DialogStack, formatVenueDisplay } from "@/components/event-dialogs";

interface QdrantResult {
  score: number;
  originalScore?: number;
  event: SxswEvent | null;
  payload?: any;
}

interface QdrantSearchResponse {
  success: boolean;
  reranked: boolean;
  rerankAvailable: boolean;
  results: QdrantResult[];
}

interface R2Result {
  type: "event" | "person" | "company" | "unknown";
  score: number;
  data: any;
  filename?: string;
}

interface R2SearchResponse {
  success: boolean;
  results: R2Result[];
  response?: string;
}

interface QdrantFilters {
  tracks: string[];
  eventTypes: string[];
  venues: string[];
  dates: string[];
  source: string;
}

interface FilterOptions {
  tracks: string[];
  eventTypes: string[];
  venues: string[];
  dates: string[];
  sources: string[];
}

const emptyFilters: QdrantFilters = {
  tracks: [],
  eventTypes: [],
  venues: [],
  dates: [],
  source: "",
};

function MatchBadge({ score, originalScore, reranked }: { score: number; originalScore?: number; reranked?: boolean }) {
  const pct = Math.round(score * 100);
  const origPct = originalScore !== undefined ? Math.round(originalScore * 100) : null;
  return (
    <div className="flex flex-col items-end gap-0.5 shrink-0">
      <Badge variant="secondary" className="tabular-nums">
        {pct}%
      </Badge>
      {reranked && origPct !== null && (
        <span className="text-[10px] text-muted-foreground tabular-nums">was {origPct}%</span>
      )}
    </div>
  );
}

function EventRow({ event, score, originalScore, reranked, onClick, testIdPrefix }: { event: SxswEvent; score: number; originalScore?: number; reranked?: boolean; onClick: () => void; testIdPrefix?: string }) {
  const venueDisplay = formatVenueDisplay(event);

  return (
    <div
      className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
      onClick={onClick}
      data-testid={`${testIdPrefix || "card"}-event-${event.eventId}`}
    >
      <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium truncate">{event.title}</span>
          {event.source === "EDU" && (
            <Badge variant="outline" className="text-xs">EDU</Badge>
          )}
          {event.source === "UNOFFICIAL" && (
            <Badge variant="outline" className="text-xs">Unofficial</Badge>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
          {event.eventType && <span>{event.eventType}</span>}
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
      <MatchBadge score={score} originalScore={originalScore} reranked={reranked} />
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </div>
  );
}

function R2ResultRow({ result, onClick }: { result: R2Result; onClick: () => void }) {
  if (result.type === "event" && result.data) {
    const event = result.data as SxswEvent;
    return <EventRow event={event} score={result.score} onClick={onClick} testIdPrefix="r2" />;
  }

  if (result.type === "person" && result.data) {
    const { speaker, events } = result.data;
    return (
      <div
        className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
        onClick={onClick}
        data-testid={`r2-person-${speaker?.name?.substring(0, 20).replace(/\s/g, "-")}`}
      >
        <User className="w-4 h-4 text-muted-foreground shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium truncate">{speaker?.name || "Unknown"}</span>
          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
            {speaker?.company && <span>{speaker.company}</span>}
            {events?.length > 0 && <span>{events.length} event{events.length !== 1 ? "s" : ""}</span>}
          </div>
        </div>
        <MatchBadge score={result.score} />
      </div>
    );
  }

  if (result.type === "company" && result.data) {
    const { company, speakers, events } = result.data;
    return (
      <div
        className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
        onClick={onClick}
        data-testid={`r2-company-${String(company).substring(0, 20).replace(/\s/g, "-")}`}
      >
        <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium truncate">{company}</span>
          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
            {speakers?.length > 0 && <span>{speakers.length} speaker{speakers.length !== 1 ? "s" : ""}</span>}
            {events?.length > 0 && <span>{events.length} event{events.length !== 1 ? "s" : ""}</span>}
          </div>
        </div>
        <MatchBadge score={result.score} />
      </div>
    );
  }

  return null;
}

function MultiSelectFilter({
  label,
  options,
  selected,
  onToggle,
  searchPlaceholder,
}: {
  label: string;
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={`toggle-elevate ${selected.length > 0 ? "toggle-elevated" : ""}`}
          data-testid={`button-filter-${label.toLowerCase().replace(/\s/g, "-")}`}
        >
          {label}
          {selected.length > 0 && (
            <Badge variant="secondary" className="ml-1">
              {selected.length}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        <Command>
          <CommandInput placeholder={searchPlaceholder || `Search ${label.toLowerCase()}...`} />
          <CommandList className="max-h-56 overflow-y-auto">
            <CommandEmpty>No results.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const isSelected = selected.includes(option);
                return (
                  <CommandItem
                    key={option}
                    value={option}
                    onSelect={() => onToggle(option)}
                    data-testid={`filter-option-${option.substring(0, 20).replace(/\s/g, "-")}`}
                  >
                    <Checkbox checked={isSelected} className="mr-2 pointer-events-none" />
                    <span className="truncate text-sm">{option}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function SourceFilter({
  sources,
  selected,
  onSelect,
}: {
  sources: string[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="flex gap-1 flex-wrap">
      <Button
        variant="outline"
        size="sm"
        className={`toggle-elevate ${selected === "" ? "toggle-elevated" : ""}`}
        onClick={() => onSelect("")}
        data-testid="button-source-all"
      >
        All
      </Button>
      {sources.map((source) => (
        <Button
          key={source}
          variant="outline"
          size="sm"
          className={`toggle-elevate ${selected === source ? "toggle-elevated" : ""}`}
          onClick={() => onSelect(selected === source ? "" : source)}
          data-testid={`button-source-${source.toLowerCase()}`}
        >
          {source}
        </Button>
      ))}
    </div>
  );
}

function ResultsColumn({
  title,
  subtitle,
  isLoading,
  isError,
  errorMessage,
  children,
  resultCount,
  testId,
}: {
  title: string;
  subtitle: string;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  children: React.ReactNode;
  resultCount?: number;
  testId: string;
}) {
  return (
    <div className="flex-1 min-w-0 space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {resultCount !== undefined && !isLoading && !isError && (
          <Badge variant="secondary">{resultCount}</Badge>
        )}
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-8 gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          <p className="text-xs text-muted-foreground">Searching...</p>
        </div>
      )}

      {isError && (
        <Card className="p-3 border-destructive">
          <p className="text-xs text-destructive flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {errorMessage || "Search failed"}
          </p>
        </Card>
      )}

      {!isLoading && !isError && children}
    </div>
  );
}

export default function AiSearchPage() {
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<QdrantFilters>(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [rerankEnabled, setRerankEnabled] = useState(true);
  const dialogState = useDialogState();

  const filterOptionsQuery = useQuery<FilterOptions>({
    queryKey: ["/api/qdrant/filters"],
  });

  const filterOptions = filterOptionsQuery.data;

  const qdrantMutation = useMutation({
    mutationFn: async ({ query, appliedFilters, rerank }: { query: string; appliedFilters: QdrantFilters; rerank: boolean }) => {
      const body: any = { query, limit: 30, rerank };
      if (appliedFilters.tracks.length > 0) body.tracks = appliedFilters.tracks;
      if (appliedFilters.eventTypes.length > 0) body.eventTypes = appliedFilters.eventTypes;
      if (appliedFilters.venues.length > 0) body.venues = appliedFilters.venues;
      if (appliedFilters.dates.length > 0) body.dates = appliedFilters.dates;
      if (appliedFilters.source) body.source = appliedFilters.source;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      try {
        const res = await fetch("/api/qdrant/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error((errData as any)?.message || `Search failed (${res.status})`);
        }
        return (await res.json()) as QdrantSearchResponse;
      } catch (err: any) {
        if (err.name === "AbortError") {
          throw new Error("Search timed out — please try again");
        }
        throw err;
      } finally {
        clearTimeout(timeout);
      }
    },
  });

  const r2Mutation = useMutation({
    mutationFn: async ({ query }: { query: string }) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      try {
        const res = await fetch("/api/ai-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, maxResults: 30 }),
          signal: controller.signal,
        });
        const text = await res.text();
        let json: any;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error(res.status >= 500 ? `Cloudflare returned ${res.status} — service may be temporarily unavailable` : `Unexpected response (${res.status})`);
        }
        if (!res.ok) {
          throw new Error(json?.message || `R2 search failed (${res.status})`);
        }
        return json as R2SearchResponse;
      } catch (err: any) {
        if (err.name === "AbortError") {
          throw new Error("Search timed out — please try again");
        }
        throw err;
      } finally {
        clearTimeout(timeout);
      }
    },
  });

  const handleSearch = useCallback(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    setHasSearched(true);
    qdrantMutation.mutate({ query: trimmed, appliedFilters: filters, rerank: rerankEnabled });
    r2Mutation.mutate({ query: trimmed });
  }, [searchInput, filters, rerankEnabled, qdrantMutation, r2Mutation]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  const toggleArrayFilter = (key: "tracks" | "eventTypes" | "venues" | "dates", value: string) => {
    setFilters((prev) => {
      const arr = prev[key];
      const next = arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
      return { ...prev, [key]: next };
    });
  };

  const clearFilters = () => {
    setFilters(emptyFilters);
  };

  const activeFilterCount =
    filters.tracks.length +
    filters.eventTypes.length +
    filters.venues.length +
    filters.dates.length +
    (filters.source ? 1 : 0);

  const qdrantResults = (qdrantMutation.data?.results || []).filter((r) => r.event);
  const wasReranked = qdrantMutation.data?.reranked || false;
  const r2Results = r2Mutation.data?.results || [];

  const handleQdrantClick = (r: QdrantResult) => {
    if (r.event) dialogState.handleEventClick(r.event);
  };

  const handleR2Click = (r: R2Result) => {
    if (r.type === "event" && r.data) {
      dialogState.handleEventClick(r.data as SxswEvent);
    } else if (r.type === "person" && r.data?.speaker?.name) {
      dialogState.handleSpeakerClick(r.data.speaker.name);
    } else if (r.type === "company" && r.data?.company) {
      dialogState.handleCompanyClick(r.data.company);
    }
  };

  const isSearching = qdrantMutation.isPending || r2Mutation.isPending;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-home">
              <ArrowLeft />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-semibold" data-testid="text-page-title">
              Search SXSW 2026
            </h1>
            <p className="text-xs text-muted-foreground">
              Compare results: Qdrant semantic search vs R2 AI search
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
            className={`shrink-0 toggle-elevate ${activeFilterCount > 0 ? "toggle-elevated" : ""}`}
            data-testid="button-toggle-filters"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </Button>
          <Button
            onClick={handleSearch}
            disabled={isSearching || !searchInput.trim()}
            data-testid="button-ai-search"
          >
            {isSearching ? (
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
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters
                <span className="text-xs text-muted-foreground font-normal">(Qdrant only)</span>
              </span>
              {activeFilterCount > 0 && (
                <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-filters">
                  <X className="w-3 h-3 mr-1" />
                  Clear all
                </Button>
              )}
            </div>

            {filterOptions && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground">Source</label>
                  <SourceFilter
                    sources={filterOptions.sources}
                    selected={filters.source}
                    onSelect={(v) => setFilters((f) => ({ ...f, source: v }))}
                  />
                </div>

                <div className="flex gap-2 flex-wrap">
                  <MultiSelectFilter
                    label="Track"
                    options={filterOptions.tracks}
                    selected={filters.tracks}
                    onToggle={(v) => toggleArrayFilter("tracks", v)}
                    searchPlaceholder="Search tracks..."
                  />
                  <MultiSelectFilter
                    label="Event Type"
                    options={filterOptions.eventTypes}
                    selected={filters.eventTypes}
                    onToggle={(v) => toggleArrayFilter("eventTypes", v)}
                    searchPlaceholder="Search event types..."
                  />
                  <MultiSelectFilter
                    label="Venue"
                    options={filterOptions.venues}
                    selected={filters.venues}
                    onToggle={(v) => toggleArrayFilter("venues", v)}
                    searchPlaceholder="Search venues..."
                  />
                  <MultiSelectFilter
                    label="Date"
                    options={filterOptions.dates}
                    selected={filters.dates}
                    onToggle={(v) => toggleArrayFilter("dates", v)}
                    searchPlaceholder="Search dates..."
                  />
                </div>
              </div>
            )}

            {filterOptionsQuery.isLoading && (
              <div className="flex items-center gap-2 py-2">
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Loading filter options...</span>
              </div>
            )}
          </Card>
        )}

        {activeFilterCount > 0 && !filtersOpen && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Filters:</span>
            {filters.source && (
              <Badge
                variant="secondary"
                className="cursor-pointer"
                onClick={() => setFilters((f) => ({ ...f, source: "" }))}
                data-testid="badge-filter-source"
              >
                {filters.source}
                <X className="w-2.5 h-2.5 ml-1" />
              </Badge>
            )}
            {filters.tracks.map((t) => (
              <Badge
                key={`track-${t}`}
                variant="secondary"
                className="cursor-pointer"
                onClick={() => toggleArrayFilter("tracks", t)}
                data-testid={`badge-filter-track-${t.substring(0, 15).replace(/\s/g, "-")}`}
              >
                {t}
                <X className="w-2.5 h-2.5 ml-1" />
              </Badge>
            ))}
            {filters.eventTypes.map((t) => (
              <Badge
                key={`type-${t}`}
                variant="secondary"
                className="cursor-pointer"
                onClick={() => toggleArrayFilter("eventTypes", t)}
                data-testid={`badge-filter-type-${t.substring(0, 15).replace(/\s/g, "-")}`}
              >
                {t}
                <X className="w-2.5 h-2.5 ml-1" />
              </Badge>
            ))}
            {filters.venues.map((v) => (
              <Badge
                key={`venue-${v}`}
                variant="secondary"
                className="cursor-pointer"
                onClick={() => toggleArrayFilter("venues", v)}
                data-testid={`badge-filter-venue-${v.substring(0, 15).replace(/\s/g, "-")}`}
              >
                {v}
                <X className="w-2.5 h-2.5 ml-1" />
              </Badge>
            ))}
            {filters.dates.map((d) => (
              <Badge
                key={`date-${d}`}
                variant="secondary"
                className="cursor-pointer"
                onClick={() => toggleArrayFilter("dates", d)}
                data-testid={`badge-filter-date-${d}`}
              >
                {d}
                <X className="w-2.5 h-2.5 ml-1" />
              </Badge>
            ))}
            <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-filters-inline">
              <X className="w-3 h-3" />
            </Button>
          </div>
        )}

        {hasSearched && (
          <div className="flex gap-4 flex-col lg:flex-row">
            <ResultsColumn
              title="Qdrant"
              subtitle={wasReranked ? "Semantic search + BGE reranked" : "Semantic vector search"}
              isLoading={qdrantMutation.isPending}
              isError={qdrantMutation.isError}
              errorMessage={qdrantMutation.error?.message}
              resultCount={qdrantResults.length}
              testId="column-qdrant-results"
            >
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <Button
                  variant="outline"
                  size="sm"
                  className={`toggle-elevate ${rerankEnabled ? "toggle-elevated" : ""}`}
                  onClick={() => setRerankEnabled(!rerankEnabled)}
                  data-testid="button-toggle-rerank"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 mr-1.5" />
                  Rerank
                </Button>
                {wasReranked && (
                  <Badge variant="secondary">reranked</Badge>
                )}
                {!wasReranked && rerankEnabled && !qdrantMutation.isPending && qdrantResults.length > 0 && (
                  <span className="text-xs text-muted-foreground">rerank unavailable</span>
                )}
              </div>
              {qdrantResults.length > 0 ? (
                <Card>
                  <div className="divide-y">
                    {qdrantResults.map((r) => (
                      <EventRow
                        key={r.event!.eventId}
                        event={r.event!}
                        score={r.score}
                        originalScore={r.originalScore}
                        reranked={wasReranked}
                        onClick={() => handleQdrantClick(r)}
                        testIdPrefix="qdrant"
                      />
                    ))}
                  </div>
                </Card>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No results found.{activeFilterCount > 0 ? " Try adjusting your filters." : ""}
                </p>
              )}
            </ResultsColumn>

            <ResultsColumn
              title="R2 / Cloudflare AI"
              subtitle="AutoRAG document search"
              isLoading={r2Mutation.isPending}
              isError={r2Mutation.isError}
              errorMessage={r2Mutation.error?.message}
              resultCount={r2Results.length}
              testId="column-r2-results"
            >
              {r2Results.length > 0 ? (
                <Card>
                  <div className="divide-y">
                    {r2Results.map((r, i) => (
                      <R2ResultRow
                        key={`${r.type}-${r.filename || i}`}
                        result={r}
                        onClick={() => handleR2Click(r)}
                      />
                    ))}
                  </div>
                </Card>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No results found.
                </p>
              )}
            </ResultsColumn>
          </div>
        )}

        {!hasSearched && !isSearching && (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-muted-foreground">
            <Search className="w-10 h-10 opacity-20" />
            <p className="text-sm">Search for topics, speakers, or event types</p>
            <p className="text-xs">Results from both Qdrant and R2 will appear side by side</p>
            <div className="flex flex-wrap justify-center gap-2 mt-1">
              {["AI and machine learning", "Music showcases", "Film screenings", "Startup pitch"].map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchInput(suggestion);
                    setHasSearched(true);
                    qdrantMutation.mutate({ query: suggestion, appliedFilters: filters, rerank: rerankEnabled });
                    r2Mutation.mutate({ query: suggestion });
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
