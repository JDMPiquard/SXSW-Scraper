import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import {
  Play,
  Upload,
  Download,
  Search,
  Calendar,
  MapPin,
  Users,
  Tag,
  Clock,
  Database,
  Cloud,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ChevronRight,
  ChevronLeft,
  X,
  Sparkles,
  Building2,
  Globe,
  Zap,
  FileUp,
  RefreshCw,
  Square,
} from "lucide-react";
import type { SxswEvent, ScrapeJob } from "@shared/schema";
import { useState, useEffect, useRef } from "react";
import { Link } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatVenueDisplay, useDialogState, DialogStack } from "@/components/event-dialogs";

function StatCard({
  label,
  value,
  icon: Icon,
  accent,
  onClick,
  subtitle,
}: {
  label: string;
  value: string | number;
  icon: typeof Database;
  accent?: string;
  onClick?: () => void;
  subtitle?: string;
}) {
  return (
    <Card
      className={`p-4 ${onClick ? "cursor-pointer hover-elevate" : ""}`}
      onClick={onClick}
      data-testid={`stat-card-${label.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <div className="flex items-center gap-3 flex-wrap">
        <div
          className={`flex items-center justify-center w-10 h-10 rounded-md ${accent || "bg-muted"}`}
        >
          <Icon className="w-5 h-5 text-primary-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl font-semibold tabular-nums">{value}</p>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-0.5" data-testid="text-r2-sync-subtitle">{subtitle}</p>
          )}
        </div>
        {onClick && (
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        )}
      </div>
    </Card>
  );
}

type BrowseType = "presenters" | "companies" | "tracks" | "eventTypes" | null;

function BrowseDialog({
  browseType,
  open,
  onOpenChange,
  onSpeakerClick,
  onCompanyClick,
  onTrackClick,
  onEventTypeClick,
}: {
  browseType: BrowseType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSpeakerClick: (name: string) => void;
  onCompanyClick: (name: string) => void;
  onTrackClick: (track: string) => void;
  onEventTypeClick: (eventType: string) => void;
}) {
  const [search, setSearch] = useState("");

  const presentersQuery = useQuery<{ name: string; title?: string; company?: string; imageUrl?: string; eventCount: number }[]>({
    queryKey: ["/api/presenters"],
    enabled: browseType === "presenters",
  });

  const companiesQuery = useQuery<{ company: string; speakerCount: number; eventCount: number }[]>({
    queryKey: ["/api/companies"],
    enabled: browseType === "companies",
  });

  const tracksQuery = useQuery<{ track: string; eventCount: number }[]>({
    queryKey: ["/api/tracks"],
    enabled: browseType === "tracks",
  });

  const eventTypesQuery = useQuery<{ eventType: string; eventCount: number }[]>({
    queryKey: ["/api/event-types"],
    enabled: browseType === "eventTypes",
  });

  const titles: Record<string, string> = {
    presenters: "Presenters",
    companies: "Companies",
    tracks: "Tracks",
    eventTypes: "Event Types",
  };

  const isLoading = browseType === "presenters" ? presentersQuery.isLoading
    : browseType === "companies" ? companiesQuery.isLoading
    : browseType === "tracks" ? tracksQuery.isLoading
    : browseType === "eventTypes" ? eventTypesQuery.isLoading
    : false;

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      );
    }

    const lowerSearch = search.toLowerCase();

    if (browseType === "presenters") {
      const items = (presentersQuery.data || []).filter(p =>
        p.name.toLowerCase().includes(lowerSearch) ||
        (p.company && p.company.toLowerCase().includes(lowerSearch)) ||
        (p.title && p.title.toLowerCase().includes(lowerSearch))
      );
      return (
        <div className="space-y-1">
          {items.map((p) => (
            <button
              key={p.name}
              onClick={() => { onOpenChange(false); onSpeakerClick(p.name); }}
              className="w-full text-left px-3 py-2 rounded-md hover-elevate flex items-center gap-3"
              data-testid={`browse-presenter-${p.name}`}
            >
              {p.imageUrl ? (
                <img src={p.imageUrl} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                  <Users className="w-4 h-4 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{p.name}</p>
                {(p.title || p.company) && (
                  <p className="text-xs text-muted-foreground truncate">
                    {[p.title, p.company].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <Badge variant="secondary" className="flex-shrink-0">
                {p.eventCount} {p.eventCount === 1 ? "event" : "events"}
              </Badge>
            </button>
          ))}
          {items.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No presenters found</p>
          )}
        </div>
      );
    }

    if (browseType === "companies") {
      const items = (companiesQuery.data || []).filter(c =>
        c.company.toLowerCase().includes(lowerSearch)
      );
      return (
        <div className="space-y-1">
          {items.map((c) => (
            <button
              key={c.company}
              onClick={() => { onOpenChange(false); onCompanyClick(c.company); }}
              className="w-full text-left px-3 py-2 rounded-md hover-elevate flex items-center gap-3"
              data-testid={`browse-company-${c.company}`}
            >
              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                <Building2 className="w-4 h-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{c.company}</p>
                <p className="text-xs text-muted-foreground">
                  {c.speakerCount} {c.speakerCount === 1 ? "person" : "people"}
                </p>
              </div>
              <Badge variant="secondary" className="flex-shrink-0">
                {c.eventCount} {c.eventCount === 1 ? "event" : "events"}
              </Badge>
            </button>
          ))}
          {items.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No companies found</p>
          )}
        </div>
      );
    }

    if (browseType === "tracks") {
      const items = (tracksQuery.data || []).filter(t =>
        t.track.toLowerCase().includes(lowerSearch)
      );
      return (
        <div className="space-y-1">
          {items.map((t) => (
            <button
              key={t.track}
              onClick={() => { onOpenChange(false); onTrackClick(t.track); }}
              className="w-full text-left px-3 py-2 rounded-md hover-elevate flex items-center gap-3"
              data-testid={`browse-track-${t.track}`}
            >
              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                <Tag className="w-4 h-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{t.track}</p>
              </div>
              <Badge variant="secondary" className="flex-shrink-0">
                {t.eventCount} {t.eventCount === 1 ? "event" : "events"}
              </Badge>
            </button>
          ))}
          {items.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No tracks found</p>
          )}
        </div>
      );
    }

    if (browseType === "eventTypes") {
      const items = (eventTypesQuery.data || []).filter(t =>
        t.eventType.toLowerCase().includes(lowerSearch)
      );
      return (
        <div className="space-y-1">
          {items.map((t) => (
            <button
              key={t.eventType}
              onClick={() => { onOpenChange(false); onEventTypeClick(t.eventType); }}
              className="w-full text-left px-3 py-2 rounded-md hover-elevate flex items-center gap-3"
              data-testid={`browse-event-type-${t.eventType}`}
            >
              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                <Calendar className="w-4 h-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{t.eventType}</p>
              </div>
              <Badge variant="secondary" className="flex-shrink-0">
                {t.eventCount} {t.eventCount === 1 ? "event" : "events"}
              </Badge>
            </button>
          ))}
          {items.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No event types found</p>
          )}
        </div>
      );
    }

    return null;
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setSearch(""); }}>
      <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle data-testid="browse-dialog-title">
            {browseType ? titles[browseType] : "Browse"}
          </DialogTitle>
        </DialogHeader>
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={`Search ${browseType ? titles[browseType].toLowerCase() : ""}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            data-testid="browse-search-input"
          />
        </div>
        <ScrollArea className="flex-1 -mx-2 px-2" style={{ maxHeight: "60vh" }}>
          {renderContent()}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

interface PaginatedEventsResponse {
  events: SxswEvent[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const DASHBOARD_PAGE_SIZE = 50;

export default function Dashboard() {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTrack, setFilterTrack] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string | null>(null);
  const [filterSource, setFilterSource] = useState<string | null>(null);
  const [eventsPage, setEventsPage] = useState(1);
  const dialogState = useDialogState();

  const [qdrantQuery, setQdrantQuery] = useState("");
  const [qdrantResultLimit, setQdrantResultLimit] = useState(10);
  const qdrantSearchMutation = useMutation({
    mutationFn: async (query: string) => {
      const res = await apiRequest("POST", "/api/qdrant/search", {
        query,
        limit: qdrantResultLimit,
      });
      return (await res.json()) as {
        success: boolean;
        results: { score: number; event: SxswEvent | null; payload?: any }[];
      };
    },
    onError: (err: Error) => {
      toast({ title: "Qdrant Search Error", description: err.message, variant: "destructive" });
    },
  });

  const sourceParam = filterSource === "official" ? "SXSW" : filterSource === "unofficial" ? "UNOFFICIAL" : undefined;

  const eventsQuery = useQuery<PaginatedEventsResponse>({
    queryKey: ["/api/events", { page: eventsPage, limit: DASHBOARD_PAGE_SIZE, search: searchQuery || undefined, track: filterTrack, eventType: filterType, source: sourceParam }],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(eventsPage));
      params.set("limit", String(DASHBOARD_PAGE_SIZE));
      if (searchQuery) params.set("search", searchQuery);
      if (filterTrack) params.set("track", filterTrack);
      if (filterType) params.set("eventType", filterType);
      if (sourceParam) params.set("source", sourceParam);
      const res = await fetch(`/api/events?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch events");
      return res.json();
    },
    refetchInterval: 10000,
  });

  const statsQuery = useQuery<{
    totalEvents: number;
    uploadedEvents: number;
    qdrantUploadedEvents: number;
    uniqueTracks: number;
    uniqueTypes: number;
    uniquePresenters: number;
    uniqueCompanies: number;
    enrichedPresenters: number;
    enrichedCompanies: number;
  }>({
    queryKey: ["/api/stats"],
    refetchInterval: 5000,
  });

  const r2StatusQuery = useQuery<{
    configured: boolean;
    lastSync: {
      events: { uploaded: number; errors: number };
      people: { uploaded: number; errors: number };
      companies: { uploaded: number; errors: number };
      syncedAt: string;
    } | null;
  }>({
    queryKey: ["/api/r2/status"],
    refetchInterval: 10000,
  });

  const qdrantStatusQuery = useQuery<{
    configured: boolean;
    urlConfigured: boolean;
    hasApiKey: boolean;
    hasOpenAiKey: boolean;
    collectionInfo: any;
    qdrantUploadedCount: number;
    lastSync: {
      uploaded: number;
      errors: number;
      total: number;
      syncedAt: string;
    } | null;
  }>({
    queryKey: ["/api/qdrant/status"],
    refetchInterval: 10000,
  });

  const qdrantDocTypeCountsQuery = useQuery<{
    configured: boolean;
    counts: {
      total: number;
      events: number;
      people: number;
      companies: number;
    } | null;
  }>({
    queryKey: ["/api/qdrant/doc-type-counts"],
    refetchInterval: 15000,
  });

  const [browseOpen, setBrowseOpen] = useState(false);
  const [browseType, setBrowseType] = useState<BrowseType>(null);

  const jobQuery = useQuery<ScrapeJob | null>({
    queryKey: ["/api/scrape/status"],
    refetchInterval: 2000,
  });

  const scrapeMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/scrape/start"),
    onSuccess: () => {
      toast({ title: "Scraping started", description: "Fetching SXSW events..." });
      queryClient.invalidateQueries({ queryKey: ["/api/scrape/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const unofficialScrapeMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/scrape/start", { source: "UNOFFICIAL" }),
    onSuccess: () => {
      toast({ title: "Unofficial scraping started", description: "Fetching unofficial SXSW events from rsvpatx.com..." });
      queryClient.invalidateQueries({ queryKey: ["/api/scrape/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const cancelScrapeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/scrape/cancel");
      return (await res.json()) as { message: string };
    },
    onSuccess: (data) => {
      toast({ title: "Scraping stopped", description: data.message });
      queryClient.invalidateQueries({ queryKey: ["/api/scrape/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const cancelUnofficialScrapeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/scrape/cancel-unofficial");
      return (await res.json()) as { message: string };
    },
    onSuccess: (data) => {
      toast({ title: "Unofficial scraping stopped", description: data.message });
      queryClient.invalidateQueries({ queryKey: ["/api/scrape/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [enrichModalOpen, setEnrichModalOpen] = useState(false);
  const [enrichTypes, setEnrichTypes] = useState<Set<string>>(new Set(["speakers", "companies"]));

  const enrichStatusQuery = useQuery<{
    running: boolean;
    phase: "idle" | "scanning" | "speakers" | "companies" | "complete" | "error";
    speakersEnriched: number;
    companiesEnriched: number;
    totalSpeakers: number;
    totalCompanies: number;
    errors: number;
    types: string[];
    currentItem: string | null;
    startedAt: string | null;
    completedAt: string | null;
    lastError: string | null;
    errorDetails: { item: string; type: string; error: string; timestamp: string }[];
    perplexityCallsMade: number;
    perplexityCallsSucceeded: number;
    perplexityCallsFailed: number;
    message: string | null;
  }>({
    queryKey: ["/api/enrich/status"],
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data?.running) return 1500;
      if (data?.phase === "complete" || data?.phase === "error") return 5000;
      return 10000;
    },
  });

  const enrichStatus = enrichStatusQuery.data;
  const enrichmentVisible = enrichStatus && (enrichStatus.running || enrichStatus.phase === "complete" || enrichStatus.phase === "error");

  useEffect(() => {
    if (enrichStatus?.phase === "complete" || enrichStatus?.phase === "error") {
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
    }
  }, [enrichStatus?.phase]);

  const enrichMutation = useMutation({
    mutationFn: ({ limit, types }: { limit?: number; types: string[] }) =>
      apiRequest("POST", "/api/enrich/auto", { ...(limit ? { limit } : {}), types }),
    onSuccess: () => {
      const labels = Array.from(enrichTypes).join(", ");
      toast({ title: "Auto-enrichment started", description: `Enriching ${labels} in the background...` });
      setEnrichModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["/api/enrich/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/r2/upload-all");
      return (await res.json()) as { message: string; running: boolean };
    },
    onSuccess: () => {
      toast({ title: "R2 Sync Started", description: "Uploading to R2 in the background." });
      queryClient.invalidateQueries({ queryKey: ["/api/r2/progress"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const r2CancelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/r2/cancel");
      return (await res.json()) as { message: string };
    },
    onSuccess: (data) => {
      toast({ title: "R2 Sync", description: data.message });
      queryClient.invalidateQueries({ queryKey: ["/api/r2/progress"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/r2/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [importModalOpen, setImportModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importFileCount, setImportFileCount] = useState<number | null>(null);

  const importEnrichmentsMutation = useMutation({
    mutationFn: async (file: File) => {
      const text = await file.text();
      const data = JSON.parse(text);
      const enrichments = data.enrichments || data;
      if (!Array.isArray(enrichments)) {
        throw new Error("File must contain an 'enrichments' array or be an array of enrichments");
      }
      setImportFileCount(enrichments.length);
      const res = await apiRequest("POST", "/api/enrichments/import", { enrichments });
      return (await res.json()) as { message: string; imported: number; skipped: number; errors: number };
    },
    onSuccess: (data) => {
      toast({ title: "Import Complete", description: data.message });
      setImportModalOpen(false);
      setImportFile(null);
      setImportFileCount(null);
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
    },
    onError: (err: Error) => {
      toast({ title: "Import Error", description: err.message, variant: "destructive" });
    },
  });

  const [qdrantSyncModalOpen, setQdrantSyncModalOpen] = useState(false);
  const [qdrantSyncTypes, setQdrantSyncTypes] = useState<Set<string>>(new Set(["events", "speakers", "companies"]));
  const [qdrantSyncMode, setQdrantSyncMode] = useState<"new" | "full">("new");

  const qdrantUploadMutation = useMutation({
    mutationFn: async ({ types, forceAll }: { types: Set<string>; forceAll: boolean }) => {
      const body = forceAll ? { forceAll: true } : {};
      const hasAll = types.has("events") && types.has("speakers") && types.has("companies");
      let endpoint = "/api/qdrant/upload-all-entities";
      if (hasAll) {
        endpoint = "/api/qdrant/upload-all-entities";
      } else if (types.size === 1 && types.has("events")) {
        endpoint = "/api/qdrant/upload-all";
      } else if (types.size === 1 && types.has("speakers")) {
        endpoint = "/api/qdrant/upload-people";
      } else if (types.size === 1 && types.has("companies")) {
        endpoint = "/api/qdrant/upload-companies";
      } else {
        const calls: Promise<Response>[] = [];
        if (types.has("events")) calls.push(apiRequest("POST", "/api/qdrant/upload-all", body));
        if (types.has("speakers")) calls.push(apiRequest("POST", "/api/qdrant/upload-people", body));
        if (types.has("companies")) calls.push(apiRequest("POST", "/api/qdrant/upload-companies", body));
        await Promise.all(calls);
        return { message: "Sync started", running: true };
      }
      const res = await apiRequest("POST", endpoint, body);
      return (await res.json()) as { message: string; running: boolean };
    },
    onSuccess: () => {
      const labels = Array.from(qdrantSyncTypes).join(", ");
      const modeLabel = qdrantSyncMode === "full" ? "Full resync" : "New data sync";
      toast({
        title: "Qdrant Sync Started",
        description: `${modeLabel}: syncing ${labels} in the background.`,
      });
      setQdrantSyncModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["/api/qdrant/progress"] });
    },
    onError: (err: Error) => {
      toast({ title: "Qdrant Error", description: err.message, variant: "destructive" });
    },
  });

  const qdrantCancelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/qdrant/cancel");
      return (await res.json()) as { message: string };
    },
    onSuccess: (data) => {
      toast({
        title: "Qdrant Sync",
        description: data.message,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/qdrant/progress"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/qdrant/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const qdrantProgressQuery = useQuery<{
    running: boolean;
    progress: {
      uploaded: number;
      errors: number;
      total: number;
      status: "running" | "completed" | "cancelled" | "idle";
      phase: "idle" | "events" | "people" | "companies" | "completed";
    };
  }>({
    queryKey: ["/api/qdrant/progress"],
    refetchInterval: 2000,
  });

  const r2ProgressQuery = useQuery<{
    running: boolean;
    progress: {
      uploaded: number;
      errors: number;
      total: number;
      phase: "events" | "people" | "companies" | "idle" | "completed" | "cancelled";
      phaseUploaded: number;
      phaseTotal: number;
    };
  }>({
    queryKey: ["/api/r2/progress"],
    refetchInterval: 2000,
  });

  useEffect(() => {
    const interval = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const paginatedData = eventsQuery.data;
  const events = paginatedData?.events || [];
  const totalEvents = paginatedData?.total || 0;
  const totalPages = paginatedData?.totalPages || 1;
  const stats = statsQuery.data;
  const r2Status = r2StatusQuery.data;
  const qdrantStatus = qdrantStatusQuery.data;
  const qdrantProgress = qdrantProgressQuery.data;
  const r2Progress = r2ProgressQuery.data;
  const isQdrantSyncing = qdrantProgress?.running || false;
  const isR2Syncing = r2Progress?.running || false;
  const prevQdrantRunning = useRef(false);
  const prevR2Running = useRef(false);
  const job = jobQuery.data;

  useEffect(() => {
    if (prevQdrantRunning.current && !isQdrantSyncing) {
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/qdrant/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/qdrant/doc-type-counts"] });
      const p = qdrantProgress?.progress;
      if (p && p.status === "completed") {
        toast({
          title: "Qdrant Sync Complete",
          description: `${p.uploaded} events vectorized${p.errors > 0 ? `, ${p.errors} errors` : ""}`,
        });
      } else if (p && p.status === "cancelled") {
        toast({
          title: "Qdrant Sync Cancelled",
          description: `${p.uploaded} events synced before cancellation`,
        });
      } else if (p && (p as any).status === "error") {
        toast({
          title: "Qdrant Sync Failed",
          description: (p as any).errorMessage || "An error occurred during sync",
          variant: "destructive",
        });
      }
    }
    prevQdrantRunning.current = isQdrantSyncing;
  }, [isQdrantSyncing]);

  useEffect(() => {
    if (prevR2Running.current && !isR2Syncing) {
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/r2/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      const p = r2Progress?.progress;
      if (p && p.phase === "completed") {
        toast({
          title: "R2 Sync Complete",
          description: `${p.uploaded} items uploaded${p.errors > 0 ? `, ${p.errors} errors` : ""}`,
        });
      } else if (p && p.phase === "cancelled") {
        toast({
          title: "R2 Sync Cancelled",
          description: `${p.uploaded} items uploaded before cancellation`,
        });
      }
    }
    prevR2Running.current = isR2Syncing;
  }, [isR2Syncing]);
  const isRunning = job?.status === "running" || job?.status === "scraping_details" || job?.status === "running_unofficial" || job?.status === "enriching";

  const filteredEvents = events;

  const progress = job && job.totalEvents
    ? Math.round((job.scrapedEvents! / job.totalEvents) * 100)
    : 0;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">
                SXSW Event Scraper
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Scrape, store, and upload SXSW schedule data
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Link href="/search">
                <Button variant="default" data-testid="button-ai-search-nav">
                  <Sparkles className="w-4 h-4 mr-2" />
                  AI Search
                </Button>
              </Link>
              {(job?.status === "running" || job?.status === "scraping_details") ? (
                <Button
                  variant="destructive"
                  onClick={() => cancelScrapeMutation.mutate()}
                  disabled={cancelScrapeMutation.isPending}
                  data-testid="button-stop-scrape"
                >
                  <Square className="w-4 h-4 mr-2" />
                  Stop Official Scrape
                </Button>
              ) : (
                <Button
                  onClick={() => scrapeMutation.mutate()}
                  disabled={isRunning || scrapeMutation.isPending}
                  data-testid="button-start-scrape"
                >
                  <Play className="w-4 h-4 mr-2" />
                  Official Scrape
                </Button>
              )}
              {job?.status === "running_unofficial" ? (
                <Button
                  variant="destructive"
                  onClick={() => cancelUnofficialScrapeMutation.mutate()}
                  disabled={cancelUnofficialScrapeMutation.isPending}
                  data-testid="button-stop-unofficial-scrape"
                >
                  <Square className="w-4 h-4 mr-2" />
                  Stop Unofficial Scrape
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => unofficialScrapeMutation.mutate()}
                  disabled={isRunning || unofficialScrapeMutation.isPending}
                  data-testid="button-start-unofficial-scrape"
                >
                  <Globe className="w-4 h-4 mr-2" />
                  Unofficial Scrape
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => setEnrichModalOpen(true)}
                disabled={enrichStatus?.running || enrichMutation.isPending}
                data-testid="button-auto-enrich"
              >
                {enrichStatus?.running ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Zap className="w-4 h-4 mr-2" />
                )}
                {enrichStatus?.running
                  ? (() => {
                      if (enrichStatus.phase === "scanning") return "Scanning...";
                      if (enrichStatus.phase === "speakers") return `Speakers ${enrichStatus.speakersEnriched}/${enrichStatus.totalSpeakers}`;
                      if (enrichStatus.phase === "companies") return `Companies ${enrichStatus.companiesEnriched}/${enrichStatus.totalCompanies}`;
                      return "Enriching...";
                    })()
                  : "Auto-Enrich"}
              </Button>
              {isR2Syncing ? (
                <Button
                  variant="outline"
                  onClick={() => r2CancelMutation.mutate()}
                  disabled={r2CancelMutation.isPending}
                  data-testid="button-stop-r2"
                >
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Stop R2
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => uploadMutation.mutate()}
                  disabled={
                    isRunning ||
                    uploadMutation.isPending ||
                    !stats?.totalEvents
                  }
                  data-testid="button-upload-r2"
                >
                  {uploadMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4 mr-2" />
                  )}
                  Sync to R2
                </Button>
              )}
              {isQdrantSyncing ? (
                <Button
                  variant="outline"
                  onClick={() => qdrantCancelMutation.mutate()}
                  disabled={qdrantCancelMutation.isPending}
                  data-testid="button-stop-qdrant"
                >
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Stop Qdrant ({qdrantProgress?.progress.uploaded || 0}/{qdrantProgress?.progress.total || 0})
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => setQdrantSyncModalOpen(true)}
                  disabled={
                    isRunning ||
                    qdrantUploadMutation.isPending ||
                    !stats?.totalEvents ||
                    !qdrantStatus?.configured
                  }
                  data-testid="button-start-qdrant"
                >
                  <Database className="w-4 h-4 mr-2" />
                  Sync to Qdrant
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  window.open("/api/enrichments/export", "_blank");
                }}
                data-testid="button-export-enrichments"
              >
                <Download className="w-4 h-4 mr-2" />
                Export Enrichments
              </Button>
              <Button
                variant="outline"
                onClick={() => setImportModalOpen(true)}
                disabled={importEnrichmentsMutation.isPending}
                data-testid="button-import-enrichments"
              >
                <FileUp className="w-4 h-4 mr-2" />
                Import Enrichments
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {enrichmentVisible && enrichStatus.phase !== "idle" && (
          <Card className="p-4 space-y-3" data-testid="enrichment-progress-card">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                {enrichStatus.running ? (
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                ) : enrichStatus.phase === "complete" ? (
                  <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400" />
                ) : enrichStatus.phase === "error" ? (
                  <AlertCircle className="w-4 h-4 text-destructive" />
                ) : null}
                <span className="text-sm font-medium">
                  {enrichStatus.phase === "scanning"
                    ? "Scanning for unenriched entries..."
                    : enrichStatus.phase === "speakers"
                    ? "Enriching speakers via Perplexity API"
                    : enrichStatus.phase === "companies"
                    ? "Enriching companies via Perplexity API"
                    : enrichStatus.phase === "complete"
                    ? "Enrichment complete"
                    : enrichStatus.phase === "error"
                    ? "Enrichment failed"
                    : "Enriching..."}
                </span>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                {enrichStatus.perplexityCallsMade > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums" data-testid="text-perplexity-calls">
                    Perplexity calls: {enrichStatus.perplexityCallsSucceeded} ok / {enrichStatus.perplexityCallsFailed} failed / {enrichStatus.perplexityCallsMade} total
                  </span>
                )}
                <span className="text-sm text-muted-foreground tabular-nums">
                  {(enrichStatus.phase === "speakers" || enrichStatus.phase === "complete" || enrichStatus.phase === "error") && enrichStatus.totalSpeakers > 0
                    ? `${enrichStatus.speakersEnriched}/${enrichStatus.totalSpeakers} speakers`
                    : ""}
                  {(enrichStatus.phase === "companies" || enrichStatus.phase === "complete" || enrichStatus.phase === "error") && enrichStatus.totalCompanies > 0
                    ? `${enrichStatus.totalSpeakers > 0 && enrichStatus.speakersEnriched > 0 ? " · " : ""}${enrichStatus.companiesEnriched}/${enrichStatus.totalCompanies} companies`
                    : ""}
                </span>
              </div>
            </div>
            {(enrichStatus.phase === "speakers" || enrichStatus.phase === "companies") && (
              <Progress
                value={
                  enrichStatus.phase === "speakers" && enrichStatus.totalSpeakers > 0
                    ? (enrichStatus.speakersEnriched / enrichStatus.totalSpeakers) * 100
                    : enrichStatus.phase === "companies" && enrichStatus.totalCompanies > 0
                    ? (enrichStatus.companiesEnriched / enrichStatus.totalCompanies) * 100
                    : 0
                }
                className="h-2"
                data-testid="enrichment-progress-bar"
              />
            )}
            {enrichStatus.currentItem && enrichStatus.running && (
              <p className="text-xs text-muted-foreground truncate" data-testid="text-enrichment-current">
                Currently processing: <span className="font-medium">{enrichStatus.currentItem}</span>
              </p>
            )}
            {enrichStatus.message && (
              <p className="text-xs text-muted-foreground" data-testid="text-enrichment-message">
                {enrichStatus.message}
              </p>
            )}
            {enrichStatus.startedAt && (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Started: {new Date(enrichStatus.startedAt).toLocaleTimeString()}
                {enrichStatus.completedAt && ` · Finished: ${new Date(enrichStatus.completedAt).toLocaleTimeString()}`}
                {enrichStatus.startedAt && !enrichStatus.completedAt && enrichStatus.running && (() => {
                  const elapsed = Math.floor((Date.now() - new Date(enrichStatus.startedAt!).getTime()) / 1000);
                  const mins = Math.floor(elapsed / 60);
                  const secs = elapsed % 60;
                  return ` · Elapsed: ${mins}m ${secs}s`;
                })()}
              </p>
            )}
            {enrichStatus.errors > 0 && (
              <div className="space-y-1">
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {enrichStatus.errors} error{enrichStatus.errors !== 1 ? "s" : ""} encountered
                </p>
                {enrichStatus.lastError && (
                  <p className="text-xs text-destructive/80 pl-4 truncate" data-testid="text-enrichment-last-error">
                    Last: {enrichStatus.lastError}
                  </p>
                )}
              </div>
            )}
            {enrichStatus.phase === "complete" && enrichStatus.perplexityCallsMade === 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                No Perplexity API calls were made — all items may already be enriched, or none were found to process.
              </p>
            )}
          </Card>
        )}
        {isRunning && job && (
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-sm font-medium">
                  {job.status === "enriching"
                    ? "Enriching speakers & companies via Perplexity..."
                    : job.status === "running_unofficial"
                    ? "Scraping unofficial events from rsvpatx.com..."
                    : job.status === "scraping_details"
                    ? "Scraping event details..."
                    : "Discovering events..."}
                </span>
              </div>
              <span className="text-sm text-muted-foreground tabular-nums">
                {job.scrapedEvents} / {job.totalEvents || "?"} events
              </span>
            </div>
            <Progress value={progress} className="h-2" />
            {job.errors! > 0 && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {job.errors} errors encountered
              </p>
            )}
          </Card>
        )}

        {job?.status === "completed" && (
          <Card className="p-4 border-green-200 dark:border-green-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400" />
              <span className="text-sm font-medium">
                Scraping complete - {job.scrapedEvents} events collected
                {job.errors! > 0 && `, ${job.errors} errors`}
              </span>
            </div>
          </Card>
        )}

        {isR2Syncing && r2Progress && (
          <Card className="p-4 space-y-3" data-testid="card-r2-progress">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-sm font-medium">
                  Syncing to R2 — {r2Progress.progress.phase === "events" ? "Events" : r2Progress.progress.phase === "people" ? "People" : "Companies"}
                </span>
              </div>
              <span className="text-sm text-muted-foreground tabular-nums">
                {r2Progress.progress.uploaded} / {r2Progress.progress.total} items
                {r2Progress.progress.errors > 0 && ` (${r2Progress.progress.errors} errors)`}
              </span>
            </div>
            <Progress
              value={r2Progress.progress.total > 0 ? (r2Progress.progress.uploaded / r2Progress.progress.total) * 100 : 0}
              className="h-2"
            />
            <p className="text-xs text-muted-foreground">
              Phase: {r2Progress.progress.phase} ({r2Progress.progress.phaseUploaded}/{r2Progress.progress.phaseTotal})
            </p>
          </Card>
        )}

        {isQdrantSyncing && qdrantProgress && (
          <Card className="p-4 space-y-3" data-testid="card-qdrant-progress">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-sm font-medium">
                  Syncing to Qdrant — Vectorizing {qdrantProgress.progress.phase === "people" ? "people" : qdrantProgress.progress.phase === "companies" ? "companies" : "events"}
                </span>
              </div>
              <span className="text-sm text-muted-foreground tabular-nums">
                {qdrantProgress.progress.uploaded} / {qdrantProgress.progress.total} {qdrantProgress.progress.phase === "people" ? "people" : qdrantProgress.progress.phase === "companies" ? "companies" : "events"}
                {qdrantProgress.progress.errors > 0 && ` (${qdrantProgress.progress.errors} errors)`}
              </span>
            </div>
            <Progress
              value={qdrantProgress.progress.total > 0 ? (qdrantProgress.progress.uploaded / qdrantProgress.progress.total) * 100 : 0}
              className="h-2"
            />
          </Card>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <StatCard
            label="Total Events"
            value={stats?.totalEvents || 0}
            icon={Database}
            accent="bg-primary"
          />
          <StatCard
            label="Events Synced to R2"
            value={stats?.uploadedEvents || 0}
            icon={Cloud}
            accent="bg-chart-2"
            subtitle={r2Status?.lastSync ? `People: ${r2Status.lastSync.people.uploaded} | Companies: ${r2Status.lastSync.companies.uploaded}` : undefined}
          />
          <Card className="p-4" data-testid="stat-card-qdrant-breakdown">
            <div className="flex items-center gap-3 flex-wrap mb-3">
              <div className="flex items-center justify-center w-10 h-10 rounded-md bg-chart-4">
                <Database className="w-5 h-5 text-primary-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-muted-foreground">Vectorized in Qdrant</p>
                <p className="text-2xl font-semibold tabular-nums" data-testid="text-qdrant-total">
                  {qdrantDocTypeCountsQuery.data?.counts?.total ?? stats?.qdrantUploadedEvents ?? 0}
                </p>
                {!qdrantStatus?.configured && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {!qdrantStatus?.urlConfigured ? "QDRANT_URL missing" : !qdrantStatus?.hasApiKey ? "QDRANT_API_KEY missing" : "OPENAI_API_KEY missing"}
                  </p>
                )}
                {isQdrantSyncing && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Syncing {qdrantProgress?.progress.phase === "people" ? "people" : qdrantProgress?.progress.phase === "companies" ? "companies" : "events"}: {qdrantProgress?.progress.uploaded || 0}/{qdrantProgress?.progress.total || 0}
                    {qdrantProgress?.progress.errors ? ` (${qdrantProgress.progress.errors} errors)` : ""}
                  </p>
                )}
              </div>
            </div>
            {qdrantDocTypeCountsQuery.data?.counts && (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md bg-muted/50 p-2 text-center" data-testid="text-qdrant-events-count">
                  <p className="text-lg font-semibold tabular-nums">{qdrantDocTypeCountsQuery.data.counts.events}</p>
                  <p className="text-xs text-muted-foreground">Events</p>
                </div>
                <div className="rounded-md bg-muted/50 p-2 text-center" data-testid="text-qdrant-people-count">
                  <p className="text-lg font-semibold tabular-nums">{qdrantDocTypeCountsQuery.data.counts.people}</p>
                  <p className="text-xs text-muted-foreground">People</p>
                </div>
                <div className="rounded-md bg-muted/50 p-2 text-center" data-testid="text-qdrant-companies-count">
                  <p className="text-lg font-semibold tabular-nums">{qdrantDocTypeCountsQuery.data.counts.companies}</p>
                  <p className="text-xs text-muted-foreground">Companies</p>
                </div>
              </div>
            )}
            {qdrantDocTypeCountsQuery.isLoading && qdrantStatus?.configured && (
              <div className="flex items-center justify-center py-2">
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              </div>
            )}
          </Card>
          <StatCard
            label="Presenters"
            value={stats?.uniquePresenters || 0}
            icon={Users}
            accent="bg-chart-1"
            onClick={() => { setBrowseType("presenters"); setBrowseOpen(true); }}
            subtitle={stats ? `${stats.enrichedPresenters} enriched` : undefined}
          />
          <StatCard
            label="Companies"
            value={stats?.uniqueCompanies || 0}
            icon={Building2}
            accent="bg-chart-5"
            onClick={() => { setBrowseType("companies"); setBrowseOpen(true); }}
            subtitle={stats ? `${stats.enrichedCompanies} enriched` : undefined}
          />
          <StatCard
            label="Tracks"
            value={stats?.uniqueTracks || 0}
            icon={Tag}
            accent="bg-chart-3"
            onClick={() => { setBrowseType("tracks"); setBrowseOpen(true); }}
          />
          <StatCard
            label="Event Types"
            value={stats?.uniqueTypes || 0}
            icon={Calendar}
            accent="bg-chart-4"
            onClick={() => { setBrowseType("eventTypes"); setBrowseOpen(true); }}
          />
        </div>

        <Card className="p-4 space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <Database className="w-5 h-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Qdrant Search</h2>
            <span className="text-sm text-muted-foreground">Semantic vector search across events</span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (qdrantQuery.trim()) qdrantSearchMutation.mutate(qdrantQuery.trim());
            }}
            className="flex items-center gap-2 flex-wrap"
          >
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Try: 'AI panels about healthcare' or 'music industry networking'..."
                value={qdrantQuery}
                onChange={(e) => setQdrantQuery(e.target.value)}
                className="pl-9"
                data-testid="input-qdrant-search"
              />
            </div>
            <select
              value={qdrantResultLimit}
              onChange={(e) => setQdrantResultLimit(Number(e.target.value))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
              data-testid="select-qdrant-limit"
            >
              <option value={5}>5 results</option>
              <option value={10}>10 results</option>
              <option value={20}>20 results</option>
              <option value={50}>50 results</option>
            </select>
            <Button
              type="submit"
              disabled={!qdrantQuery.trim() || qdrantSearchMutation.isPending || !qdrantStatus?.configured}
              data-testid="button-qdrant-search"
            >
              {qdrantSearchMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Search className="w-4 h-4 mr-2" />
              )}
              Search
            </Button>
            {qdrantSearchMutation.data && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => { qdrantSearchMutation.reset(); setQdrantQuery(""); }}
                data-testid="button-qdrant-clear"
              >
                <X className="w-4 h-4" />
              </Button>
            )}
          </form>
          {!qdrantStatus?.configured && (
            <p className="text-sm text-muted-foreground">
              Qdrant is not configured. Set QDRANT_URL, QDRANT_API_KEY, and OPENAI_API_KEY to enable search.
            </p>
          )}
          {qdrantSearchMutation.isPending && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {qdrantSearchMutation.data && !qdrantSearchMutation.isPending && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {qdrantSearchMutation.data.results.length} result{qdrantSearchMutation.data.results.length !== 1 ? "s" : ""} found
              </p>
              <ScrollArea className="max-h-[50vh]">
                <div className="space-y-2">
                  {qdrantSearchMutation.data.results.map((result, idx) => {
                    const event = result.event;
                    if (!event) return null;
                    const venueDisplay = formatVenueDisplay(event);
                    const scorePercent = Math.round(result.score * 100);
                    return (
                      <Card
                        key={event.id || idx}
                        className="p-4 hover-elevate cursor-pointer"
                        onClick={() => dialogState.handleEventClick(event)}
                        data-testid={`card-qdrant-result-${idx}`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex flex-col items-center gap-1 shrink-0 w-12">
                            <span className="text-lg font-semibold tabular-nums">{scorePercent}%</span>
                            <span className="text-[10px] text-muted-foreground uppercase tracking-wide">match</span>
                          </div>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-medium leading-snug truncate max-w-md">
                                {event.title}
                              </h3>
                              {event.source === "UNOFFICIAL" && (
                                <Badge variant="outline" className="text-xs shrink-0 border-chart-3 text-chart-3">
                                  Unofficial
                                </Badge>
                              )}
                              {event.eventType && (
                                <Badge variant="secondary" className="text-xs shrink-0">
                                  {event.eventType}
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
                              {event.date && (
                                <span className="flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  {event.date}
                                </span>
                              )}
                              {event.startTime && (
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {event.startTime}
                                  {event.endTime && ` - ${event.endTime}`}
                                </span>
                              )}
                              {venueDisplay && (
                                <button
                                  className="flex items-center gap-1 text-primary hover:underline underline-offset-2"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    dialogState.handleVenueClick(event);
                                  }}
                                  data-testid={`button-qdrant-venue-${idx}`}
                                >
                                  <MapPin className="w-3 h-3" />
                                  {venueDisplay}
                                </button>
                              )}
                              {event.speakers && event.speakers.length > 0 && (
                                <span className="flex items-center gap-1">
                                  <Users className="w-3 h-3" />
                                  {event.speakers.map(s => s.name).join(", ")}
                                </span>
                              )}
                            </div>
                            {event.description && (
                              <p className="text-xs text-muted-foreground line-clamp-2">
                                {event.description}
                              </p>
                            )}
                            {event.tags && event.tags.length > 0 && (
                              <div className="flex gap-1 flex-wrap">
                                {event.tags.slice(0, 5).map((tag) => (
                                  <Badge key={tag} variant="outline" className="text-xs">
                                    {tag}
                                  </Badge>
                                ))}
                                {event.tags.length > 5 && (
                                  <span className="text-xs text-muted-foreground">
                                    +{event.tags.length - 5} more
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                        </div>
                      </Card>
                    );
                  })}
                  {qdrantSearchMutation.data.results.length === 0 && (
                    <div className="text-center py-8">
                      <p className="text-sm text-muted-foreground">No results found. Try a different query.</p>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          )}
        </Card>

        <div>
          <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold">
                Events{" "}
                <span className="text-muted-foreground font-normal text-base">
                  ({totalEvents})
                </span>
              </h2>
              <div className="flex items-center gap-1">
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
              {filterTrack && (
                <Badge variant="default" className="gap-1" data-testid="badge-filter-track">
                  <Tag className="w-3 h-3" />
                  {filterTrack}
                  <button onClick={() => { setFilterTrack(null); setEventsPage(1); }} data-testid="button-clear-track-filter">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
              {filterType && (
                <Badge variant="default" className="gap-1" data-testid="badge-filter-type">
                  <Calendar className="w-3 h-3" />
                  {filterType}
                  <button onClick={() => { setFilterType(null); setEventsPage(1); }} data-testid="button-clear-type-filter">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search events..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setEventsPage(1); }}
                className="pl-9"
                data-testid="input-search-events"
              />
              {searchQuery && (
                <button
                  onClick={() => { setSearchQuery(""); setEventsPage(1); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  data-testid="button-clear-search"
                >
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              )}
            </div>
          </div>

          {eventsQuery.isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : filteredEvents.length === 0 ? (
            <Card className="flex flex-col items-center justify-center py-16 px-4 text-center">
              {totalEvents === 0 && !searchQuery && !filterTrack && !filterType && !filterSource ? (
                <>
                  <Database className="w-12 h-12 text-muted-foreground mb-4" />
                  <h3 className="text-base font-medium mb-1">No events yet</h3>
                  <p className="text-sm text-muted-foreground max-w-sm">
                    Click "Start Scrape" to begin collecting SXSW events from the
                    official schedule.
                  </p>
                </>
              ) : (
                <>
                  <Search className="w-12 h-12 text-muted-foreground mb-4" />
                  <h3 className="text-base font-medium mb-1">No matching events</h3>
                  <p className="text-sm text-muted-foreground">
                    {filterTrack || filterType ? "Try clearing the active filter." : "Try a different search term."}
                  </p>
                </>
              )}
            </Card>
          ) : (
            <>
            <ScrollArea className="h-[calc(100vh-420px)]">
              <div className="space-y-2">
                {filteredEvents.map((event) => {
                  const venueDisplay = formatVenueDisplay(event);
                  return (
                    <Card
                      key={event.id}
                      className="p-4 hover-elevate cursor-pointer"
                      onClick={() => dialogState.handleEventClick(event)}
                      data-testid={`card-event-${event.eventId}`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-medium leading-snug truncate max-w-md">
                              {event.title}
                            </h3>
                            {event.source === "UNOFFICIAL" && (
                              <Badge variant="outline" className="text-xs shrink-0 border-chart-3 text-chart-3">
                                Unofficial
                              </Badge>
                            )}
                            {event.eventType && (
                              <Badge variant="secondary" className="text-xs shrink-0">
                                {event.eventType}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
                            {event.date && (
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                {event.date}
                              </span>
                            )}
                            {event.startTime && (
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {event.startTime}
                                {event.endTime && ` - ${event.endTime}`}
                              </span>
                            )}
                            {venueDisplay && (
                              <button
                                className="flex items-center gap-1 text-primary hover:underline underline-offset-2"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  dialogState.handleVenueClick(event);
                                }}
                                data-testid={`button-venue-${event.eventId}`}
                              >
                                <MapPin className="w-3 h-3" />
                                {venueDisplay}
                              </button>
                            )}
                          </div>
                          {event.tags && event.tags.length > 0 && (
                            <div className="flex gap-1 flex-wrap">
                              {event.tags.slice(0, 4).map((tag) => (
                                <Badge key={tag} variant="outline" className="text-xs">
                                  {tag}
                                </Badge>
                              ))}
                              {event.tags.length > 4 && (
                                <span className="text-xs text-muted-foreground">
                                  +{event.tags.length - 4} more
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {event.r2Uploaded && (
                            <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400" />
                          )}
                          <ChevronRight className="w-4 h-4 text-muted-foreground" />
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </ScrollArea>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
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
                  Page {eventsPage} of {totalPages}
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
        </div>
      </main>

      <DialogStack state={dialogState} />

      <Dialog open={enrichModalOpen} onOpenChange={setEnrichModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle data-testid="enrich-modal-title">Auto-Enrich</DialogTitle>
            <DialogDescription>
              Select which data types to enrich using Perplexity AI. This adds summaries, locations, LinkedIn URLs, and other details.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {([
              { key: "speakers", label: "Speakers", icon: Users, count: stats?.uniquePresenters || 0, enriched: stats?.enrichedPresenters || 0 },
              { key: "companies", label: "Companies", icon: Building2, count: stats?.uniqueCompanies || 0, enriched: stats?.enrichedCompanies || 0 },
            ] as const).map((item) => {
              const selected = enrichTypes.has(item.key);
              const unenriched = item.count - item.enriched;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setEnrichTypes((prev) => {
                      const next = new Set(prev);
                      if (next.has(item.key)) {
                        next.delete(item.key);
                      } else {
                        next.add(item.key);
                      }
                      return next;
                    });
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-md border transition-colors ${
                    selected
                      ? "border-primary bg-primary/5"
                      : "border-border"
                  }`}
                  data-testid={`toggle-enrich-${item.key}`}
                >
                  <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
                    selected ? "bg-primary border-primary" : "border-muted-foreground/30"
                  }`}>
                    {selected && <CheckCircle2 className="w-4 h-4 text-primary-foreground" />}
                  </div>
                  <item.icon className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm font-medium flex-1 text-left">{item.label}</span>
                  <span className="text-xs text-muted-foreground">{unenriched > 0 ? `${unenriched} unenriched` : "all enriched"}</span>
                  <Badge variant="secondary">{item.enriched}/{item.count}</Badge>
                </button>
              );
            })}
          </div>
          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={() => {
                enrichMutation.mutate({ limit: 50, types: Array.from(enrichTypes) });
              }}
              disabled={enrichTypes.size === 0 || enrichMutation.isPending}
              data-testid="button-enrich-test-50"
            >
              {enrichMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Zap className="w-4 h-4 mr-2" />
              )}
              Test Run (50 items)
            </Button>
            <Button
              onClick={() => {
                enrichMutation.mutate({ types: Array.from(enrichTypes) });
              }}
              disabled={enrichTypes.size === 0 || enrichMutation.isPending}
              data-testid="button-enrich-all"
            >
              {enrichMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Zap className="w-4 h-4 mr-2" />
              )}
              Enrich {enrichTypes.size === 2 ? "All" : Array.from(enrichTypes).join(", ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={qdrantSyncModalOpen} onOpenChange={setQdrantSyncModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle data-testid="qdrant-sync-modal-title">Sync to Qdrant</DialogTitle>
            <DialogDescription>
              Select sync mode and which data types to vectorize and upload.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Sync Mode</p>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { key: "new" as const, label: "New Only", desc: "Only unsynced data", icon: Upload },
                  { key: "full" as const, label: "Full Resync", desc: "Re-vectorize everything", icon: RefreshCw },
                ]).map((mode) => {
                  const active = qdrantSyncMode === mode.key;
                  return (
                    <button
                      key={mode.key}
                      onClick={() => setQdrantSyncMode(mode.key)}
                      className={`flex flex-col items-center gap-1 px-3 py-3 rounded-md border transition-colors ${
                        active ? "border-primary bg-primary/5" : "border-border"
                      }`}
                      data-testid={`toggle-qdrant-mode-${mode.key}`}
                    >
                      <mode.icon className={`w-4 h-4 ${active ? "text-primary" : "text-muted-foreground"}`} />
                      <span className="text-sm font-medium">{mode.label}</span>
                      <span className="text-xs text-muted-foreground">{mode.desc}</span>
                    </button>
                  );
                })}
              </div>
              {qdrantSyncMode === "full" && (
                <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                  Full resync will re-embed and update all records with latest enrichment data. Uses deterministic IDs so no duplicates will be created.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Data Types</p>
              <div className="space-y-2">
                {([
                  { key: "events", label: "Events", icon: Calendar, count: stats?.totalEvents || 0 },
                  { key: "speakers", label: "Speakers", icon: Users, count: stats?.uniquePresenters || 0 },
                  { key: "companies", label: "Companies", icon: Building2, count: stats?.uniqueCompanies || 0 },
                ] as const).map((item) => {
                  const selected = qdrantSyncTypes.has(item.key);
                  return (
                    <button
                      key={item.key}
                      onClick={() => {
                        setQdrantSyncTypes((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.key)) {
                            next.delete(item.key);
                          } else {
                            next.add(item.key);
                          }
                          return next;
                        });
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-3 rounded-md border transition-colors ${
                        selected
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      }`}
                      data-testid={`toggle-qdrant-sync-${item.key}`}
                    >
                      <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
                        selected ? "bg-primary border-primary" : "border-muted-foreground/30"
                      }`}>
                        {selected && <CheckCircle2 className="w-4 h-4 text-primary-foreground" />}
                      </div>
                      <item.icon className="w-4 h-4 text-muted-foreground" />
                      <span className="text-sm font-medium flex-1 text-left">{item.label}</span>
                      <Badge variant="secondary">{item.count}</Badge>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setQdrantSyncModalOpen(false)}
              data-testid="button-qdrant-sync-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={() => qdrantUploadMutation.mutate({ types: new Set(qdrantSyncTypes), forceAll: qdrantSyncMode === "full" })}
              disabled={qdrantSyncTypes.size === 0 || qdrantUploadMutation.isPending}
              data-testid="button-qdrant-sync-confirm"
            >
              {qdrantUploadMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : qdrantSyncMode === "full" ? (
                <RefreshCw className="w-4 h-4 mr-2" />
              ) : (
                <Database className="w-4 h-4 mr-2" />
              )}
              {qdrantSyncMode === "full" ? "Full Resync" : "Sync New"} {qdrantSyncTypes.size === 3 ? "All" : `${qdrantSyncTypes.size} type${qdrantSyncTypes.size !== 1 ? "s" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importModalOpen} onOpenChange={(open) => { if (importEnrichmentsMutation.isPending) return; setImportModalOpen(open); if (!open) { setImportFile(null); setImportFileCount(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle data-testid="import-modal-title">Import Enrichments</DialogTitle>
            <DialogDescription>
              Upload a JSON file exported from another environment. Existing enrichments will be skipped (no duplicates).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {importEnrichmentsMutation.isPending ? (
              <div className="flex flex-col items-center gap-3 py-8">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
                <p className="text-sm font-medium">Importing{importFileCount ? ` ${importFileCount.toLocaleString()}` : ""} enrichments...</p>
                <p className="text-xs text-muted-foreground">This may take a moment for large files</p>
              </div>
            ) : (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setImportFile(file);
                    setImportFileCount(null);
                    if (file) {
                      file.text().then(text => {
                        try {
                          const data = JSON.parse(text);
                          const arr = data.enrichments || data;
                          if (Array.isArray(arr)) setImportFileCount(arr.length);
                        } catch {}
                      });
                    }
                  }}
                  data-testid="input-import-file"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex flex-col items-center gap-2 px-4 py-8 rounded-md border-2 border-dashed border-border hover-elevate transition-colors cursor-pointer"
                  data-testid="button-import-file-picker"
                >
                  <FileUp className="w-8 h-8 text-muted-foreground" />
                  {importFile ? (
                    <div className="text-center">
                      <p className="text-sm font-medium">{importFile.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {(importFile.size / 1024).toFixed(0)} KB
                        {importFileCount !== null && ` \u00B7 ${importFileCount.toLocaleString()} enrichments`}
                      </p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="text-sm font-medium">Choose a JSON file</p>
                      <p className="text-xs text-muted-foreground">Select an enrichments export file</p>
                    </div>
                  )}
                </button>
              </>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => { setImportModalOpen(false); setImportFile(null); setImportFileCount(null); }}
              disabled={importEnrichmentsMutation.isPending}
              data-testid="button-import-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={() => { if (importFile) importEnrichmentsMutation.mutate(importFile); }}
              disabled={!importFile || importEnrichmentsMutation.isPending}
              data-testid="button-import-confirm"
            >
              {importEnrichmentsMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Upload className="w-4 h-4 mr-2" />
              )}
              Import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BrowseDialog
        browseType={browseType}
        open={browseOpen}
        onOpenChange={setBrowseOpen}
        onSpeakerClick={(name) => {
          setBrowseOpen(false);
          dialogState.handleSpeakerClick(name);
        }}
        onCompanyClick={(name) => {
          setBrowseOpen(false);
          dialogState.handleCompanyClick(name);
        }}
        onTrackClick={(track) => {
          setBrowseOpen(false);
          setFilterTrack(track);
          setFilterType(null);
        }}
        onEventTypeClick={(eventType) => {
          setBrowseOpen(false);
          setFilterType(eventType);
          setFilterTrack(null);
        }}
      />
    </div>
  );
}
