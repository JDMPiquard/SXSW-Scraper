import { storage } from "./storage";
import { enrichSpeaker, enrichCompany, isPerplexityConfigured } from "./perplexity";
import { log } from "./index";

const ENRICHMENT_BATCH_DELAY = 1500;
const ENRICHMENT_BATCH_SIZE = 2;

async function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let enrichmentRunning = false;

interface EnrichmentErrorDetail {
  item: string;
  type: "speaker" | "company";
  error: string;
  timestamp: string;
}

interface EnrichmentProgress {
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
  errorDetails: EnrichmentErrorDetail[];
  perplexityCallsMade: number;
  perplexityCallsSucceeded: number;
  perplexityCallsFailed: number;
  message: string | null;
}

let enrichmentProgress: EnrichmentProgress = {
  phase: "idle",
  speakersEnriched: 0,
  companiesEnriched: 0,
  totalSpeakers: 0,
  totalCompanies: 0,
  errors: 0,
  types: [],
  currentItem: null,
  startedAt: null,
  completedAt: null,
  lastError: null,
  errorDetails: [],
  perplexityCallsMade: 0,
  perplexityCallsSucceeded: 0,
  perplexityCallsFailed: 0,
  message: null,
};

export function isEnrichmentRunning(): boolean {
  return enrichmentRunning;
}

export function getEnrichmentProgress(): EnrichmentProgress & { running: boolean } {
  return { running: enrichmentRunning, ...enrichmentProgress };
}

export async function autoEnrichAfterScrape(jobId: string): Promise<{
  speakersEnriched: number;
  companiesEnriched: number;
  errors: number;
}> {
  return runAutoEnrich({ jobId });
}

