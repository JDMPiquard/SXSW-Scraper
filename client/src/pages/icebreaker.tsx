import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import {
  Loader2,
  MessageCircle,
  HelpCircle,
  Gift,
  Sparkles,
  Search,
  User,
  Building2,
  Copy,
  Check,
  ExternalLink,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface IcebreakerResult {
  type: "casual" | "panel_question" | "value_first";
  title: string;
  message: string;
  context: string;
}

interface IcebreakerResponse {
  icebreakers: IcebreakerResult[];
  userContext: { name: string; role?: string; company?: string };
  speakerContext: { name: string; role?: string; company?: string };
  usedPerplexity: boolean;
  sourceLinks: string[];
}

interface PresenterOption {
  name: string;
  title?: string;
  company?: string;
  imageUrl?: string;
  eventCount: number;
  entityId?: number;
}

const typeConfig = {
  casual: {
    icon: MessageCircle,
    label: "Casual & Warm",
    color: "bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800",
    badgeVariant: "secondary" as const,
  },
  panel_question: {
    icon: HelpCircle,
    label: "Panel Question",
    color: "bg-purple-50 dark:bg-purple-950 border-purple-200 dark:border-purple-800",
    badgeVariant: "secondary" as const,
  },
  value_first: {
    icon: Gift,
    label: "Value-First",
    color: "bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800",
    badgeVariant: "secondary" as const,
  },
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleCopy}
      className="h-7 px-2"
      data-testid="button-copy-icebreaker"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-green-600" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
    </Button>
  );
}

