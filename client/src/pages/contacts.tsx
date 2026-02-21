import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  UserPlus,
  Mail,
  Building2,
  Globe,
  Phone,
  User,
  MapPin,
  Briefcase,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Linkedin,
  Twitter,
  Newspaper,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface NewsItem {
  headline: string;
  summary: string;
  source?: string;
  url?: string;
  date?: string;
}

interface ContactEnrichmentData {
  personSummary?: string;
  personRole?: string;
  personLocation?: string;
  keyInterests?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  companySummary?: string;
  companyIndustry?: string;
  companySize?: string;
  companyLocation?: string;
  companyWebsite?: string;
  companyLinkedin?: string;
  personNews?: NewsItem[];
  companyNews?: NewsItem[];
  newsCitations?: string[];
}

interface Contact {
  id: string;
  email: string;
  emailLocal: string;
  emailDomain: string;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
  companyUrl: string | null;
  phone: string | null;
  enrichmentData: ContactEnrichmentData | null;
  enrichmentStatus: string;
  enrichmentCitations: string[] | null;
  createdAt: string;
  enrichedAt: string | null;
}

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case "completed":
      return (
        <Badge variant="secondary" className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200" data-testid="badge-status-completed">
          <CheckCircle2 className="h-3 w-3 mr-1" /> Enriched
        </Badge>
      );
    case "enriching":
      return (
        <Badge variant="secondary" className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200" data-testid="badge-status-enriching">
          <Loader2 className="h-3 w-3 mr-1 animate-spin" /> Enriching...
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" data-testid="badge-status-failed">
          <AlertCircle className="h-3 w-3 mr-1" /> Failed
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" data-testid="badge-status-pending">
          <Clock className="h-3 w-3 mr-1" /> Pending
        </Badge>
      );
  }
}

