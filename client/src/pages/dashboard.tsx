import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import {
  Play,
  RefreshCw,
  Upload,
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
  X,
} from "lucide-react";
import type { SxswEvent, ScrapeJob } from "@shared/schema";
import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function StatCard({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string | number;
  icon: typeof Database;
  accent?: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3 flex-wrap">
        <div
          className={`flex items-center justify-center w-10 h-10 rounded-md ${accent || "bg-muted"}`}
        >
          <Icon className="w-5 h-5 text-primary-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl font-semibold tabular-nums">{value}</p>
        </div>
      </div>
    </Card>
  );
}

function EventDetailDialog({
  event,
  open,
  onOpenChange,
}: {
  event: SxswEvent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!event) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight pr-6">
            {event.title}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          <div className="flex items-center gap-2 flex-wrap">
            {event.eventType && (
              <Badge variant="secondary">{event.eventType}</Badge>
            )}
            {event.r2Uploaded && (
              <Badge variant="outline" className="text-green-600 dark:text-green-400">
                <CheckCircle2 className="w-3 h-3 mr-1" />
                Uploaded to R2
              </Badge>
            )}
          </div>

          {(event.date || event.startTime) && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="w-4 h-4 shrink-0" />
              <span>
                {event.date}
                {event.startTime && ` | ${event.startTime}`}
                {event.endTime && ` - ${event.endTime}`}
              </span>
            </div>
          )}

          {event.venue && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{event.venue}</span>
            </div>
          )}

          {event.presentedBy && (
            <p className="text-sm text-muted-foreground">
              Presented by: <span className="font-medium text-foreground">{event.presentedBy}</span>
            </p>
          )}

          {event.description && (
            <>
              <Separator />
              <div>
                <h4 className="text-sm font-medium mb-2">Description</h4>
                <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                  {event.description}
                </p>
              </div>
            </>
          )}

          {event.speakers && event.speakers.length > 0 && (
            <>
              <Separator />
              <div>
                <h4 className="text-sm font-medium mb-3">Speakers</h4>
                <div className="space-y-3">
                  {event.speakers.map((speaker, i) => (
                    <div key={i} className="flex items-center gap-3">
                      {speaker.imageUrl ? (
                        <img
                          src={speaker.imageUrl}
                          alt={speaker.name}
                          className="w-10 h-10 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                          <Users className="w-4 h-4 text-muted-foreground" />
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-medium">{speaker.name}</p>
                        {(speaker.title || speaker.company) && (
                          <p className="text-xs text-muted-foreground">
                            {[speaker.title, speaker.company]
                              .filter(Boolean)
                              .join(" at ")}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {event.tags && event.tags.length > 0 && (
            <>
              <Separator />
              <div>
                <h4 className="text-sm font-medium mb-2">Tags</h4>
                <div className="flex flex-wrap gap-1.5">
                  {event.tags.map((tag) => (
                    <Badge key={tag} variant="outline" className="text-xs">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>
            </>
          )}

          {event.tracks && event.tracks.length > 0 && (
            <>
              <Separator />
              <div>
                <h4 className="text-sm font-medium mb-2">Tracks</h4>
                <div className="flex flex-wrap gap-1.5">
                  {event.tracks.map((track) => (
                    <Badge key={track} variant="secondary" className="text-xs">
                      {track}
                    </Badge>
                  ))}
                </div>
              </div>
            </>
          )}

          {event.eventUrl && (
            <>
              <Separator />
              <a
                href={event.eventUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary underline-offset-2 hover:underline inline-flex items-center gap-1"
                data-testid="link-event-sxsw"
              >
                View on SXSW
                <ChevronRight className="w-3 h-3" />
              </a>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Dashboard() {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<SxswEvent | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const eventsQuery = useQuery<SxswEvent[]>({
    queryKey: ["/api/events"],
    refetchInterval: 5000,
  });

  const statsQuery = useQuery<{
    totalEvents: number;
    uploadedEvents: number;
    uniqueTracks: number;
    uniqueTypes: number;
  }>({
    queryKey: ["/api/stats"],
    refetchInterval: 5000,
  });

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

  const uploadMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/r2/upload-all"),
    onSuccess: () => {
      toast({ title: "Upload started", description: "Uploading events to R2..." });
      queryClient.invalidateQueries({ queryKey: ["/api/scrape/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  useEffect(() => {
    const interval = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const events = eventsQuery.data || [];
  const stats = statsQuery.data;
  const job = jobQuery.data;
  const isRunning = job?.status === "running" || job?.status === "scraping_details";

  const filteredEvents = events.filter((e) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.description?.toLowerCase().includes(q) ||
      e.venue?.toLowerCase().includes(q) ||
      e.eventType?.toLowerCase().includes(q) ||
      e.tags?.some((t) => t.toLowerCase().includes(q)) ||
      e.tracks?.some((t) => t.toLowerCase().includes(q)) ||
      e.speakers?.some((s) => s.name.toLowerCase().includes(q))
    );
  });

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
              <Button
                onClick={() => scrapeMutation.mutate()}
                disabled={isRunning || scrapeMutation.isPending}
                data-testid="button-start-scrape"
              >
                {isRunning ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 mr-2" />
                )}
                {isRunning ? "Scraping..." : "Start Scrape"}
              </Button>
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
                <Upload className="w-4 h-4 mr-2" />
                Upload to R2
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {isRunning && job && (
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-sm font-medium">
                  {job.status === "scraping_details"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Events"
            value={stats?.totalEvents || 0}
            icon={Database}
            accent="bg-primary"
          />
          <StatCard
            label="Uploaded to R2"
            value={stats?.uploadedEvents || 0}
            icon={Cloud}
            accent="bg-chart-2"
          />
          <StatCard
            label="Unique Tracks"
            value={stats?.uniqueTracks || 0}
            icon={Tag}
            accent="bg-chart-3"
          />
          <StatCard
            label="Event Types"
            value={stats?.uniqueTypes || 0}
            icon={Calendar}
            accent="bg-chart-4"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
            <h2 className="text-lg font-semibold">
              Events{" "}
              <span className="text-muted-foreground font-normal text-base">
                ({filteredEvents.length})
              </span>
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search events..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
                data-testid="input-search-events"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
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
              {events.length === 0 ? (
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
                    Try a different search term.
                  </p>
                </>
              )}
            </Card>
          ) : (
            <ScrollArea className="h-[calc(100vh-420px)]">
              <div className="space-y-2">
                {filteredEvents.map((event) => (
                  <Card
                    key={event.id}
                    className="p-4 hover-elevate cursor-pointer"
                    onClick={() => {
                      setSelectedEvent(event);
                      setDetailOpen(true);
                    }}
                    data-testid={`card-event-${event.eventId}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-medium leading-snug truncate max-w-md">
                            {event.title}
                          </h3>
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
                          {event.venue && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {event.venue}
                            </span>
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
                ))}
              </div>
            </ScrollArea>
          )}
        </div>
      </main>

      <EventDetailDialog
        event={selectedEvent}
        open={detailOpen}
        onOpenChange={setDetailOpen}
      />
    </div>
  );
}