function IcebreakerCard({ icebreaker }: { icebreaker: IcebreakerResult }) {
  const config = typeConfig[icebreaker.type];
  const Icon = config.icon;

  return (
    <Card className={`p-5 border ${config.color}`} data-testid={`card-icebreaker-${icebreaker.type}`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 shrink-0" />
          <Badge variant={config.badgeVariant}>{config.label}</Badge>
          <span className="text-sm font-medium">{icebreaker.title}</span>
        </div>
        <CopyButton text={icebreaker.message} />
      </div>
      <p className="text-sm leading-relaxed mb-3" data-testid={`text-icebreaker-message-${icebreaker.type}`}>
        "{icebreaker.message}"
      </p>
      <p className="text-xs text-muted-foreground italic" data-testid={`text-icebreaker-context-${icebreaker.type}`}>
        {icebreaker.context}
      </p>
    </Card>
  );
}

export default function IcebreakerPage() {
  const { profile } = useAuth();
  const { toast } = useToast();

  const [speakerName, setSpeakerName] = useState("");
  const [speakerCompany, setSpeakerCompany] = useState("");
  const [speakerId, setSpeakerId] = useState<number | undefined>(undefined);
  const [customQuery, setCustomQuery] = useState("");
  const [usePerplexity, setUsePerplexity] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);

  const presentersQuery = useQuery<{
    presenters: PresenterOption[];
    total: number;
  }>({
    queryKey: ["/api/presenters", `?search=${searchTerm}&limit=8`],
    enabled: searchTerm.length >= 2,
  });

  const icebreakerMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/icebreaker", {
        userId: profile?.id || undefined,
        speakerName,
        speakerCompany: speakerCompany || undefined,
        speakerId: speakerId || undefined,
        query: customQuery || undefined,
        usePerplexity,
      });
      return (await res.json()) as IcebreakerResponse;
    },
    onError: (err: Error) => {
      toast({
        title: "Failed to generate icebreakers",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const handleSelectPresenter = (p: PresenterOption) => {
    setSpeakerName(p.name);
    setSpeakerCompany(p.company || "");
    setSpeakerId(p.entityId || undefined);
    setSearchTerm("");
    setShowSuggestions(false);
  };

  const handleGenerate = () => {
    if (!speakerName.trim()) {
      toast({
        title: "Speaker name required",
        description: "Please enter the name of the person you want to connect with.",
        variant: "destructive",
      });
      return;
    }
    icebreakerMutation.mutate();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold flex items-center gap-2 mb-2" data-testid="text-icebreaker-title">
          <Sparkles className="h-6 w-6" />
          Icebreaker Generator
        </h1>
        <p className="text-muted-foreground" data-testid="text-icebreaker-subtitle">
          Get personalized conversation starters to help you connect with speakers and attendees.
        </p>
      </div>

      <Card className="p-6 mb-6">
        <div className="space-y-5">
          <div className="relative">
            <Label htmlFor="speaker-search" className="text-sm font-medium mb-1.5 block">
              Who do you want to connect with?
            </Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="speaker-search"
                placeholder="Search speakers or type a name..."
                value={showSuggestions ? searchTerm : speakerName}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!showSuggestions) {
                    setSpeakerName(val);
                    setSpeakerId(undefined);
                    setSearchTerm(val);
                    if (val.length >= 2) setShowSuggestions(true);
                  } else {
                    setSearchTerm(val);
                  }
                }}
                onFocus={() => {
                  if (speakerName.length >= 2) {
                    setSearchTerm(speakerName);
                    setShowSuggestions(true);
                  }
                }}
                className="pl-9"
                data-testid="input-speaker-name"
              />
            </div>

            {showSuggestions && searchTerm.length >= 2 && (
              <Card className="absolute z-20 w-full mt-1 max-h-56 overflow-y-auto shadow-lg" data-testid="list-speaker-suggestions">
                {presentersQuery.isLoading ? (
                  <div className="p-3 flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Searching...
                  </div>
                ) : presentersQuery.data?.presenters?.length ? (
                  <div className="py-1">
                    {presentersQuery.data.presenters.map((p) => (
                      <button
                        key={p.name}
                        className="w-full text-left px-3 py-2 hover:bg-accent flex items-center gap-3 text-sm"
                        onClick={() => handleSelectPresenter(p)}
                        data-testid={`button-select-speaker-${p.name.replace(/\s/g, "-").toLowerCase()}`}
                      >
                        <User className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{p.name}</div>
                          {(p.title || p.company) && (
                            <div className="text-xs text-muted-foreground truncate">
                              {[p.title, p.company].filter(Boolean).join(" at ")}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 text-sm text-muted-foreground">
                    No speakers found. You can still type a name manually.
                  </div>
                )}
                <button
                  className="w-full text-left px-3 py-2 border-t text-sm text-muted-foreground hover:bg-accent"
                  onClick={() => {
                    setSpeakerName(searchTerm);
                    setSpeakerId(undefined);
                    setShowSuggestions(false);
                  }}
                  data-testid="button-use-custom-name"
                >
                  Use "{searchTerm}" as entered
                </button>
              </Card>
            )}
          </div>

          <div>
            <Label htmlFor="speaker-company" className="text-sm font-medium mb-1.5 block">
              Their company (optional)
            </Label>
            <div className="relative">
              <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="speaker-company"
                placeholder="e.g. Google, OpenAI..."
                value={speakerCompany}
                onChange={(e) => setSpeakerCompany(e.target.value)}
                className="pl-9"
                data-testid="input-speaker-company"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="custom-query" className="text-sm font-medium mb-1.5 block">
              Any extra context? (optional)
            </Label>
            <Textarea
              id="custom-query"
              placeholder="e.g. I'm looking for a potential investor, keep it casual / I want to ask about their work on AI safety..."
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              rows={2}
              data-testid="input-custom-query"
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Switch
                id="use-perplexity"
                checked={usePerplexity}
                onCheckedChange={setUsePerplexity}
                data-testid="switch-perplexity"
              />
              <Label htmlFor="use-perplexity" className="text-sm cursor-pointer">
                Search for recent news about them
              </Label>
            </div>

            <Button
              onClick={handleGenerate}
              disabled={icebreakerMutation.isPending || !speakerName.trim()}
              className="gap-2"
              data-testid="button-generate-icebreakers"
            >
              {icebreakerMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Icebreakers
                </>
              )}
            </Button>
          </div>
        </div>
      </Card>

      {icebreakerMutation.isPending && (
        <div className="space-y-4" data-testid="loading-icebreakers">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <Skeleton className="h-5 w-5 rounded" />
                <Skeleton className="h-5 w-24 rounded" />
                <Skeleton className="h-5 w-32 rounded" />
              </div>
              <Skeleton className="h-4 w-full mb-2 rounded" />
              <Skeleton className="h-4 w-3/4 mb-3 rounded" />
              <Skeleton className="h-3 w-2/3 rounded" />
            </Card>
          ))}
        </div>
      )}

      {icebreakerMutation.data && !icebreakerMutation.isPending && (
        <div>
          <div className="flex items-center gap-3 mb-4 text-sm text-muted-foreground" data-testid="text-icebreaker-meta">
            <span>
              <strong>{icebreakerMutation.data.userContext.name}</strong>
              {icebreakerMutation.data.userContext.company &&
                ` (${icebreakerMutation.data.userContext.company})`}
            </span>
            <span>&rarr;</span>
            <span>
              <strong>{icebreakerMutation.data.speakerContext.name}</strong>
              {icebreakerMutation.data.speakerContext.company &&
                ` (${icebreakerMutation.data.speakerContext.company})`}
            </span>
            {icebreakerMutation.data.usedPerplexity && (
              <Badge variant="outline" className="ml-auto text-xs">
                <Search className="h-3 w-3 mr-1" />
                News-enhanced
              </Badge>
            )}
          </div>

          <div className="space-y-4" data-testid="list-icebreakers">
            {icebreakerMutation.data.icebreakers.map((ib) => (
              <IcebreakerCard key={ib.type} icebreaker={ib} />
            ))}
          </div>

          {icebreakerMutation.data.sourceLinks.length > 0 && (
            <Card className="p-4 mt-5 border border-dashed" data-testid="card-source-links">
              <div className="flex items-center gap-2 mb-3">
                <ExternalLink className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">Sources</span>
                <span className="text-xs text-muted-foreground">
                  ({icebreakerMutation.data.sourceLinks.length} references used)
                </span>
              </div>
              <ul className="space-y-1.5">
                {icebreakerMutation.data.sourceLinks.map((link, idx) => {
                  let displayUrl = link;
                  try {
                    const url = new URL(link);
                    displayUrl = url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "");
                    if (displayUrl.length > 70) displayUrl = displayUrl.substring(0, 67) + "...";
                  } catch {}
                  return (
                    <li key={idx}>
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1.5"
                        data-testid={`link-source-${idx}`}
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        {displayUrl}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      )}

      {!icebreakerMutation.data && !icebreakerMutation.isPending && (
        <div className="text-center py-12 text-muted-foreground" data-testid="text-icebreaker-empty">
          <MessageCircle className="h-12 w-12 mx-auto mb-4 opacity-30" />
          <p className="text-sm">
            Search for a speaker above and generate personalized icebreakers to help you start a conversation.
          </p>
        </div>
      )}
    </div>
  );
}