function NewsSection({ title, icon, news, contactId, type }: { title: string; icon: React.ReactNode; news: NewsItem[]; contactId: string; type: string }) {
  if (!news || news.length === 0) return null;

  return (
    <div className="space-y-2">
      <h5 className="text-sm font-semibold flex items-center gap-2">
        {icon} {title}
      </h5>
      <div className="space-y-2">
        {news.map((item, i) => (
          <div key={i} className="bg-muted/50 rounded-lg p-3 space-y-1" data-testid={`card-news-${type}-${contactId}-${i}`}>
            <div className="flex items-start justify-between gap-2">
              <h6 className="text-sm font-medium leading-tight">{item.headline}</h6>
              {item.date && (
                <span className="text-xs text-muted-foreground whitespace-nowrap">{item.date}</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">{item.summary}</p>
            <div className="flex items-center gap-2 text-xs">
              {item.source && (
                <span className="text-muted-foreground">{item.source}</span>
              )}
              {item.url && (
                <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline flex items-center gap-0.5">
                  <ExternalLink className="h-2.5 w-2.5" /> Read more
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EnrichmentCard({ contact }: { contact: Contact }) {
  const data = contact.enrichmentData;

  if (!data) {
    if (contact.enrichmentStatus === "enriching" || contact.enrichmentStatus === "pending") {
      return (
        <Card className="p-4 space-y-3" data-testid={`card-enrichment-loading-${contact.id}`}>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </Card>
      );
    }
    return null;
  }

  return (
    <Card className="p-5 space-y-4" data-testid={`card-enrichment-${contact.id}`}>
      <div className="space-y-4">
        {(data.personSummary || data.personRole) && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <User className="h-4 w-4 text-primary" /> Person Profile
            </h4>
            {data.personRole && (
              <p className="text-sm text-muted-foreground flex items-center gap-1">
                <Briefcase className="h-3 w-3" /> {data.personRole}
              </p>
            )}
            {data.personLocation && (
              <p className="text-sm text-muted-foreground flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {data.personLocation}
              </p>
            )}
            {data.personSummary && (
              <p className="text-sm leading-relaxed" data-testid={`text-person-summary-${contact.id}`}>{data.personSummary}</p>
            )}
            {data.keyInterests && (
              <div className="flex flex-wrap gap-1">
                {data.keyInterests.split(",").map((interest, i) => (
                  <Badge key={i} variant="secondary" className="text-xs" data-testid={`badge-interest-${contact.id}-${i}`}>
                    {interest.trim()}
                  </Badge>
                ))}
              </div>
            )}
            <div className="flex gap-2 flex-wrap">
              {data.linkedinUrl && (
                <a href={data.linkedinUrl} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline flex items-center gap-1" data-testid={`link-linkedin-${contact.id}`}>
                  <Linkedin className="h-3 w-3" /> LinkedIn
                </a>
              )}
              {data.twitterUrl && (
                <a href={data.twitterUrl} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline flex items-center gap-1" data-testid={`link-twitter-${contact.id}`}>
                  <Twitter className="h-3 w-3" /> Twitter/X
                </a>
              )}
            </div>
          </div>
        )}

        {data.companySummary && (
          <div className="space-y-2 pt-3 border-t">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" /> Company Profile
            </h4>
            {data.companyIndustry && (
              <p className="text-sm text-muted-foreground">
                Industry: {data.companyIndustry}
                {data.companySize && ` | Size: ${data.companySize}`}
              </p>
            )}
            {data.companyLocation && (
              <p className="text-sm text-muted-foreground flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {data.companyLocation}
              </p>
            )}
            <p className="text-sm leading-relaxed" data-testid={`text-company-summary-${contact.id}`}>{data.companySummary}</p>
            <div className="flex gap-2 flex-wrap">
              {data.companyWebsite && (
                <a href={data.companyWebsite} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline flex items-center gap-1" data-testid={`link-company-website-${contact.id}`}>
                  <Globe className="h-3 w-3" /> Website
                </a>
              )}
              {data.companyLinkedin && (
                <a href={data.companyLinkedin} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline flex items-center gap-1" data-testid={`link-company-linkedin-${contact.id}`}>
                  <Linkedin className="h-3 w-3" /> Company LinkedIn
                </a>
              )}
            </div>
          </div>
        )}

        {((data.personNews && data.personNews.length > 0) || (data.companyNews && data.companyNews.length > 0)) && (
          <div className="space-y-3 pt-3 border-t">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-primary" /> Recent News
            </h4>
            <NewsSection
              title="Person News"
              icon={<User className="h-3.5 w-3.5 text-muted-foreground" />}
              news={data.personNews || []}
              contactId={contact.id}
              type="person"
            />
            <NewsSection
              title="Company News"
              icon={<Building2 className="h-3.5 w-3.5 text-muted-foreground" />}
              news={data.companyNews || []}
              contactId={contact.id}
              type="company"
            />
          </div>
        )}
      </div>

      {contact.enrichmentCitations && contact.enrichmentCitations.length > 0 && (
        <div className="pt-3 border-t space-y-1">
          <h5 className="text-xs font-medium text-muted-foreground">Sources ({contact.enrichmentCitations.length})</h5>
          <div className="flex flex-wrap gap-1">
            {contact.enrichmentCitations.map((url, i) => {
              let hostname = url;
              try { hostname = new URL(url).hostname.replace("www.", ""); } catch {}
              return (
                <a key={i} href={url} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-blue-500 hover:underline flex items-center gap-0.5" data-testid={`link-citation-${contact.id}-${i}`}>
                  <ExternalLink className="h-2.5 w-2.5" />
                  {hostname}
                </a>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function ContactsPage() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [companyUrl, setCompanyUrl] = useState("");
  const [phone, setPhone] = useState("");

  const contactsQuery = useQuery<Contact[]>({
    queryKey: ["/api/contacts"],
    refetchInterval: 5000,
  });

  const addContactMutation = useMutation({
    mutationFn: async (data: {
      email: string;
      firstName?: string;
      lastName?: string;
      companyName?: string;
      companyUrl?: string;
      phone?: string;
    }) => {
      const res = await apiRequest("POST", "/api/contacts", data);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Contact added", description: "The contact has been created and enrichment is processing." });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts"] });
      setEmail("");
      setFirstName("");
      setLastName("");
      setCompanyName("");
      setCompanyUrl("");
      setPhone("");
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    addContactMutation.mutate({
      email: email.trim(),
      firstName: firstName.trim() || undefined,
      lastName: lastName.trim() || undefined,
      companyName: companyName.trim() || undefined,
      companyUrl: companyUrl.trim() || undefined,
      phone: phone.trim() || undefined,
    });
  };

  const contacts = contactsQuery.data || [];

  return (
    <div className="max-w-4xl mx-auto p-4 space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-page-title">
          <UserPlus className="h-6 w-6" /> Add Contact
        </h1>
        <p className="text-muted-foreground mt-1">
          Enter an email address to automatically research and enrich the contact's profile, company, and recent news using AI.
        </p>
      </div>

      <Card className="p-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email" className="flex items-center gap-1">
              <Mail className="h-3.5 w-3.5" /> Email Address *
            </Label>
            <Input
              id="email"
              type="email"
              placeholder="jane.smith@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              data-testid="input-email"
            />
            <p className="text-xs text-muted-foreground">
              Preferably a business email address for best enrichment results.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="firstName" className="flex items-center gap-1">
                <User className="h-3.5 w-3.5" /> First Name
              </Label>
              <Input
                id="firstName"
                placeholder="Jane"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                data-testid="input-first-name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName" className="flex items-center gap-1">
                <User className="h-3.5 w-3.5" /> Last Name
              </Label>
              <Input
                id="lastName"
                placeholder="Smith"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                data-testid="input-last-name"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="companyName" className="flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" /> Company Name
              </Label>
              <Input
                id="companyName"
                placeholder="Acme Corp"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                data-testid="input-company-name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="companyUrl" className="flex items-center gap-1">
                <Globe className="h-3.5 w-3.5" /> Company URL
              </Label>
              <Input
                id="companyUrl"
                placeholder="https://acme.com"
                value={companyUrl}
                onChange={(e) => setCompanyUrl(e.target.value)}
                data-testid="input-company-url"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone" className="flex items-center gap-1">
              <Phone className="h-3.5 w-3.5" /> Phone Number
            </Label>
            <Input
              id="phone"
              type="tel"
              placeholder="+1 (555) 000-0000"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="max-w-xs"
              data-testid="input-phone"
            />
          </div>

          <Button
            type="submit"
            disabled={addContactMutation.isPending || !email.trim()}
            className="w-full sm:w-auto"
            data-testid="button-add-contact"
          >
            {addContactMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Adding...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4 mr-2" /> Add & Enrich Contact
              </>
            )}
          </Button>
        </form>
      </Card>

      {contacts.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold" data-testid="text-contacts-heading">
              Contacts ({contacts.length})
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/contacts"] })}
              data-testid="button-refresh-contacts"
            >
              <RefreshCw className={`h-4 w-4 mr-1 ${contactsQuery.isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>

          {contacts.map((contact) => (
            <Card key={contact.id} className="p-4 space-y-3" data-testid={`card-contact-${contact.id}`}>
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-medium" data-testid={`text-contact-name-${contact.id}`}>
                      {contact.firstName || contact.lastName
                        ? `${contact.firstName || ""} ${contact.lastName || ""}`.trim()
                        : contact.emailLocal}
                    </h3>
                    <StatusBadge status={contact.enrichmentStatus} />
                  </div>
                  <p className="text-sm text-muted-foreground flex items-center gap-1" data-testid={`text-contact-email-${contact.id}`}>
                    <Mail className="h-3 w-3" /> {contact.email}
                  </p>
                  <div className="flex gap-3 flex-wrap text-xs text-muted-foreground">
                    <span>Local: <code className="bg-muted px-1 rounded">{contact.emailLocal}</code></span>
                    <span>Domain: <code className="bg-muted px-1 rounded">{contact.emailDomain}</code></span>
                  </div>
                  {contact.companyName && (
                    <p className="text-sm text-muted-foreground flex items-center gap-1">
                      <Building2 className="h-3 w-3" /> {contact.companyName}
                    </p>
                  )}
                  {contact.phone && (
                    <p className="text-sm text-muted-foreground flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {contact.phone}
                    </p>
                  )}
                </div>
              </div>

              <EnrichmentCard contact={contact} />
            </Card>
          ))}
        </div>
      )}

      {contactsQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}
    </div>
  );
}
