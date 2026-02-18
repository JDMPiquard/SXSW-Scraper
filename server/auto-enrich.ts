import { storage } from "./storage";
import { enrichSpeaker, enrichCompany, isPerplexityConfigured } from "./perplexity";
import { log } from "./index";

const ENRICHMENT_BATCH_DELAY = 1500;
const ENRICHMENT_BATCH_SIZE = 2;

async function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let enrichmentRunning = false;

export function isEnrichmentRunning(): boolean {
  return enrichmentRunning;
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
    log("Perplexity API not configured — skipping auto-enrichment", "enrichment");
    return { speakersEnriched: 0, companiesEnriched: 0, totalUnenrichedSpeakers: 0, totalUnenrichedCompanies: 0, errors: 0 };
  }

  const enrichTypes = options?.types || ["speakers", "companies"];
  const doSpeakers = enrichTypes.includes("speakers");
  const doCompanies = enrichTypes.includes("companies");

  enrichmentRunning = true;
  const limit = options?.limit;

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

  if (doSpeakers) {
    const presenters = await storage.getAllPresenters();
    const unenrichedSpeakers: { name: string; company?: string }[] = [];

    for (const p of presenters) {
      const existing = await storage.getSpeakerEnrichment(p.name, p.company || undefined);
      if (!existing) {
        unenrichedSpeakers.push({ name: p.name, company: p.company });
      }
    }

    totalUnenrichedSpeakers = unenrichedSpeakers.length;
    log(`Found ${totalUnenrichedSpeakers} unenriched speakers to process`, "enrichment");

    for (let i = 0; i < unenrichedSpeakers.length; i += ENRICHMENT_BATCH_SIZE) {
      if (limit && totalProcessed >= limit) break;

      const batch = unenrichedSpeakers.slice(i, i + ENRICHMENT_BATCH_SIZE);

      for (const speaker of batch) {
        if (limit && totalProcessed >= limit) break;

        try {
          await enrichSpeaker(speaker.name, speaker.company);
          speakersEnriched++;
          totalProcessed++;
          if (speakersEnriched % 10 === 0) {
            log(`Enriched ${speakersEnriched}/${totalUnenrichedSpeakers} speakers`, "enrichment");
          }
        } catch (err: any) {
          errors++;
          totalProcessed++;
          log(`Failed to enrich speaker ${speaker.name}: ${err.message}`, "enrichment");
        }
      }

      if (i + ENRICHMENT_BATCH_SIZE < unenrichedSpeakers.length) {
        await delay(ENRICHMENT_BATCH_DELAY);
      }
    }

    log(`Speaker enrichment complete: ${speakersEnriched} enriched, ${errors} errors`, "enrichment");
  }

  if (doCompanies) {
    const companies = await storage.getAllCompanies();
    const unenrichedCompanies: { company: string }[] = [];

    for (const c of companies) {
      const enrichments = await storage.getCompanyEnrichments(c.company);
      const hasCompanyData = enrichments.some((e) => e.companySummary);
      if (!hasCompanyData) {
        unenrichedCompanies.push({ company: c.company });
      }
    }

    totalUnenrichedCompanies = unenrichedCompanies.length;
    log(`Found ${totalUnenrichedCompanies} unenriched companies to process`, "enrichment");

    for (let i = 0; i < unenrichedCompanies.length; i += ENRICHMENT_BATCH_SIZE) {
      if (limit && totalProcessed >= limit) break;

      const batch = unenrichedCompanies.slice(i, i + ENRICHMENT_BATCH_SIZE);

      for (const comp of batch) {
        if (limit && totalProcessed >= limit) break;

        try {
          await enrichCompany(comp.company);
          companiesEnriched++;
          totalProcessed++;
          if (companiesEnriched % 10 === 0) {
            log(`Enriched ${companiesEnriched}/${totalUnenrichedCompanies} companies`, "enrichment");
          }
        } catch (err: any) {
          errors++;
          totalProcessed++;
          log(`Failed to enrich company ${comp.company}: ${err.message}`, "enrichment");
        }
      }

      if (i + ENRICHMENT_BATCH_SIZE < unenrichedCompanies.length) {
        await delay(ENRICHMENT_BATCH_DELAY);
      }
    }
  }

  log(
    `Auto-enrichment complete: ${speakersEnriched} speakers, ${companiesEnriched} companies enriched, ${errors} errors`,
    "enrichment",
  );

  enrichmentRunning = false;

  return { speakersEnriched, companiesEnriched, totalUnenrichedSpeakers, totalUnenrichedCompanies, errors };
}
