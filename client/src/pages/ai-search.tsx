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
  Globe,
  Briefcase,
} from "lucide-react";
import { Link } from "wouter";
import type { SxswEvent } from "@shared/schema";
import { useDialogState, DialogStack, formatVenueDisplay } from "@/components/event-dialogs";

type DocType = "event" | "person" | "company";

interface QdrantResult {
  score: number;
  originalScore?: number;
  docType: DocType;
  event?: SxswEvent | null;
  person?: {
    name: string;
    title: string;
    company: string;
    imageUrl: string;
    bio: string;
    eventCount: number;
    enrichedSummary: string;
    enrichedLocation: string;
    enrichedKeyInterests: string;
  } | null;
  company?: {
    name: string;
    speakerCount: number;
    eventCount: number;
    companySummary: string;
    companyLocation: string;
    companyWebsite: string;
  } | null;
  payload?: any;
}

interface QdrantSearchResponse {
  success: boolean;
  reranked: boolean;
  rerankAvailable: boolean;
  results: QdrantResult[];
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

function PersonRow({ person, score, originalScore, reranked, onClick }: { person: NonNullable<QdrantResult["person"]>; score: number; originalScore?: number; reranked?: boolean; onClick: () => void }) {
  return (
    <div
      className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
      onClick={onClick}
      data-testid={`qdrant-person-${person.name.substring(0, 20).replace(/\s/g, "-")}`}
    >
      {person.imageUrl ? (
        <img src={person.imageUrl} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
      ) : (
        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
          <User className="w-4 h-4 text-muted-foreground" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium truncate block">{person.name}</span>
        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
          {person.title && <span>{person.title}</span>}
          {person.company && (
            <span className="inline-flex items-center gap-0.5">
              <Building2 className="w-3 h-3" />
              {person.company}
            </span>
          )}
          {person.eventCount > 0 && (
            <span>{person.eventCount} event{person.eventCount !== 1 ? "s" : ""}</span>
          )}
          {person.enrichedLocation && (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="w-3 h-3" />
              {person.enrichedLocation}
            </span>
          )}
        </div>
        {person.enrichedSummary && (
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{person.enrichedSummary}</p>
        )}
        {person.enrichedKeyInterests && (
          <div className="flex gap-1 mt-1 flex-wrap">
            {person.enrichedKeyInterests.split(",").slice(0, 4).map((interest) => (
              <Badge key={interest.trim()} variant="outline" className="text-[10px]">
                {interest.trim()}
              </Badge>
            ))}
          </div>
        )}
      </div>
      <MatchBadge score={score} originalScore={originalScore} reranked={reranked} />
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </div>
  );
}

function CompanyRow({ company, score, originalScore, reranked, onClick }: { company: NonNullable<QdrantResult["company"]>; score: number; originalScore?: number; reranked?: boolean; onClick: () => void }) {
  return (
    <div
      className="flex items-center gap-3 p-3 rounded-md hover-elevate cursor-pointer"
      onClick={onClick}
      data-testid={`qdrant-company-${company.name.substring(0, 20).replace(/\s/g, "-")}`}
    >
      <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
        <Building2 className="w-4 h-4 text-muted-foreground" />
      </div>
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium truncate block">{company.name}</span>
        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
          {company.speakerCount > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <Users className="w-3 h-3" />
              {company.speakerCount} speaker{company.speakerCount !== 1 ? "s" : ""}
            </span>
          )}
          {company.eventCount > 0 && (
            <span>{company.eventCount} event{company.eventCount !== 1 ? "s" : ""}</span>
          )}
          {company.companyLocation && (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="w-3 h-3" />
              {company.companyLocation}
            </span>
          )}
          {company.companyWebsite && (
            <span className="inline-flex items-center gap-0.5">
              <Globe className="w-3 h-3" />
              {company.companyWebsite.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            </span>
          )}
        </div>
        {company.companySummary && (
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{company.companySummary}</p>
        )}
      </div>
      <MatchBadge score={score} originalScore={originalScore} reranked={reranked} />
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </div>
  );
}

function FallbackRow({ result }: { result: QdrantResult }) {
  const label = result.payload?.title || result.payload?.person_name || result.payload?.company_name || result.payload?.event_id || "Unknown result";
  const subtitle = result.payload?.searchable_text?.substring(0, 120) || "";
  const icon = result.docType === "person" ? User : result.docType === "company" ? Building2 : Calendar;
  const Icon = icon;

  return (
    <div className="flex items-center gap-3 p-3 rounded-md">
      <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium truncate block">{label}</span>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{subtitle}</p>
        )}
      </div>
      <MatchBadge score={result.score} originalScore={result.originalScore} />
    </div>
  );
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

const DOC_TYPE_OPTIONS: { value: DocType; label: string; icon: typeof Calendar }[] = [
  { value: "event", label: "Events", icon: Calendar },
  { value: "person", label: "Speakers", icon: User },
  { value: "company", label: "Companies", icon: Building2 },
];

export default function AiSearchPage() {
  const [searchInput, setSearchInput] = useState("");
  const [selectedDocTypes, setSelectedDocTypes] = useState<Set<DocType>>(new Set<DocType>(["event"]));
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
    mutationFn: async ({ query, appliedFilters, rerank, docTypes }: { query: string; appliedFilters: QdrantFilters; rerank: boolean; docTypes: DocType[] }) => {
      const body: any = { query, limit: 30, rerank, docTypes };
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

  const toggleDocType = (dt: DocType) => {
    setSelectedDocTypes((prev) => {
      const next = new Set(prev);
      if (next.has(dt)) {
        if (next.size > 1) next.delete(dt);
      } else {
        next.add(dt);
      }
      return next;
    });
  };

  const handleSearch = useCallback(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    setHasSearched(true);
    qdrantMutation.mutate({
      query: trimmed,
      appliedFilters: filters,
      rerank: rerankEnabled,
      docTypes: Array.from(selectedDocTypes),
    });
  }, [searchInput, filters, rerankEnabled, selectedDocTypes, qdrantMutation]);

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

  const results = qdrantMutation.data?.results || [];
  const wasReranked = qdrantMutation.data?.reranked || false;

  const eventResults = results.filter((r) => r.docType === "event");
  const personResults = results.filter((r) => r.docType === "person");
  const companyResults = results.filter((r) => r.docType === "company");

  const handleResultClick = (r: QdrantResult) => {
    if (r.docType === "event" && r.event) {
      dialogState.handleEventClick(r.event);
    } else if (r.docType === "person" && r.person) {
      dialogState.handleSpeakerClick(r.person.name);
    } else if (r.docType === "company" && r.company) {
      dialogState.handleCompanyClick(r.company.name);
    }
  };

  const showEventFilters = selectedDocTypes.has("event");

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-home">
              <ArrowLeft />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-semibold" data-testid="text-page-title">
              AI Search — SXSW 2026
            </h1>
            <p className="text-xs text-muted-foreground">
              Qdrant semantic vector search across events, speakers, and companies
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. AI startups, music industry leaders, education technology..."
              className="flex-1"
              data-testid="input-ai-search"
            />
            {showEventFilters && (
              <Button
                variant="outline"
                size="icon"
                onClick={() => setFiltersOpen(!filtersOpen)}
                className={`shrink-0 toggle-elevate ${activeFilterCount > 0 ? "toggle-elevated" : ""}`}
                data-testid="button-toggle-filters"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </Button>
            )}
            <Button
              onClick={handleSearch}
              disabled={qdrantMutation.isPending || !searchInput.trim()}
              data-testid="button-ai-search"
            >
              {qdrantMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              Search
            </Button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Search in:</span>
            {DOC_TYPE_OPTIONS.map(({ value, label, icon: Icon }) => (
              <Button
                key={value}
                variant="outline"
                size="sm"
                className={`toggle-elevate ${selectedDocTypes.has(value) ? "toggle-elevated" : ""}`}
                onClick={() => toggleDocType(value)}
                data-testid={`button-doctype-${value}`}
              >
                <Icon className="w-3.5 h-3.5 mr-1.5" />
                {label}
              </Button>
            ))}
            <div className="ml-auto flex items-center gap-2">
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
            </div>
          </div>
        </div>

        {filtersOpen && showEventFilters && (
          <Card className="p-3 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-medium flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Event Filters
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

        {qdrantMutation.isPending && (
          <div className="flex items-center justify-center py-12 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Searching Qdrant...</p>
          </div>
        )}

        {qdrantMutation.isError && (
          <Card className="p-4 border-destructive">
            <p className="text-sm text-destructive flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {qdrantMutation.error?.message || "Search failed"}
            </p>
          </Card>
        )}

        {hasSearched && !qdrantMutation.isPending && !qdrantMutation.isError && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="secondary" data-testid="badge-total-results">
                {results.length} result{results.length !== 1 ? "s" : ""}
              </Badge>
              {selectedDocTypes.size > 1 && (
                <>
                  {eventResults.length > 0 && (
                    <Badge variant="outline" className="text-xs">
                      <Calendar className="w-3 h-3 mr-1" />
                      {eventResults.length} events
                    </Badge>
                  )}
                  {personResults.length > 0 && (
                    <Badge variant="outline" className="text-xs">
                      <User className="w-3 h-3 mr-1" />
                      {personResults.length} speakers
                    </Badge>
                  )}
                  {companyResults.length > 0 && (
                    <Badge variant="outline" className="text-xs">
                      <Building2 className="w-3 h-3 mr-1" />
                      {companyResults.length} companies
                    </Badge>
                  )}
                </>
              )}
              {!wasReranked && rerankEnabled && results.length > 0 && (
                <span className="text-xs text-muted-foreground ml-auto">rerank unavailable</span>
              )}
            </div>

            {results.length > 0 ? (
              <Card>
                <div className="divide-y">
                  {results.map((r, i) => {
                    if (r.docType === "event" && r.event) {
                      return (
                        <EventRow
                          key={`event-${r.event.eventId}-${i}`}
                          event={r.event}
                          score={r.score}
                          originalScore={r.originalScore}
                          reranked={wasReranked}
                          onClick={() => handleResultClick(r)}
                          testIdPrefix="qdrant"
                        />
                      );
                    }
                    if (r.docType === "person" && r.person) {
                      return (
                        <PersonRow
                          key={`person-${r.person.name}-${i}`}
                          person={r.person}
                          score={r.score}
                          originalScore={r.originalScore}
                          reranked={wasReranked}
                          onClick={() => handleResultClick(r)}
                        />
                      );
                    }
                    if (r.docType === "company" && r.company) {
                      return (
                        <CompanyRow
                          key={`company-${r.company.name}-${i}`}
                          company={r.company}
                          score={r.score}
                          originalScore={r.originalScore}
                          reranked={wasReranked}
                          onClick={() => handleResultClick(r)}
                        />
                      );
                    }
                    return <FallbackRow key={`fallback-${i}`} result={r} />;
                  })}
                </div>
              </Card>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">
                No results found.{activeFilterCount > 0 ? " Try adjusting your filters." : ""}
              </p>
            )}
          </div>
        )}

        {!hasSearched && !qdrantMutation.isPending && (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
            <Search className="w-10 h-10 opacity-20" />
            <p className="text-sm">Search for topics, speakers, companies, or event types</p>
            <p className="text-xs">
              Searching {Array.from(selectedDocTypes).map((dt) => DOC_TYPE_OPTIONS.find((o) => o.value === dt)?.label).join(", ")}
            </p>
            <div className="flex flex-wrap justify-center gap-2 mt-2">
              {["AI and machine learning", "Music industry leaders", "Education technology", "Startup founders"].map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchInput(suggestion);
                    setHasSearched(true);
                    qdrantMutation.mutate({
                      query: suggestion,
                      appliedFilters: filters,
                      rerank: rerankEnabled,
                      docTypes: Array.from(selectedDocTypes),
                    });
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
