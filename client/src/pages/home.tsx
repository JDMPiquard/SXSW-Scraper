import { useState, useCallback, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Search,
  Calendar,
  MapPin,
  Clock,
  Users,
  Loader2,
  Heart,
  Sparkles,
  X,
  Filter,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Tag,
} from "lucide-react";
import { Link } from "wouter";
import type { SxswEvent } from "@shared/schema";
import { useDialogState, DialogStack, formatVenueDisplay } from "@/components/event-dialogs";

interface SearchFilters {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
}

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

interface PaginatedEventsResponse {
  events: SxswEvent[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const INITIAL_MAX = 20;
const LOAD_MORE_INCREMENT = 20;
const FAVORITES_KEY = "sxsw-favorites";
const EVENTS_PER_PAGE = 20;

function useFavorites() {
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(FAVORITES_KEY);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  const toggle = useCallback((eventId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) {
        next.delete(eventId);
      } else {
        next.add(eventId);
      }
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  const isFavorite = useCallback((eventId: string) => favorites.has(eventId), [favorites]);

  return { favorites, toggle, isFavorite };
}

function EventCard({
  event,
  isFavorite,
  onToggleFavorite,
  onEventClick,
  onVenueClick,
}: {
  event: SxswEvent;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onEventClick: () => void;
  onVenueClick: () => void;
}) {
  const venueDisplay = formatVenueDisplay(event);

  return (
    <Card
      className="p-4 hover-elevate cursor-pointer group"
      onClick={onEventClick}
      data-testid={`card-event-${event.eventId}`}
    >
      <div className="space-y-2.5">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold leading-snug" data-testid={`text-event-title-${event.eventId}`}>
                {event.title}
              </h3>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            className="shrink-0 mt-0.5"
            data-testid={`button-favorite-${event.eventId}`}
          >
            <Heart
              className={`w-4 h-4 transition-colors ${
                isFavorite
                  ? "fill-red-500 text-red-500"
                  : "text-muted-foreground"
              }`}
              style={{ visibility: "visible" }}
            />
          </button>
        </div>

        {event.description && (
          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
            {event.description}
          </p>
        )}

        <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
          {event.date && (
            <span className="flex items-center gap-1" data-testid={`text-event-date-${event.eventId}`}>
              <Calendar className="w-3 h-3 shrink-0" />
              {event.date}
            </span>
          )}
          {event.startTime && (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3 shrink-0" />
              {event.startTime}
              {event.endTime && ` - ${event.endTime}`}
            </span>
          )}
          {venueDisplay && (
            <button
              className="flex items-center gap-1 underline-offset-2 underline decoration-muted-foreground/40"
              onClick={(e) => {
                e.stopPropagation();
                onVenueClick();
              }}
              data-testid={`button-venue-${event.eventId}`}
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[160px]">{venueDisplay}</span>
            </button>
          )}
          {event.speakers && event.speakers.length > 0 && (
            <span className="flex items-center gap-1">
              <Users className="w-3 h-3 shrink-0" />
              {event.speakers.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {event.eventType && (
            <Badge variant="secondary" className="text-xs">
              {event.eventType}
            </Badge>
          )}
          {event.source === "UNOFFICIAL" && (
            <Badge variant="outline" className="text-xs">
              Unofficial
            </Badge>
          )}
          {event.tracks && event.tracks.slice(0, 2).map((track) => (
            <Badge key={track} variant="outline" className="text-xs">
              {track}
            </Badge>
          ))}
          {event.tracks && event.tracks.length > 2 && (
            <span className="text-xs text-muted-foreground">+{event.tracks.length - 2}</span>
          )}
        </div>
      </div>
    </Card>
  );
}

function CalendarView({
  events,
  isFavorite,
  onToggleFavorite,
  onEventClick,
  onVenueClick,
}: {
  events: SxswEvent[];
  isFavorite: (id: string) => boolean;
  onToggleFavorite: (id: string) => void;
  onEventClick: (event: SxswEvent) => void;
  onVenueClick: (event: SxswEvent) => void;
}) {
  const eventsByDate = useMemo(() => {
    const groups: Record<string, SxswEvent[]> = {};
    events.forEach((e) => {
      const day = e.date || "TBD";
      if (!groups[day]) groups[day] = [];
      groups[day].push(e);
    });
    Object.values(groups).forEach((dayEvents) => {
      dayEvents.sort((a, b) => {
        const timeA = a.startTime || "";
        const timeB = b.startTime || "";
        return timeA.localeCompare(timeB);
      });
    });
    const sortedEntries = Object.entries(groups).sort(([a], [b]) => {
      if (a === "TBD") return 1;
      if (b === "TBD") return -1;
      return a.localeCompare(b);
    });
    return sortedEntries;
  }, [events]);

  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
        <Heart className="w-10 h-10 opacity-20" />
        <p className="text-sm">No saved events yet</p>
        <p className="text-xs max-w-xs text-center">
          Tap the heart on any event to save it here and see it in your calendar view.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {eventsByDate.map(([date, dayEvents]) => (
        <div key={date}>
          <div className="flex items-center gap-2 mb-3 sticky top-0 bg-background z-[999] py-1">
            <Calendar className="w-4 h-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">{date}</h3>
            <span className="text-xs text-muted-foreground">
              ({dayEvents.length} event{dayEvents.length !== 1 ? "s" : ""})
            </span>
          </div>
          <div className="space-y-2 pl-6 border-l-2 border-border">
            {dayEvents.map((event) => (
              <div
                key={event.id}
                className="flex items-start gap-3 p-3 rounded-md hover-elevate cursor-pointer"
                onClick={() => onEventClick(event)}
                data-testid={`calendar-event-${event.eventId}`}
              >
                <div className="text-xs text-muted-foreground w-20 shrink-0 tabular-nums pt-0.5">
                  {event.startTime || "TBD"}
                  {event.endTime && (
                    <>
                      <br />
                      {event.endTime}
                    </>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium leading-snug">{event.title}</p>
                  <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                    {formatVenueDisplay(event) && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        <span className="truncate max-w-[200px]">{formatVenueDisplay(event)}</span>
                      </span>
                    )}
                    {event.eventType && (
                      <Badge variant="secondary" className="text-xs">
                        {event.eventType}
                      </Badge>
                    )}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(event.eventId);
                  }}
                  className="shrink-0"
                  data-testid={`button-calendar-fav-${event.eventId}`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      isFavorite(event.eventId)
                        ? "fill-red-500 text-red-500"
                        : "text-muted-foreground"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const emptyFilters: SearchFilters = { startDate: "", endDate: "", startTime: "", endTime: "" };

export default function Home() {
  const [searchInput, setSearchInput] = useState("");
  const [activeTab, setActiveTab] = useState("explore");
  const [filterTrack, setFilterTrack] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string | null>(null);
  const [filterSource, setFilterSource] = useState<string | null>(null);
  const [dateFilters, setDateFilters] = useState<SearchFilters>(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [aiResults, setAiResults] = useState<EnrichedResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [currentMax, setCurrentMax] = useState(INITIAL_MAX);
  const [lastQuery, setLastQuery] = useState("");
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [eventsPage, setEventsPage] = useState(1);
  const dialogState = useDialogState();
  const { favorites, toggle, isFavorite } = useFavorites();

  const sourceParam = filterSource === "official" ? "SXSW" : filterSource === "unofficial" ? "UNOFFICIAL" : undefined;

  const eventsQuery = useQuery<PaginatedEventsResponse>({
    queryKey: ["/api/events", { page: eventsPage, limit: EVENTS_PER_PAGE, track: filterTrack, eventType: filterType, source: sourceParam, startDate: dateFilters.startDate || undefined, endDate: dateFilters.endDate || undefined }],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(eventsPage));
      params.set("limit", String(EVENTS_PER_PAGE));
      if (filterTrack) params.set("track", filterTrack);
      if (filterType) params.set("eventType", filterType);
      if (sourceParam) params.set("source", sourceParam);
      if (dateFilters.startDate) params.set("startDate", dateFilters.startDate);
      if (dateFilters.endDate) params.set("endDate", dateFilters.endDate);
      const res = await fetch(`/api/events?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch events");
      return res.json();
    },
  });

  const favoriteIds = useMemo(() => Array.from(favorites), [favorites]);

  const favoritesQuery = useQuery<SxswEvent[]>({
    queryKey: ["/api/events/batch", favoriteIds],
    queryFn: async () => {
      if (favoriteIds.length === 0) return [];
      const res = await apiRequest("POST", "/api/events/batch", { eventIds: favoriteIds });
      return res.json();
    },
    enabled: favoriteIds.length > 0,
  });

  const tracksQuery = useQuery<{ track: string; eventCount: number }[]>({
    queryKey: ["/api/tracks"],
  });

  const eventTypesQuery = useQuery<{ eventType: string; eventCount: number }[]>({
    queryKey: ["/api/event-types"],
  });

  const searchMutation = useMutation({
    mutationFn: async ({ query, maxResults }: { query: string; maxResults: number }) => {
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
        setAiResults((prev) => {
          const seen = new Set(prev.map((r) => `${r.type}-${r.data?.eventId || r.data?.speaker?.name || r.data?.company || r.filename}`));
          return [...prev, ...incoming.filter((r) => !seen.has(`${r.type}-${r.data?.eventId || r.data?.speaker?.name || r.data?.company || r.filename}`))];
        });
      } else {
        setAiResults(incoming);
      }
      setIsLoadingMore(false);
    },
    onError: () => setIsLoadingMore(false),
  });

  const handleSearch = useCallback(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) return;
    setLastQuery(trimmed);
    setCurrentMax(INITIAL_MAX);
    setIsLoadingMore(false);
    setHasSearched(true);
    searchMutation.mutate({ query: trimmed, maxResults: INITIAL_MAX });
  }, [searchInput, searchMutation, dateFilters]);

  const handleLoadMore = () => {
    const newMax = currentMax + LOAD_MORE_INCREMENT;
    setCurrentMax(newMax);
    setIsLoadingMore(true);
    searchMutation.mutate({ query: lastQuery, maxResults: newMax });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  const paginatedData = eventsQuery.data;
  const events = paginatedData?.events || [];
  const totalEvents = paginatedData?.total || 0;
  const totalPages = paginatedData?.totalPages || 1;
  const tracks = tracksQuery.data || [];
  const eventTypes = eventTypesQuery.data || [];

  const favoriteEvents = favoritesQuery.data || [];

  const aiEventResults = useMemo(() => {
    return aiResults.filter((r) => r.type === "event" && r.data).map((r) => r.data as SxswEvent);
  }, [aiResults]);

  const showAiResults = hasSearched && searchInput.trim().length > 0;
  const displayEvents = showAiResults ? aiEventResults : events;

  const hasActiveFilters = filterTrack || filterType || filterSource || dateFilters.startDate || dateFilters.endDate;

  const clearAllFilters = () => {
    setFilterTrack(null);
    setFilterType(null);
    setFilterSource(null);
    setDateFilters(emptyFilters);
    setEventsPage(1);
  };

  const clearSearch = () => {
    setSearchInput("");
    setHasSearched(false);
    setAiResults([]);
    setLastQuery("");
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b sticky top-0 z-50 bg-background">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-4 h-14">
            <h1 className="text-lg font-semibold tracking-tight" data-testid="text-site-title">
              SXSW 2026
            </h1>
            <Button variant="ghost" size="sm" asChild data-testid="button-admin">
              <Link href="/admin">Admin</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
        <div className="mb-8">
          <h2 className="text-2xl font-semibold tracking-tight mb-1" data-testid="text-hero-title">
            Discover SXSW Events
          </h2>
          <p className="text-sm text-muted-foreground">
            Search with AI, browse by category, and save your favorites.
          </p>
        </div>

        <div className="flex gap-2 mb-4">
          <div className="relative flex-1">
            <Sparkles className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything... e.g. AI panels, music showcases, startup pitches"
              className="pl-9 pr-9"
              data-testid="input-search"
            />
            {searchInput && (
              <button
                onClick={clearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2"
                data-testid="button-clear-search"
              >
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            )}
          </div>
          <Button
            onClick={handleSearch}
            disabled={searchMutation.isPending || !searchInput.trim()}
            data-testid="button-search"
          >
            {searchMutation.isPending && !isLoadingMore ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => setFiltersOpen(!filtersOpen)}
            className={`shrink-0 toggle-elevate ${hasActiveFilters ? "toggle-elevated" : ""}`}
            data-testid="button-toggle-filters"
          >
            <Filter className="w-4 h-4" />
          </Button>
        </div>

        {filtersOpen && (
          <Card className="p-4 mb-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-medium">Filters</span>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearAllFilters} data-testid="button-clear-all-filters">
                  <X className="w-3 h-3 mr-1" />
                  Clear all
                </Button>
              )}
            </div>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">Source</label>
              <div className="flex items-center gap-1 flex-wrap">
                <Button
                  size="sm"
                  variant={filterSource === null ? "default" : "outline"}
                  onClick={() => { setFilterSource(null); setEventsPage(1); }}
                  data-testid="button-filter-all"
                >
                  All
                </Button>
                <Button
                  size="sm"
                  variant={filterSource === "official" ? "default" : "outline"}
                  onClick={() => { setFilterSource("official"); setEventsPage(1); }}
                  data-testid="button-filter-official"
                >
                  Official
                </Button>
                <Button
                  size="sm"
                  variant={filterSource === "unofficial" ? "default" : "outline"}
                  onClick={() => { setFilterSource("unofficial"); setEventsPage(1); }}
                  data-testid="button-filter-unofficial"
                >
                  Unofficial
                </Button>
              </div>
            </div>

            {tracks.length > 0 && (
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Track</label>
                <div className="flex items-center gap-1 flex-wrap">
                  <Button
                    size="sm"
                    variant={filterTrack === null ? "default" : "outline"}
                    onClick={() => { setFilterTrack(null); setEventsPage(1); }}
                    data-testid="button-track-all"
                  >
                    All
                  </Button>
                  {tracks.slice(0, 12).map((t) => (
                    <Button
                      key={t.track}
                      size="sm"
                      variant={filterTrack === t.track ? "default" : "outline"}
                      onClick={() => { setFilterTrack(filterTrack === t.track ? null : t.track); setEventsPage(1); }}
                      data-testid={`button-track-${t.track}`}
                    >
                      {t.track}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {eventTypes.length > 0 && (
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Event Type</label>
                <div className="flex items-center gap-1 flex-wrap">
                  <Button
                    size="sm"
                    variant={filterType === null ? "default" : "outline"}
                    onClick={() => { setFilterType(null); setEventsPage(1); }}
                    data-testid="button-type-all"
                  >
                    All
                  </Button>
                  {eventTypes.slice(0, 10).map((t) => (
                    <Button
                      key={t.eventType}
                      size="sm"
                      variant={filterType === t.eventType ? "default" : "outline"}
                      onClick={() => { setFilterType(filterType === t.eventType ? null : t.eventType); setEventsPage(1); }}
                      data-testid={`button-type-${t.eventType}`}
                    >
                      {t.eventType}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Start Date</label>
                <Input
                  type="date"
                  value={dateFilters.startDate}
                  onChange={(e) => { setDateFilters((f) => ({ ...f, startDate: e.target.value })); setEventsPage(1); }}
                  data-testid="input-filter-start-date"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">End Date</label>
                <Input
                  type="date"
                  value={dateFilters.endDate}
                  onChange={(e) => { setDateFilters((f) => ({ ...f, endDate: e.target.value })); setEventsPage(1); }}
                  data-testid="input-filter-end-date"
                />
              </div>
            </div>
          </Card>
        )}

        {hasActiveFilters && !filtersOpen && (
          <div className="flex items-center gap-1.5 mb-4 flex-wrap">
            <span className="text-xs text-muted-foreground mr-1">Filters:</span>
            {filterSource && (
              <Badge variant="secondary" className="gap-1">
                {filterSource}
                <button onClick={() => { setFilterSource(null); setEventsPage(1); }} data-testid="button-remove-source-filter">
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            )}
            {filterTrack && (
              <Badge variant="secondary" className="gap-1">
                <Tag className="w-3 h-3" />
                {filterTrack}
                <button onClick={() => { setFilterTrack(null); setEventsPage(1); }} data-testid="button-remove-track-filter">
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            )}
            {filterType && (
              <Badge variant="secondary" className="gap-1">
                {filterType}
                <button onClick={() => { setFilterType(null); setEventsPage(1); }} data-testid="button-remove-type-filter">
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            )}
            {dateFilters.startDate && (
              <Badge variant="secondary">From {dateFilters.startDate}</Badge>
            )}
            {dateFilters.endDate && (
              <Badge variant="secondary">Until {dateFilters.endDate}</Badge>
            )}
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-4" data-testid="tabs-navigation">
            <TabsTrigger value="explore" data-testid="tab-explore">
              <Search className="w-3.5 h-3.5 mr-1.5" />
              Explore
            </TabsTrigger>
            <TabsTrigger value="saved" data-testid="tab-saved">
              <Heart className="w-3.5 h-3.5 mr-1.5" />
              Saved
              {favoriteIds.length > 0 && (
                <span className="ml-1.5 text-xs tabular-nums">({favoriteIds.length})</span>
              )}
            </TabsTrigger>
            <TabsTrigger value="calendar" data-testid="tab-calendar">
              <Calendar className="w-3.5 h-3.5 mr-1.5" />
              Calendar
            </TabsTrigger>
          </TabsList>

          <TabsContent value="explore">
            {searchMutation.isPending && !isLoadingMore && (
              <div className="flex flex-col items-center justify-center py-12 gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Searching with AI...</p>
              </div>
            )}

            {searchMutation.isError && (
              <Card className="p-4 mb-4 border-destructive">
                <p className="text-sm text-destructive" data-testid="text-search-error">
                  Search failed. Please try again.
                </p>
              </Card>
            )}

            {!searchMutation.isPending && !eventsQuery.isLoading && (
              <>
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <p className="text-sm text-muted-foreground" data-testid="text-results-count">
                    {showAiResults
                      ? `${displayEvents.length} AI result${displayEvents.length !== 1 ? "s" : ""}`
                      : `${totalEvents} event${totalEvents !== 1 ? "s" : ""}${totalPages > 1 ? ` \u00b7 Page ${eventsPage} of ${totalPages}` : ""}`}
                  </p>
                  {showAiResults && (
                    <Button variant="ghost" size="sm" onClick={clearSearch} data-testid="button-clear-ai-results">
                      <X className="w-3 h-3 mr-1" />
                      Clear search
                    </Button>
                  )}
                </div>

                {displayEvents.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
                    <Search className="w-10 h-10 opacity-20" />
                    <p className="text-sm">
                      {showAiResults
                        ? "No results found. Try a different search."
                        : totalEvents === 0 && !hasActiveFilters
                        ? "No events loaded yet. Check back soon!"
                        : "No events match your filters."}
                    </p>
                    {!showAiResults && !hasSearched && (
                      <div className="flex flex-wrap justify-center gap-2 mt-2">
                        {["AI and machine learning", "Music showcases", "Film screenings", "Startup pitch"].map((suggestion) => (
                          <Button
                            key={suggestion}
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSearchInput(suggestion);
                              setLastQuery(suggestion);
                              setCurrentMax(INITIAL_MAX);
                              setHasSearched(true);
                              searchMutation.mutate({ query: suggestion, maxResults: INITIAL_MAX });
                            }}
                            data-testid={`button-suggestion-${suggestion.substring(0, 15).replace(/\s/g, "-")}`}
                          >
                            {suggestion}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {displayEvents.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        isFavorite={isFavorite(event.eventId)}
                        onToggleFavorite={() => toggle(event.eventId)}
                        onEventClick={() => dialogState.handleEventClick(event)}
                        onVenueClick={() => dialogState.handleVenueClick(event)}
                      />
                    ))}
                  </div>
                )}

                {showAiResults && aiEventResults.length > 0 && (
                  <div className="flex justify-center pt-4">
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
                      {isLoadingMore && searchMutation.isPending ? "Loading..." : "Load more"}
                    </Button>
                  </div>
                )}

                {!showAiResults && totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 pt-6">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEventsPage((p) => Math.max(1, p - 1))}
                      disabled={eventsPage <= 1 || eventsQuery.isFetching}
                      data-testid="button-prev-page"
                    >
                      <ChevronLeft className="w-4 h-4 mr-1" />
                      Previous
                    </Button>
                    <span className="text-sm text-muted-foreground tabular-nums" data-testid="text-page-info">
                      {eventsPage} / {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEventsPage((p) => Math.min(totalPages, p + 1))}
                      disabled={eventsPage >= totalPages || eventsQuery.isFetching}
                      data-testid="button-next-page"
                    >
                      Next
                      <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                  </div>
                )}
              </>
            )}

            {eventsQuery.isLoading && !searchMutation.isPending && (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            )}
          </TabsContent>

          <TabsContent value="saved">
            {favoriteEvents.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
                <Heart className="w-10 h-10 opacity-20" />
                <p className="text-sm">No saved events yet</p>
                <p className="text-xs max-w-xs text-center">
                  Tap the heart on any event to save it for later.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {favoriteEvents.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    isFavorite={true}
                    onToggleFavorite={() => toggle(event.eventId)}
                    onEventClick={() => dialogState.handleEventClick(event)}
                    onVenueClick={() => dialogState.handleVenueClick(event)}
                  />
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="calendar">
            <CalendarView
              events={favoriteEvents}
              isFavorite={isFavorite}
              onToggleFavorite={toggle}
              onEventClick={dialogState.handleEventClick}
              onVenueClick={dialogState.handleVenueClick}
            />
          </TabsContent>
        </Tabs>
      </main>

      <DialogStack state={dialogState} />
    </div>
  );
}
