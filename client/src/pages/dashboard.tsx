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
  ChevronLeft,
  X,
  Navigation,
  Briefcase,
  ExternalLink,
  Sparkles,
  Building2,
  Globe,
  Linkedin,
} from "lucide-react";
import type { SxswEvent, ScrapeJob, SpeakerInfo, SpeakerEnrichment } from "@shared/schema";
import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function formatVenueDisplay(event: SxswEvent): string {
  if (event.venueBuilding && event.venue && event.venueBuilding !== event.venue) {
    return `${event.venueBuilding} - ${event.venue}`;
  }
  return event.venueBuilding || event.venue || "";
}

function VenueMap({ lat, lon, name }: { lat: number; lon: number; name: string }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!mapRef.current) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const map = L.map(mapRef.current).setView([lat, lon], 16);
    mapInstanceRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    const icon = L.divIcon({
      html: `<div style="background:hsl(var(--primary));width:24px;height:24px;border-radius:50%;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      className: "",
    });

    L.marker([lat, lon], { icon }).addTo(map).bindPopup(name);

    setTimeout(() => map.invalidateSize(), 100);

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [lat, lon, name]);

  return <div ref={mapRef} className="w-full h-full rounded-md" data-testid="map-venue" />;
}

function VenueDialog({
  venueBuilding,
  venueAddress,
  venueLat,
  venueLon,
  open,
  onOpenChange,
  onEventClick,
}: {
  venueBuilding: string;
  venueAddress?: string | null;
  venueLat?: string | null;
  venueLon?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEventClick: (event: SxswEvent) => void;
}) {
  const venueEventsQuery = useQuery<SxswEvent[]>({
    queryKey: ["/api/venues", venueBuilding],
    queryFn: async () => {
      const res = await fetch(`/api/venues?building=${encodeURIComponent(venueBuilding)}`);
      if (!res.ok) throw new Error("Failed to fetch venue events");
      return res.json();
    },
    enabled: open && !!venueBuilding,
  });

  const events = venueEventsQuery.data || [];

  const eventsByDate: Record<string, SxswEvent[]> = {};
  events.forEach((e) => {
    const day = e.date || "TBD";
    if (!eventsByDate[day]) eventsByDate[day] = [];
    eventsByDate[day].push(e);
  });

  const hasMap = venueLat && venueLon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight pr-6 flex items-center gap-2">
            <MapPin className="w-5 h-5 shrink-0" />
            {venueBuilding}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          {venueAddress && (
            <div className="flex items-start gap-2 text-sm text-muted-foreground">
              <Navigation className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{venueAddress}</span>
            </div>
          )}

          {hasMap && (
            <div className="h-56 rounded-md overflow-hidden border">
              <VenueMap
                lat={parseFloat(venueLat)}
                lon={parseFloat(venueLon)}
                name={venueBuilding}
              />
            </div>
          )}

          {hasMap && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${venueLat},${venueLon}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary underline-offset-2 hover:underline inline-flex items-center gap-1"
              data-testid="link-directions"
            >
              Get directions
              <ChevronRight className="w-3 h-3" />
            </a>
          )}

          <Separator />

          <div>
            <h4 className="text-sm font-medium mb-3">
              Events at this location
              <span className="text-muted-foreground font-normal ml-1">({events.length})</span>
            </h4>

            {venueEventsQuery.isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : events.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">No events found at this location.</p>
            ) : (
              <ScrollArea className="max-h-[40vh]">
                <div className="space-y-4">
                  {Object.entries(eventsByDate).map(([date, dayEvents]) => (
                    <div key={date}>
                      <div className="flex items-center gap-2 mb-2">
                        <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                        <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          {date}
                        </h5>
                      </div>
                      <div className="space-y-1">
                        {dayEvents.map((event) => (
                          <div
                            key={event.id}
                            className="flex items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
                            onClick={() => onEventClick(event)}
                            data-testid={`venue-event-${event.eventId}`}
                          >
                            <div className="text-xs text-muted-foreground w-24 shrink-0 tabular-nums">
                              {event.startTime || "TBD"}
                              {event.endTime && ` - ${event.endTime}`}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{event.title}</p>
                              {event.venue && event.venue !== venueBuilding && (
                                <p className="text-xs text-muted-foreground">{event.venue}</p>
                              )}
                            </div>
                            {event.eventType && (
                              <Badge variant="secondary" className="text-xs shrink-0">
                                {event.eventType}
                              </Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SpeakerDialog({
  speakerName,
  open,
  onOpenChange,
  onEventClick,
  onCompanyClick,
}: {
  speakerName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEventClick: (event: SxswEvent) => void;
  onCompanyClick: (companyName: string) => void;
}) {
  const speakerQuery = useQuery<{
    speaker: SpeakerInfo | null;
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }>({
    queryKey: ["/api/speakers/search", speakerName],
    queryFn: async () => {
      const res = await fetch(`/api/speakers/search?name=${encodeURIComponent(speakerName)}`);
      if (!res.ok) throw new Error("Failed to fetch speaker details");
      return res.json();
    },
    enabled: open && !!speakerName,
  });

  const enrichMutation = useMutation({
    mutationFn: async () => {
      const speaker = speakerQuery.data?.speaker;
      const res = await apiRequest("POST", "/api/speakers/enrich", {
        name: speakerName,
        company: speaker?.company || undefined,
        entityId: speaker?.entityId || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/speakers/search", speakerName] });
    },
  });

  const speaker = speakerQuery.data?.speaker;
  const events = speakerQuery.data?.events || [];
  const enrichment = speakerQuery.data?.enrichment;

  const eventsByDate: Record<string, SxswEvent[]> = {};
  events.forEach((e) => {
    const day = e.date || "TBD";
    if (!eventsByDate[day]) eventsByDate[day] = [];
    eventsByDate[day].push(e);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight pr-6 flex items-center gap-2">
            <Users className="w-5 h-5 shrink-0" />
            {speakerName}
          </DialogTitle>
        </DialogHeader>

        {speakerQuery.isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-4 mt-2">
            <div className="flex items-start gap-4">
              {speaker?.imageUrl ? (
                <img
                  src={speaker.imageUrl}
                  alt={speaker.name}
                  className="w-20 h-20 rounded-full object-cover shrink-0"
                  data-testid="img-speaker-avatar"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center shrink-0">
                  <Users className="w-8 h-8 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0 space-y-1.5">
                {speaker?.title && (
                  <div className="flex items-center gap-2 text-sm">
                    <Briefcase className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span>{speaker.title}</span>
                  </div>
                )}
                {speaker?.company && (
                  <div className="flex items-center gap-2 text-sm">
                    <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                    <button
                      className="font-medium text-primary hover:underline underline-offset-2 cursor-pointer"
                      onClick={() => onCompanyClick(speaker.company!)}
                      data-testid="button-speaker-company"
                    >
                      {speaker.company}
                    </button>
                  </div>
                )}
                {speaker?.speakerType && (
                  <Badge variant="secondary" className="text-xs">{speaker.speakerType}</Badge>
                )}
                {speaker?.profileUrl && (
                  <a
                    href={speaker.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline underline-offset-2 inline-flex items-center gap-1"
                    data-testid="link-speaker-sxsw"
                  >
                    View on SXSW
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            {speaker?.bio && (
              <>
                <Separator />
                <div>
                  <h4 className="text-sm font-medium mb-2">Bio</h4>
                  <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                    {speaker.bio}
                  </p>
                </div>
              </>
            )}

            <Separator />
            <div>
              <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                <h4 className="text-sm font-medium flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  AI-Enriched Info
                </h4>
                {!enrichment && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => enrichMutation.mutate()}
                    disabled={enrichMutation.isPending}
                    data-testid="button-enrich-speaker"
                  >
                    {enrichMutation.isPending ? (
                      <Loader2 className="w-3 h-3 mr-1.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3 mr-1.5" />
                    )}
                    {enrichMutation.isPending ? "Searching..." : "Search with AI"}
                  </Button>
                )}
              </div>

              {enrichMutation.isError && (
                <p className="text-sm text-destructive mb-2">
                  {(enrichMutation.error as Error)?.message || "Failed to enrich speaker info. Make sure the Perplexity API key is configured."}
                </p>
              )}

              {enrichment ? (
                <div className="space-y-3">
                  {enrichment.summary && (
                    <div>
                      <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">About</h5>
                      <p className="text-sm leading-relaxed">{enrichment.summary}</p>
                    </div>
                  )}
                  {(enrichment.personLocation || enrichment.keyInterests || enrichment.linkedinUrl) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {enrichment.personLocation && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="text-person-location">
                          <MapPin className="w-3 h-3" />
                          {enrichment.personLocation}
                        </span>
                      )}
                      {enrichment.linkedinUrl && (
                        <a
                          href={enrichment.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-xs text-primary hover:underline underline-offset-2"
                          data-testid="link-linkedin"
                        >
                          <Linkedin className="w-3 h-3" />
                          LinkedIn Profile
                        </a>
                      )}
                    </div>
                  )}
                  {enrichment.keyInterests && (
                    <div>
                      <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Key Interests</h5>
                      <div className="flex flex-wrap gap-1.5">
                        {enrichment.keyInterests.split(",").map((interest, i) => (
                          <Badge key={i} variant="secondary" className="text-xs" data-testid={`badge-interest-${i}`}>
                            {interest.trim()}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {enrichment.companySummary && (
                    <div>
                      <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Company</h5>
                      <p className="text-sm leading-relaxed">{enrichment.companySummary}</p>
                      {(enrichment.companyLocation || enrichment.companyWebsite) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-1.5">
                          {enrichment.companyLocation && (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="text-company-location">
                              <MapPin className="w-3 h-3" />
                              {enrichment.companyLocation}
                            </span>
                          )}
                          {enrichment.companyWebsite && (
                            <a
                              href={enrichment.companyWebsite}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 text-xs text-primary hover:underline underline-offset-2"
                              data-testid="link-company-website"
                            >
                              <Globe className="w-3 h-3" />
                              {enrichment.companyWebsite.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {enrichment.citations && enrichment.citations.length > 0 && (
                    <div>
                      <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Sources</h5>
                      <div className="space-y-0.5">
                        {enrichment.citations.map((url, i) => (
                          <a
                            key={i}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary hover:underline underline-offset-2 block truncate"
                            data-testid={`link-citation-${i}`}
                          >
                            {url}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : !enrichMutation.isPending ? (
                <p className="text-sm text-muted-foreground">
                  Click "Search with AI" to get additional information about this speaker and their company.
                </p>
              ) : null}
            </div>

            <Separator />
            <div>
              <h4 className="text-sm font-medium mb-3">
                Events
                <span className="text-muted-foreground font-normal ml-1">({events.length})</span>
              </h4>

              {events.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">No events found for this speaker.</p>
              ) : (
                <ScrollArea className="max-h-[40vh]">
                  <div className="space-y-4">
                    {Object.entries(eventsByDate).map(([date, dayEvents]) => (
                      <div key={date}>
                        <div className="flex items-center gap-2 mb-2">
                          <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                          <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            {date}
                          </h5>
                        </div>
                        <div className="space-y-1">
                          {dayEvents.map((event) => (
                            <div
                              key={event.id}
                              className="flex items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
                              onClick={() => onEventClick(event)}
                              data-testid={`speaker-event-${event.eventId}`}
                            >
                              <div className="text-xs text-muted-foreground w-24 shrink-0 tabular-nums">
                                {event.startTime || "TBD"}
                                {event.endTime && ` - ${event.endTime}`}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate">{event.title}</p>
                                {event.venue && (
                                  <p className="text-xs text-muted-foreground">{formatVenueDisplay(event)}</p>
                                )}
                              </div>
                              {event.eventType && (
                                <Badge variant="secondary" className="text-xs shrink-0">
                                  {event.eventType}
                                </Badge>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CompanyDialog({
  companyName,
  open,
  onOpenChange,
  onEventClick,
  onSpeakerClick,
}: {
  companyName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEventClick: (event: SxswEvent) => void;
  onSpeakerClick: (speakerName: string) => void;
}) {
  const companyQuery = useQuery<{
    company: string;
    speakers: SpeakerInfo[];
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }>({
    queryKey: ["/api/companies/search", companyName],
    queryFn: async () => {
      const res = await fetch(`/api/companies/search?company=${encodeURIComponent(companyName)}`);
      if (!res.ok) throw new Error("Failed to fetch company details");
      return res.json();
    },
    enabled: open && !!companyName,
  });

  const enrichMutation = useMutation({
    mutationFn: async () => {
      const speakers = companyQuery.data?.speakers || [];
      const res = await apiRequest("POST", "/api/companies/enrich", {
        company: companyName,
        speakerName: speakers[0]?.name || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/companies/search", companyName] });
    },
  });

  const speakers = companyQuery.data?.speakers || [];
  const events = companyQuery.data?.events || [];
  const enrichment = companyQuery.data?.enrichment;

  const eventsByDate: Record<string, SxswEvent[]> = {};
  events.forEach((e) => {
    const day = e.date || "TBD";
    if (!eventsByDate[day]) eventsByDate[day] = [];
    eventsByDate[day].push(e);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight pr-6 flex items-center gap-2">
            <Building2 className="w-5 h-5 shrink-0" />
            {companyName}
          </DialogTitle>
        </DialogHeader>

        {companyQuery.isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-4 mt-2">
            {enrichment?.companySummary && (
              <div>
                <h4 className="text-sm font-medium mb-2">About</h4>
                <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                  {enrichment.companySummary}
                </p>
              </div>
            )}

            {enrichment && (enrichment.companyLocation || enrichment.companyWebsite) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {enrichment.companyLocation && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="text-company-dialog-location">
                    <MapPin className="w-3 h-3" />
                    {enrichment.companyLocation}
                  </span>
                )}
                {enrichment.companyWebsite && (
                  <a
                    href={enrichment.companyWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs text-primary hover:underline underline-offset-2"
                    data-testid="link-company-dialog-website"
                  >
                    <Globe className="w-3 h-3" />
                    {enrichment.companyWebsite.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                  </a>
                )}
              </div>
            )}

            {enrichment?.summary && (
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {enrichment.summary.split("|").map((part, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {part.trim()}
                  </span>
                ))}
              </div>
            )}

            {enrichment?.keyInterests && (
              <div>
                <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Key Products & Services</h5>
                <div className="flex flex-wrap gap-1.5">
                  {enrichment.keyInterests.split(",").map((item, i) => (
                    <Badge key={i} variant="secondary" className="text-xs" data-testid={`badge-company-product-${i}`}>
                      {item.trim()}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {enrichment?.citations && enrichment.citations.length > 0 && (
              <div>
                <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Sources</h5>
                <div className="space-y-0.5">
                  {enrichment.citations.map((url, i) => (
                    <a
                      key={i}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline underline-offset-2 block truncate"
                      data-testid={`link-company-citation-${i}`}
                    >
                      {url}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {!enrichment && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <h4 className="text-sm font-medium flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    AI Company Info
                  </h4>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => enrichMutation.mutate()}
                    disabled={enrichMutation.isPending}
                    data-testid="button-enrich-company"
                  >
                    {enrichMutation.isPending ? (
                      <Loader2 className="w-3 h-3 mr-1.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3 mr-1.5" />
                    )}
                    {enrichMutation.isPending ? "Searching..." : "Search with AI"}
                  </Button>
                </div>
                {enrichMutation.isError && (
                  <p className="text-sm text-destructive mb-2">
                    {(enrichMutation.error as Error)?.message || "Failed to enrich company info."}
                  </p>
                )}
                <p className="text-sm text-muted-foreground">
                  Click "Search with AI" to get detailed information about this company, including their website.
                </p>
              </div>
            )}

            <Separator />
            <div>
              <h4 className="text-sm font-medium mb-3">
                People at {companyName}
                <span className="text-muted-foreground font-normal ml-1">({speakers.length})</span>
              </h4>

              {speakers.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">No speakers found from this company.</p>
              ) : (
                <div className="space-y-2">
                  {speakers.map((speaker, i) => (
                    <div
                      key={speaker.name}
                      className="flex items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
                      onClick={() => onSpeakerClick(speaker.name)}
                      data-testid={`company-speaker-${i}`}
                    >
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
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-primary">{speaker.name}</p>
                        {speaker.title && (
                          <p className="text-xs text-muted-foreground">{speaker.title}</p>
                        )}
                      </div>
                      {speaker.speakerType && (
                        <Badge variant="secondary" className="text-xs shrink-0">{speaker.speakerType}</Badge>
                      )}
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Separator />
            <div>
              <h4 className="text-sm font-medium mb-3">
                Events
                <span className="text-muted-foreground font-normal ml-1">({events.length})</span>
              </h4>

              {events.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">No events found for this company.</p>
              ) : (
                <ScrollArea className="max-h-[40vh]">
                  <div className="space-y-4">
                    {Object.entries(eventsByDate).map(([date, dayEvents]) => (
                      <div key={date}>
                        <div className="flex items-center gap-2 mb-2">
                          <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                          <h5 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            {date}
                          </h5>
                        </div>
                        <div className="space-y-1">
                          {dayEvents.map((event) => (
                            <div
                              key={event.id}
                              className="flex items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
                              onClick={() => onEventClick(event)}
                              data-testid={`company-event-${event.eventId}`}
                            >
                              <div className="text-xs text-muted-foreground w-24 shrink-0 tabular-nums">
                                {event.startTime || "TBD"}
                                {event.endTime && ` - ${event.endTime}`}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate">{event.title}</p>
                                {event.venue && (
                                  <p className="text-xs text-muted-foreground">{formatVenueDisplay(event)}</p>
                                )}
                              </div>
                              {event.eventType && (
                                <Badge variant="secondary" className="text-xs shrink-0">
                                  {event.eventType}
                                </Badge>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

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

function EventDetailDialog({
  event,
  open,
  onOpenChange,
  onVenueClick,
  onSpeakerClick,
  onCompanyClick,
}: {
  event: SxswEvent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVenueClick: (event: SxswEvent) => void;
  onSpeakerClick: (speakerName: string) => void;
  onCompanyClick: (companyName: string) => void;
}) {
  if (!event) return null;

  const venueDisplay = formatVenueDisplay(event);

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
            {event.source === "UNOFFICIAL" && (
              <Badge variant="outline" className="border-chart-3 text-chart-3">
                Unofficial Event
              </Badge>
            )}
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

          {event.source === "UNOFFICIAL" && event.eventUrl && (
            <Button asChild data-testid="link-rsvp">
              <a
                href={event.eventUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="w-4 h-4" />
                RSVP for this event
              </a>
            </Button>
          )}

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

          {venueDisplay && (
            <button
              className="flex items-center gap-2 text-sm text-primary hover:underline underline-offset-2 cursor-pointer"
              onClick={() => onVenueClick(event)}
              data-testid="button-venue-link"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{venueDisplay}</span>
              {event.venueAddress && (
                <span className="text-muted-foreground font-normal ml-1">
                  ({event.venueAddress})
                </span>
              )}
            </button>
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
                    <div
                      key={i}
                      className="flex items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
                      onClick={() => onSpeakerClick(speaker.name)}
                      data-testid={`button-speaker-${i}`}
                    >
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
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-primary">{speaker.name}</p>
                        {(speaker.title || speaker.company) && (
                          <p className="text-xs text-muted-foreground">
                            {speaker.title}
                            {speaker.title && speaker.company && " at "}
                            {speaker.company && (
                              <button
                                className="text-primary hover:underline underline-offset-2 cursor-pointer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCompanyClick(speaker.company!);
                                }}
                                data-testid={`button-company-${i}`}
                              >
                                {speaker.company}
                              </button>
                            )}
                          </p>
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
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
                {event.source === "UNOFFICIAL" ? "View RSVP page" : "View on SXSW"}
                <ChevronRight className="w-3 h-3" />
              </a>
            </>
          )}

          {event.source === "UNOFFICIAL" && event.presentedBy && (
            <>
              <Separator />
              <p className="text-xs text-muted-foreground">
                Source: rsvpatx.com
              </p>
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
  const [filterTrack, setFilterTrack] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string | null>(null);
  const [filterSource, setFilterSource] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<SxswEvent | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [venueOpen, setVenueOpen] = useState(false);
  const [speakerOpen, setSpeakerOpen] = useState(false);
  const [selectedSpeaker, setSelectedSpeaker] = useState<string>("");
  const [companyOpen, setCompanyOpen] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<string>("");
  const [selectedVenue, setSelectedVenue] = useState<{
    building: string;
    address?: string | null;
    lat?: string | null;
    lon?: string | null;
  } | null>(null);

  const eventsQuery = useQuery<SxswEvent[]>({
    queryKey: ["/api/events"],
    refetchInterval: 5000,
  });

  const statsQuery = useQuery<{
    totalEvents: number;
    uploadedEvents: number;
    uniqueTracks: number;
    uniqueTypes: number;
    uniquePresenters: number;
    uniqueCompanies: number;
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

  const uploadMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/r2/upload-all");
      return (await res.json()) as {
        events: { uploaded: number; errors: number };
        people: { uploaded: number; errors: number };
        companies: { uploaded: number; errors: number };
      };
    },
    onSuccess: (data) => {
      toast({
        title: "R2 Sync Complete",
        description: `Events: ${data.events.uploaded}, People: ${data.people.uploaded}, Companies: ${data.companies.uploaded} uploaded`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/r2/status"] });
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
  const r2Status = r2StatusQuery.data;
  const job = jobQuery.data;
  const isRunning = job?.status === "running" || job?.status === "scraping_details" || job?.status === "running_unofficial";

  const filteredEvents = events.filter((e) => {
    if (filterSource === "official" && e.source === "UNOFFICIAL") return false;
    if (filterSource === "unofficial" && e.source !== "UNOFFICIAL") return false;
    if (filterTrack && !e.tracks?.includes(filterTrack)) return false;
    if (filterType && e.eventType !== filterType) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.description?.toLowerCase().includes(q) ||
      e.venue?.toLowerCase().includes(q) ||
      e.venueBuilding?.toLowerCase().includes(q) ||
      e.eventType?.toLowerCase().includes(q) ||
      e.tags?.some((t) => t.toLowerCase().includes(q)) ||
      e.tracks?.some((t) => t.toLowerCase().includes(q)) ||
      e.speakers?.some((s) => s.name.toLowerCase().includes(q))
    );
  });

  const progress = job && job.totalEvents
    ? Math.round((job.scrapedEvents! / job.totalEvents) * 100)
    : 0;

  const handleVenueClick = useCallback((event: SxswEvent) => {
    if (!event.venueBuilding) return;
    setSelectedVenue({
      building: event.venueBuilding,
      address: event.venueAddress,
      lat: event.venueLat,
      lon: event.venueLon,
    });
    setDetailOpen(false);
    setVenueOpen(true);
  }, []);

  const handleVenueEventClick = useCallback((event: SxswEvent) => {
    setSelectedEvent(event);
    setVenueOpen(false);
    setDetailOpen(true);
  }, []);

  const handleSpeakerClick = useCallback((speakerName: string) => {
    setSelectedSpeaker(speakerName);
    setDetailOpen(false);
    setSpeakerOpen(true);
  }, []);

  const handleSpeakerEventClick = useCallback((event: SxswEvent) => {
    setSelectedEvent(event);
    setSpeakerOpen(false);
    setDetailOpen(true);
  }, []);

  const handleCompanyClick = useCallback((companyName: string) => {
    setSelectedCompany(companyName);
    setDetailOpen(false);
    setSpeakerOpen(false);
    setCompanyOpen(true);
  }, []);

  const handleCompanyEventClick = useCallback((event: SxswEvent) => {
    setSelectedEvent(event);
    setCompanyOpen(false);
    setDetailOpen(true);
  }, []);

  const handleCompanySpeakerClick = useCallback((speakerName: string) => {
    setSelectedSpeaker(speakerName);
    setCompanyOpen(false);
    setSpeakerOpen(true);
  }, []);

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
              <Button
                onClick={() => scrapeMutation.mutate()}
                disabled={isRunning || scrapeMutation.isPending}
                data-testid="button-start-scrape"
              >
                {isRunning && job?.status !== "running_unofficial" ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 mr-2" />
                )}
                Official Scrape
              </Button>
              <Button
                variant="outline"
                onClick={() => unofficialScrapeMutation.mutate()}
                disabled={isRunning || unofficialScrapeMutation.isPending}
                data-testid="button-start-unofficial-scrape"
              >
                {job?.status === "running_unofficial" ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Globe className="w-4 h-4 mr-2" />
                )}
                Unofficial Scrape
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
                {uploadMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4 mr-2" />
                )}
                Sync to R2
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
                  {job.status === "running_unofficial"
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
          <StatCard
            label="Presenters"
            value={stats?.uniquePresenters || 0}
            icon={Users}
            accent="bg-chart-1"
            onClick={() => { setBrowseType("presenters"); setBrowseOpen(true); }}
          />
          <StatCard
            label="Companies"
            value={stats?.uniqueCompanies || 0}
            icon={Building2}
            accent="bg-chart-5"
            onClick={() => { setBrowseType("companies"); setBrowseOpen(true); }}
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

        <div>
          <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold">
                Events{" "}
                <span className="text-muted-foreground font-normal text-base">
                  ({filteredEvents.length})
                </span>
              </h2>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant={filterSource === null ? "default" : "outline"}
                  onClick={() => setFilterSource(null)}
                  data-testid="button-filter-all"
                >
                  All
                </Button>
                <Button
                  size="sm"
                  variant={filterSource === "official" ? "default" : "outline"}
                  onClick={() => setFilterSource("official")}
                  data-testid="button-filter-official"
                >
                  Official
                </Button>
                <Button
                  size="sm"
                  variant={filterSource === "unofficial" ? "default" : "outline"}
                  onClick={() => setFilterSource("unofficial")}
                  data-testid="button-filter-unofficial"
                >
                  Unofficial
                </Button>
              </div>
              {filterTrack && (
                <Badge variant="default" className="gap-1" data-testid="badge-filter-track">
                  <Tag className="w-3 h-3" />
                  {filterTrack}
                  <button onClick={() => setFilterTrack(null)} data-testid="button-clear-track-filter">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
              {filterType && (
                <Badge variant="default" className="gap-1" data-testid="badge-filter-type">
                  <Calendar className="w-3 h-3" />
                  {filterType}
                  <button onClick={() => setFilterType(null)} data-testid="button-clear-type-filter">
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
                    {filterTrack || filterType ? "Try clearing the active filter." : "Try a different search term."}
                  </p>
                </>
              )}
            </Card>
          ) : (
            <ScrollArea className="h-[calc(100vh-420px)]">
              <div className="space-y-2">
                {filteredEvents.map((event) => {
                  const venueDisplay = formatVenueDisplay(event);
                  return (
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
                                  handleVenueClick(event);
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
          )}
        </div>
      </main>

      <EventDetailDialog
        event={selectedEvent}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onVenueClick={handleVenueClick}
        onSpeakerClick={handleSpeakerClick}
        onCompanyClick={handleCompanyClick}
      />

      {selectedVenue && (
        <VenueDialog
          venueBuilding={selectedVenue.building}
          venueAddress={selectedVenue.address}
          venueLat={selectedVenue.lat}
          venueLon={selectedVenue.lon}
          open={venueOpen}
          onOpenChange={setVenueOpen}
          onEventClick={handleVenueEventClick}
        />
      )}

      {selectedSpeaker && (
        <SpeakerDialog
          speakerName={selectedSpeaker}
          open={speakerOpen}
          onOpenChange={setSpeakerOpen}
          onEventClick={handleSpeakerEventClick}
          onCompanyClick={handleCompanyClick}
        />
      )}

      {selectedCompany && (
        <CompanyDialog
          companyName={selectedCompany}
          open={companyOpen}
          onOpenChange={setCompanyOpen}
          onEventClick={handleCompanyEventClick}
          onSpeakerClick={handleCompanySpeakerClick}
        />
      )}

      <BrowseDialog
        browseType={browseType}
        open={browseOpen}
        onOpenChange={setBrowseOpen}
        onSpeakerClick={(name) => {
          setBrowseOpen(false);
          setSelectedSpeaker(name);
          setSpeakerOpen(true);
        }}
        onCompanyClick={(name) => {
          setBrowseOpen(false);
          setSelectedCompany(name);
          setCompanyOpen(true);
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
