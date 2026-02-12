import { storage } from "./storage";
import { enrichSpeaker, enrichCompany, isPerplexityConfigured } from "./perplexity";
import { log } from "./index";

const ENRICHMENT_BATCH_DELAY = 1500;
const ENRICHMENT_BATCH_SIZE = 2;

async function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function autoEnrichAfterScrape(jobId: string): Promise<{
  speakersEnriched: number;
  companiesEnriched: number;
  errors: number;
}> {
  if (!isPerplexityConfigured()) {
    log("Perplexity API not configured — skipping auto-enrichment", "enrichment");
    return { speakersEnriched: 0, companiesEnriched: 0, errors: 0 };
  }

  log("Starting auto-enrichment of speakers and companies...", "enrichment");

  await storage.updateScrapeJob(jobId, { status: "enriching" });

  let speakersEnriched = 0;
  let companiesEnriched = 0;
  let errors = 0;

  const presenters = await storage.getAllPresenters();
  const unenrichedSpeakers: { name: string; company?: string }[] = [];

  for (const p of presenters) {
    const existing = await storage.getSpeakerEnrichment(p.name, p.company || undefined);
    if (!existing) {
      unenrichedSpeakers.push({ name: p.name, company: p.company });
    }
  }

  log(`Found ${unenrichedSpeakers.length} unenriched speakers to process`, "enrichment");

  for (let i = 0; i < unenrichedSpeakers.length; i += ENRICHMENT_BATCH_SIZE) {
    const batch = unenrichedSpeakers.slice(i, i + ENRICHMENT_BATCH_SIZE);

    for (const speaker of batch) {
      try {
        await enrichSpeaker(speaker.name, speaker.company);
        speakersEnriched++;
        if (speakersEnriched % 10 === 0) {
          log(`Enriched ${speakersEnriched}/${unenrichedSpeakers.length} speakers`, "enrichment");
        }
      } catch (err: any) {
        errors++;
        log(`Failed to enrich speaker ${speaker.name}: ${err.message}`, "enrichment");
      }
    }

    if (i + ENRICHMENT_BATCH_SIZE < unenrichedSpeakers.length) {
      await delay(ENRICHMENT_BATCH_DELAY);
    }
  }

  log(`Speaker enrichment complete: ${speakersEnriched} enriched, ${errors} errors`, "enrichment");

  const companies = await storage.getAllCompanies();
  const unenrichedCompanies: { company: string }[] = [];

  for (const c of companies) {
    const enrichments = await storage.getCompanyEnrichments(c.company);
    const hasCompanyData = enrichments.some((e) => e.companySummary);
    if (!hasCompanyData) {
      unenrichedCompanies.push({ company: c.company });
    }
  }

  log(`Found ${unenrichedCompanies.length} unenriched companies to process`, "enrichment");

  for (let i = 0; i < unenrichedCompanies.length; i += ENRICHMENT_BATCH_SIZE) {
    const batch = unenrichedCompanies.slice(i, i + ENRICHMENT_BATCH_SIZE);

    for (const comp of batch) {
      try {
        await enrichCompany(comp.company);
        companiesEnriched++;
        if (companiesEnriched % 10 === 0) {
          log(`Enriched ${companiesEnriched}/${unenrichedCompanies.length} companies`, "enrichment");
        }
      } catch (err: any) {
        errors++;
        log(`Failed to enrich company ${comp.company}: ${err.message}`, "enrichment");
      }
    }

    if (i + ENRICHMENT_BATCH_SIZE < unenrichedCompanies.length) {
      await delay(ENRICHMENT_BATCH_DELAY);
    }
  }

  log(
    `Auto-enrichment complete: ${speakersEnriched} speakers, ${companiesEnriched} companies enriched, ${errors} errors`,
    "enrichment",
  );

  return { speakersEnriched, companiesEnriched, errors };
}