export async function runAutoEnrich(options?: {
  jobId?: string;
  limit?: number;
  types?: string[];
}): Promise<{
  speakersEnriched: number;
  companiesEnriched: number;
  totalUnenrichedSpeakers: number;
  totalUnenrichedCompanies: number;
  errors: number;
}> {
  if (!isPerplexityConfigured()) {
    const msg = "Perplexity API key is not configured — cannot run enrichment";
    log(msg, "enrichment");
    enrichmentProgress = {
      ...enrichmentProgress,
      phase: "error",
      message: msg,
      lastError: msg,
      completedAt: new Date().toISOString(),
    };
    return { speakersEnriched: 0, companiesEnriched: 0, totalUnenrichedSpeakers: 0, totalUnenrichedCompanies: 0, errors: 0 };
  }

  const enrichTypes = options?.types || ["speakers", "companies"];
  const doSpeakers = enrichTypes.includes("speakers");
  const doCompanies = enrichTypes.includes("companies");

  enrichmentRunning = true;
  const limit = options?.limit;
  const startTime = new Date().toISOString();

  enrichmentProgress = {
    phase: "scanning",
    speakersEnriched: 0,
    companiesEnriched: 0,
    totalSpeakers: 0,
    totalCompanies: 0,
    errors: 0,
    types: enrichTypes,
    currentItem: null,
    startedAt: startTime,
    completedAt: null,
    lastError: null,
    errorDetails: [],
    perplexityCallsMade: 0,
    perplexityCallsSucceeded: 0,
    perplexityCallsFailed: 0,
    message: "Scanning database for unenriched entries...",
  };

  const typesLabel = enrichTypes.join(", ");
  log(`Starting auto-enrichment of ${typesLabel}${limit ? ` (limit: ${limit})` : ""}...`, "enrichment");

  if (options?.jobId) {
    await storage.updateScrapeJob(options.jobId, { status: "enriching" });
  }

  let speakersEnriched = 0;
  let companiesEnriched = 0;
  let errors = 0;
  let totalProcessed = 0;
  let totalUnenrichedSpeakers = 0;
  let totalUnenrichedCompanies = 0;

  try {
    if (doSpeakers) {
      enrichmentProgress.message = `Loading all presenters and existing enrichments...`;
      const [presenters, allEnrichments] = await Promise.all([
        storage.getAllPresenters(),
        storage.getAllSpeakerEnrichments(),
      ]);

      const enrichmentKeys = new Set(
        allEnrichments.map((e) => {
          const key = e.speakerCompany
            ? `${e.speakerName}|||${e.speakerCompany}`
            : e.speakerName;
          return key.toLowerCase();
        }),
      );

      const unenrichedSpeakers: { name: string; company?: string }[] = [];
      enrichmentProgress.message = `Checking ${presenters.length} presenters against ${allEnrichments.length} existing enrichments...`;

      for (const p of presenters) {
        const key = p.company
          ? `${p.name}|||${p.company}`
          : p.name;
        if (!enrichmentKeys.has(key.toLowerCase())) {
          unenrichedSpeakers.push({ name: p.name, company: p.company });
        }
      }

      totalUnenrichedSpeakers = unenrichedSpeakers.length;
      enrichmentProgress.totalSpeakers = totalUnenrichedSpeakers;
      enrichmentProgress.phase = "speakers";
      enrichmentProgress.message = `Found ${totalUnenrichedSpeakers} unenriched speakers (out of ${presenters.length} total) — starting Perplexity API calls...`;
      log(`Found ${totalUnenrichedSpeakers} unenriched speakers to process (${presenters.length} total, ${allEnrichments.length} enrichments exist)`, "enrichment");

      if (totalUnenrichedSpeakers === 0) {
        enrichmentProgress.message = "All speakers already enriched — no Perplexity API calls needed";
        log("All speakers already enriched", "enrichment");
      }

      for (let i = 0; i < unenrichedSpeakers.length; i += ENRICHMENT_BATCH_SIZE) {
        if (limit && totalProcessed >= limit) break;

        const batch = unenrichedSpeakers.slice(i, i + ENRICHMENT_BATCH_SIZE);

        for (const speaker of batch) {
          if (limit && totalProcessed >= limit) break;

          const itemLabel = speaker.company ? `${speaker.name} (${speaker.company})` : speaker.name;
          enrichmentProgress.currentItem = itemLabel;
          enrichmentProgress.message = `Calling Perplexity API for speaker: ${itemLabel}`;
          log(`[perplexity-call] Enriching speaker: ${itemLabel}`, "enrichment");

          try {
            enrichmentProgress.perplexityCallsMade++;
            await enrichSpeaker(speaker.name, speaker.company);
            speakersEnriched++;
            totalProcessed++;
            enrichmentProgress.speakersEnriched = speakersEnriched;
            enrichmentProgress.perplexityCallsSucceeded++;
            enrichmentProgress.message = `Successfully enriched speaker: ${itemLabel} (${speakersEnriched}/${totalUnenrichedSpeakers})`;
            log(`[perplexity-ok] Enriched speaker ${speakersEnriched}/${totalUnenrichedSpeakers}: ${itemLabel}`, "enrichment");
          } catch (err: any) {
            errors++;
            totalProcessed++;
            enrichmentProgress.errors = errors;
            enrichmentProgress.perplexityCallsFailed++;
            enrichmentProgress.lastError = `Speaker "${itemLabel}": ${err.message}`;
            enrichmentProgress.errorDetails.push({
              item: itemLabel,
              type: "speaker",
              error: err.message,
              timestamp: new Date().toISOString(),
            });
            if (enrichmentProgress.errorDetails.length > 50) {
              enrichmentProgress.errorDetails = enrichmentProgress.errorDetails.slice(-50);
            }
            enrichmentProgress.message = `Failed to enrich speaker: ${itemLabel} — ${err.message}`;
            log(`[perplexity-fail] Failed to enrich speaker ${itemLabel}: ${err.message}`, "enrichment");
          }
        }

        if (i + ENRICHMENT_BATCH_SIZE < unenrichedSpeakers.length) {
          enrichmentProgress.message = `Waiting between batches... (${speakersEnriched}/${totalUnenrichedSpeakers} speakers done)`;
          await delay(ENRICHMENT_BATCH_DELAY);
        }
      }

      log(`Speaker enrichment complete: ${speakersEnriched} enriched, ${errors} errors`, "enrichment");
    }

    if (doCompanies) {
      enrichmentProgress.message = `Loading all companies and existing enrichments...`;
      const [companies, allCompanyEnrichments] = await Promise.all([
        storage.getAllCompanies(),
        storage.getAllSpeakerEnrichments(),
      ]);

      const companiesWithEnrichment = new Set(
        allCompanyEnrichments
          .filter((e) => e.companySummary)
          .map((e) => (e.speakerCompany || "").toLowerCase()),
      );

      const unenrichedCompanies: { company: string }[] = [];
      enrichmentProgress.message = `Checking ${companies.length} companies against existing enrichments...`;

      for (const c of companies) {
        if (!companiesWithEnrichment.has(c.company.toLowerCase())) {
          unenrichedCompanies.push({ company: c.company });
        }
      }

      totalUnenrichedCompanies = unenrichedCompanies.length;
      enrichmentProgress.totalCompanies = totalUnenrichedCompanies;
      enrichmentProgress.phase = "companies";
      enrichmentProgress.message = `Found ${totalUnenrichedCompanies} unenriched companies (out of ${companies.length} total) — starting Perplexity API calls...`;
      log(`Found ${totalUnenrichedCompanies} unenriched companies to process (${companies.length} total)`, "enrichment");

      if (totalUnenrichedCompanies === 0) {
        enrichmentProgress.message = "All companies already enriched — no Perplexity API calls needed";
        log("All companies already enriched", "enrichment");
      }

      for (let i = 0; i < unenrichedCompanies.length; i += ENRICHMENT_BATCH_SIZE) {
        if (limit && totalProcessed >= limit) break;

        const batch = unenrichedCompanies.slice(i, i + ENRICHMENT_BATCH_SIZE);

        for (const comp of batch) {
          if (limit && totalProcessed >= limit) break;

          enrichmentProgress.currentItem = comp.company;
          enrichmentProgress.message = `Calling Perplexity API for company: ${comp.company}`;
          log(`[perplexity-call] Enriching company: ${comp.company}`, "enrichment");

          try {
            enrichmentProgress.perplexityCallsMade++;
            await enrichCompany(comp.company);
            companiesEnriched++;
            totalProcessed++;
            enrichmentProgress.companiesEnriched = companiesEnriched;
            enrichmentProgress.perplexityCallsSucceeded++;
            enrichmentProgress.message = `Successfully enriched company: ${comp.company} (${companiesEnriched}/${totalUnenrichedCompanies})`;
            log(`[perplexity-ok] Enriched company ${companiesEnriched}/${totalUnenrichedCompanies}: ${comp.company}`, "enrichment");
          } catch (err: any) {
            errors++;
            totalProcessed++;
            enrichmentProgress.errors = errors;
            enrichmentProgress.perplexityCallsFailed++;
            enrichmentProgress.lastError = `Company "${comp.company}": ${err.message}`;
            enrichmentProgress.errorDetails.push({
              item: comp.company,
              type: "company",
              error: err.message,
              timestamp: new Date().toISOString(),
            });
            if (enrichmentProgress.errorDetails.length > 50) {
              enrichmentProgress.errorDetails = enrichmentProgress.errorDetails.slice(-50);
            }
            enrichmentProgress.message = `Failed to enrich company: ${comp.company} — ${err.message}`;
            log(`[perplexity-fail] Failed to enrich company ${comp.company}: ${err.message}`, "enrichment");
          }
        }

        if (i + ENRICHMENT_BATCH_SIZE < unenrichedCompanies.length) {
          enrichmentProgress.message = `Waiting between batches... (${companiesEnriched}/${totalUnenrichedCompanies} companies done)`;
          await delay(ENRICHMENT_BATCH_DELAY);
        }
      }
    }

    const summary = `Enrichment complete: ${speakersEnriched} speakers, ${companiesEnriched} companies enriched. ${enrichmentProgress.perplexityCallsMade} Perplexity API calls made (${enrichmentProgress.perplexityCallsSucceeded} succeeded, ${enrichmentProgress.perplexityCallsFailed} failed). ${errors} total errors.`;
    log(summary, "enrichment");

    enrichmentProgress.phase = "complete";
    enrichmentProgress.currentItem = null;
    enrichmentProgress.completedAt = new Date().toISOString();
    enrichmentProgress.message = summary;
  } catch (err: any) {
    const crashMsg = `Enrichment pipeline crashed: ${err.message}`;
    log(crashMsg, "enrichment");
    enrichmentProgress.phase = "error";
    enrichmentProgress.lastError = crashMsg;
    enrichmentProgress.completedAt = new Date().toISOString();
    enrichmentProgress.currentItem = null;
    enrichmentProgress.message = crashMsg;
  } finally {
    enrichmentRunning = false;
  }

  return { speakersEnriched, companiesEnriched, totalUnenrichedSpeakers, totalUnenrichedCompanies, errors };
}
