import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Calendar,
  MapPin,
  Users,
  Clock,
  ChevronRight,
  Loader2,
  Navigation,
  Briefcase,
  ExternalLink,
  Sparkles,
  Building2,
  Globe,
  Linkedin,
  CheckCircle2,
} from "lucide-react";
import type { SxswEvent, SpeakerInfo, SpeakerEnrichment } from "@shared/schema";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export function formatVenueDisplay(event: SxswEvent): string {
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

export function VenueDialog({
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

export function SpeakerDialog({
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

export function CompanyDialog({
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

export function EventDetailDialog({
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

export function useDialogState() {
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

  const handleEventClick = useCallback((event: SxswEvent) => {
    setSelectedEvent(event);
    setDetailOpen(true);
  }, []);

  const handleVenueClick = useCallback((event: SxswEvent) => {
    setSelectedVenue({
      building: event.venueBuilding || event.venue || "",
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

  return {
    selectedEvent,
    detailOpen,
    setDetailOpen,
    venueOpen,
    setVenueOpen,
    speakerOpen,
    setSpeakerOpen,
    selectedSpeaker,
    companyOpen,
    setCompanyOpen,
    selectedCompany,
    selectedVenue,
    handleEventClick,
    handleVenueClick,
    handleVenueEventClick,
    handleSpeakerClick,
    handleSpeakerEventClick,
    handleCompanyClick,
    handleCompanyEventClick,
    handleCompanySpeakerClick,
  };
}

export function DialogStack({
  state,
}: {
  state: ReturnType<typeof useDialogState>;
}) {
  return (
    <>
      <EventDetailDialog
        event={state.selectedEvent}
        open={state.detailOpen}
        onOpenChange={state.setDetailOpen}
        onVenueClick={state.handleVenueClick}
        onSpeakerClick={state.handleSpeakerClick}
        onCompanyClick={state.handleCompanyClick}
      />
      {state.selectedVenue && (
        <VenueDialog
          venueBuilding={state.selectedVenue.building}
          venueAddress={state.selectedVenue.address}
          venueLat={state.selectedVenue.lat}
          venueLon={state.selectedVenue.lon}
          open={state.venueOpen}
          onOpenChange={state.setVenueOpen}
          onEventClick={state.handleVenueEventClick}
        />
      )}
      <SpeakerDialog
        speakerName={state.selectedSpeaker}
        open={state.speakerOpen}
        onOpenChange={state.setSpeakerOpen}
        onEventClick={state.handleSpeakerEventClick}
        onCompanyClick={state.handleCompanyClick}
      />
      <CompanyDialog
        companyName={state.selectedCompany}
        open={state.companyOpen}
        onOpenChange={state.setCompanyOpen}
        onEventClick={state.handleCompanyEventClick}
        onSpeakerClick={state.handleCompanySpeakerClick}
      />
    </>
  );
}
