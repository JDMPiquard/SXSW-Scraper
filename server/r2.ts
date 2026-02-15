import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { storage } from "./storage";
import { log } from "./index";
import type { SxswEvent, SpeakerEnrichment } from "@shared/schema";
import { r2EventDocumentFields } from "./event-document-config";

let s3Client: S3Client | null = null;

function getS3Client(): S3Client {
  if (s3Client) return s3Client;

  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "R2 credentials not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY.",
    );
  }

  s3Client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return s3Client;
}

function getBucketName(): string {
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) {
    throw new Error("R2_BUCKET_NAME not configured.");
  }
  return bucketName;
}

function sanitizeFilename(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9\s\-_.]/g, "")
    .replace(/\s+/g, "_")
    .substring(0, 100);
}

function buildEventDocument(
  event: SxswEvent,
  speakerEnrichments: Map<string, SpeakerEnrichment>,
): object {
  const config = r2EventDocumentFields;
  const doc: Record<string, any> = {};

  for (const fieldDef of config.coreFields) {
    if (!fieldDef.enabled) continue;
    const value = (event as any)[fieldDef.field];
    if (value !== undefined && value !== null) {
      doc[fieldDef.outputKey] = value;
    } else if ("default" in fieldDef) {
      doc[fieldDef.outputKey] = fieldDef.default;
    }
  }

  for (const fieldDef of config.arrayFields) {
    if (!fieldDef.enabled) continue;
    doc[fieldDef.outputKey] = (event as any)[fieldDef.field] || [];
  }

  if (config.includeSpeakers) {
    doc.speakers = (event.speakers || []).map((s) => {
      const speakerDoc: Record<string, any> = {};

      for (const fieldDef of config.speakerFields) {
        if (!fieldDef.enabled) continue;
        const value = (s as any)[fieldDef.field];
        speakerDoc[fieldDef.outputKey] = value ?? fieldDef.default ?? null;
      }

      const enrichmentKey = `${s.name}|||${s.company || ""}`;
      const enrichment = speakerEnrichments.get(enrichmentKey);

      if (config.includePersonEnrichment) {
        if (enrichment) {
          const personDoc: Record<string, any> = {};
          for (const fieldDef of config.personEnrichmentFields) {
            if (!fieldDef.enabled) continue;
            const value = (enrichment as any)[fieldDef.field];
            personDoc[fieldDef.outputKey] = value ?? fieldDef.default ?? null;
          }
          speakerDoc.personEnrichment = personDoc;
        } else {
          speakerDoc.personEnrichment = null;
        }
      }

      if (config.includeCompanyEnrichment) {
        if (enrichment) {
          const companyDoc: Record<string, any> = {};
          for (const fieldDef of config.companyEnrichmentFields) {
            if (!fieldDef.enabled) continue;
            const value = (enrichment as any)[fieldDef.field];
            companyDoc[fieldDef.outputKey] = value ?? fieldDef.default ?? null;
          }
          speakerDoc.companyEnrichment = companyDoc;
        } else {
          speakerDoc.companyEnrichment = null;
        }
      }

      return speakerDoc;
    });
  }

  return doc;
}

function buildPersonDocument(
  speaker: { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; profileUrl?: string },
  events: SxswEvent[],
  enrichment: SpeakerEnrichment | null,
): object {
  return {
    name: speaker.name,
    title: speaker.title || "",
    company: speaker.company || "",
    imageUrl: speaker.imageUrl || "",
    bio: speaker.bio || "",
    speakerType: speaker.speakerType || "",
    profileUrl: speaker.profileUrl || "",
    enrichment: enrichment
      ? {
          summary: enrichment.summary || "",
          personLocation: enrichment.personLocation || "",
          keyInterests: enrichment.keyInterests || "",
          linkedinUrl: enrichment.linkedinUrl || "",
          citations: enrichment.citations || [],
        }
      : null,
    events: events.map((e) => ({
      id: e.eventId,
      title: e.title,
      date: e.date || "",
      startTime: e.startTime || "",
      endTime: e.endTime || "",
      eventType: e.eventType || "",
      venue: e.venue || "",
      tracks: e.tracks || [],
    })),
  };
}

function buildCompanyDocument(
  companyName: string,
  speakers: { name: string; title?: string; company?: string; imageUrl?: string }[],
  events: SxswEvent[],
  enrichment: SpeakerEnrichment | null,
): object {
  return {
    company: companyName,
    enrichment: enrichment
      ? {
          companySummary: enrichment.companySummary || "",
          companyLocation: enrichment.companyLocation || "",
          companyWebsite: enrichment.companyWebsite || "",
          citations: enrichment.citations || [],
        }
      : null,
    speakers: speakers.map((s) => ({
      name: s.name,
      title: s.title || "",
      imageUrl: s.imageUrl || "",
    })),
    events: events.map((e) => ({
      id: e.eventId,
      title: e.title,
      date: e.date || "",
      startTime: e.startTime || "",
      endTime: e.endTime || "",
      eventType: e.eventType || "",
      venue: e.venue || "",
      tracks: e.tracks || [],
    })),
  };
}

async function uploadToR2(key: string, data: object): Promise<void> {
  const client = getS3Client();
  const bucketName = getBucketName();

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: JSON.stringify(data, null, 2),
      ContentType: "application/json",
    }),
  );
}

export async function uploadEventToR2(event: SxswEvent): Promise<string> {
  const enrichmentMap = new Map<string, SpeakerEnrichment>();
  for (const speaker of event.speakers || []) {
    try {
      const enrichment = await storage.getSpeakerEnrichment(
        speaker.name,
        speaker.company || undefined,
      );
      if (enrichment) {
        enrichmentMap.set(`${speaker.name}|||${speaker.company || ""}`, enrichment);
      }
    } catch {
    }
  }
  const document = buildEventDocument(event, enrichmentMap);
  const key = `Events/${sanitizeFilename(event.eventId)}.json`;
  await uploadToR2(key, document);
  return key;
}

export async function uploadAllEventsToR2(): Promise<{
  uploaded: number;
  errors: number;
}> {
  const events = await storage.getUnuploadedEvents();
  let uploaded = 0;
  let errors = 0;

  log(`Starting R2 upload for ${events.length} events...`, "r2");

  for (const event of events) {
    try {
      const key = await uploadEventToR2(event);
      await storage.markEventUploaded(event.id, key);
      uploaded++;

      if (uploaded % 20 === 0) {
        log(`Uploaded ${uploaded}/${events.length} events to R2`, "r2");
      }
    } catch (err: any) {
      errors++;
      log(`Error uploading event ${event.eventId}: ${err.message}`, "r2");
    }
  }

  log(`Events upload complete. ${uploaded} uploaded, ${errors} errors.`, "r2");
  return { uploaded, errors };
}

export async function uploadAllPeopleToR2(): Promise<{
  uploaded: number;
  errors: number;
}> {
  const presenters = await storage.getAllPresenters();
  let uploaded = 0;
  let errors = 0;

  log(`Starting R2 upload for ${presenters.length} people...`, "r2");

  for (const presenter of presenters) {
    try {
      const events = await storage.getEventsBySpeakerName(presenter.name);
      const enrichment = await storage.getSpeakerEnrichment(
        presenter.name,
        presenter.company || undefined,
      );
      const document = buildPersonDocument(
        {
          name: presenter.name,
          title: presenter.title,
          company: presenter.company,
          imageUrl: presenter.imageUrl,
        },
        events,
        enrichment,
      );
      const key = `People/${sanitizeFilename(presenter.name)}.json`;
      await uploadToR2(key, document);
      uploaded++;

      if (uploaded % 20 === 0) {
        log(`Uploaded ${uploaded}/${presenters.length} people to R2`, "r2");
      }
    } catch (err: any) {
      errors++;
      log(`Error uploading person ${presenter.name}: ${err.message}`, "r2");
    }
  }

  log(`People upload complete. ${uploaded} uploaded, ${errors} errors.`, "r2");
  return { uploaded, errors };
}

export async function uploadAllCompaniesToR2(): Promise<{
  uploaded: number;
  errors: number;
}> {
  const companies = await storage.getAllCompanies();
  let uploaded = 0;
  let errors = 0;

  log(`Starting R2 upload for ${companies.length} companies...`, "r2");

  for (const comp of companies) {
    try {
      const [speakers, events, enrichments] = await Promise.all([
        storage.getSpeakersByCompany(comp.company),
        storage.getEventsByCompany(comp.company),
        storage.getCompanyEnrichments(comp.company),
      ]);
      const bestEnrichment =
        enrichments.find((e) => e.companySummary) || enrichments[0] || null;
      const document = buildCompanyDocument(
        comp.company,
        speakers,
        events,
        bestEnrichment,
      );
      const key = `Companies/${sanitizeFilename(comp.company)}.json`;
      await uploadToR2(key, document);
      uploaded++;

      if (uploaded % 20 === 0) {
        log(`Uploaded ${uploaded}/${companies.length} companies to R2`, "r2");
      }
    } catch (err: any) {
      errors++;
      log(`Error uploading company ${comp.company}: ${err.message}`, "r2");
    }
  }

  log(
    `Companies upload complete. ${uploaded} uploaded, ${errors} errors.`,
    "r2",
  );
  return { uploaded, errors };
}

let lastSyncResult: {
  events: { uploaded: number; errors: number };
  people: { uploaded: number; errors: number };
  companies: { uploaded: number; errors: number };
  syncedAt: string;
} | null = null;

export function getLastSyncResult() {
  return lastSyncResult;
}

let r2SyncRunning = false;
let r2SyncCancelled = false;
let r2SyncProgress: {
  uploaded: number;
  errors: number;
  total: number;
  phase: "events" | "people" | "companies" | "idle" | "completed" | "cancelled";
  phaseUploaded: number;
  phaseTotal: number;
  eventsUploaded: number;
  eventsErrors: number;
  peopleUploaded: number;
  peopleErrors: number;
  companiesUploaded: number;
  companiesErrors: number;
} = { uploaded: 0, errors: 0, total: 0, phase: "idle", phaseUploaded: 0, phaseTotal: 0, eventsUploaded: 0, eventsErrors: 0, peopleUploaded: 0, peopleErrors: 0, companiesUploaded: 0, companiesErrors: 0 };

export function isR2SyncRunning() {
  return r2SyncRunning;
}

export function getR2SyncProgress() {
  return { running: r2SyncRunning, progress: r2SyncProgress };
}

export function cancelR2Sync() {
  if (r2SyncRunning) {
    r2SyncCancelled = true;
    return true;
  }
  return false;
}

export async function uploadAllToR2Background(): Promise<void> {
  if (r2SyncRunning) return;
  r2SyncRunning = true;
  r2SyncCancelled = false;

  const unuploadedEvents = await storage.getUnuploadedEvents();
  const allPresenters = await storage.getAllPresenters();
  const allCompanies = await storage.getAllCompanies();
  const grandTotal = unuploadedEvents.length + allPresenters.length + allCompanies.length;

  r2SyncProgress = {
    uploaded: 0, errors: 0, total: grandTotal,
    phase: "events", phaseUploaded: 0, phaseTotal: unuploadedEvents.length,
    eventsUploaded: 0, eventsErrors: 0,
    peopleUploaded: 0, peopleErrors: 0,
    companiesUploaded: 0, companiesErrors: 0,
  };

  try {
    log(`Starting full R2 sync (${grandTotal} items)...`, "r2");

    for (const event of unuploadedEvents) {
      if (r2SyncCancelled) break;
      try {
        const key = await uploadEventToR2(event);
        await storage.markEventUploaded(event.id, key);
        r2SyncProgress.uploaded++;
        r2SyncProgress.phaseUploaded++;
        r2SyncProgress.eventsUploaded++;
      } catch (err: any) {
        r2SyncProgress.errors++;
        r2SyncProgress.eventsErrors++;
        log(`Error uploading event ${event.eventId}: ${err.message}`, "r2");
      }
    }

    if (!r2SyncCancelled) {
      r2SyncProgress.phase = "people";
      r2SyncProgress.phaseUploaded = 0;
      r2SyncProgress.phaseTotal = allPresenters.length;

      for (const presenter of allPresenters) {
        if (r2SyncCancelled) break;
        try {
          const events = await storage.getEventsBySpeakerName(presenter.name);
          const enrichment = await storage.getSpeakerEnrichment(presenter.name, presenter.company || undefined);
          const document = buildPersonDocument(
            { name: presenter.name, title: presenter.title, company: presenter.company, imageUrl: presenter.imageUrl },
            events, enrichment,
          );
          const key = `People/${sanitizeFilename(presenter.name)}.json`;
          await uploadToR2(key, document);
          r2SyncProgress.uploaded++;
          r2SyncProgress.phaseUploaded++;
          r2SyncProgress.peopleUploaded++;
        } catch (err: any) {
          r2SyncProgress.errors++;
          r2SyncProgress.peopleErrors++;
          log(`Error uploading person ${presenter.name}: ${err.message}`, "r2");
        }
      }
    }

    if (!r2SyncCancelled) {
      r2SyncProgress.phase = "companies";
      r2SyncProgress.phaseUploaded = 0;
      r2SyncProgress.phaseTotal = allCompanies.length;

      for (const comp of allCompanies) {
        if (r2SyncCancelled) break;
        try {
          const [speakers, events, enrichments] = await Promise.all([
            storage.getSpeakersByCompany(comp.company),
            storage.getEventsByCompany(comp.company),
            storage.getCompanyEnrichments(comp.company),
          ]);
          const bestEnrichment = enrichments.find((e) => e.companySummary) || enrichments[0] || null;
          const document = buildCompanyDocument(comp.company, speakers, events, bestEnrichment);
          const key = `Companies/${sanitizeFilename(comp.company)}.json`;
          await uploadToR2(key, document);
          r2SyncProgress.uploaded++;
          r2SyncProgress.phaseUploaded++;
          r2SyncProgress.companiesUploaded++;
        } catch (err: any) {
          r2SyncProgress.errors++;
          r2SyncProgress.companiesErrors++;
          log(`Error uploading company ${comp.company}: ${err.message}`, "r2");
        }
      }
    }

    if (r2SyncCancelled) {
      r2SyncProgress.phase = "cancelled";
      log(`R2 sync cancelled. ${r2SyncProgress.uploaded} uploaded, ${r2SyncProgress.errors} errors.`, "r2");
    } else {
      r2SyncProgress.phase = "completed";
      log(`Full R2 sync complete. ${r2SyncProgress.uploaded} uploaded, ${r2SyncProgress.errors} errors.`, "r2");
    }

    lastSyncResult = {
      events: { uploaded: r2SyncProgress.eventsUploaded, errors: r2SyncProgress.eventsErrors },
      people: { uploaded: r2SyncProgress.peopleUploaded, errors: r2SyncProgress.peopleErrors },
      companies: { uploaded: r2SyncProgress.companiesUploaded, errors: r2SyncProgress.companiesErrors },
      syncedAt: new Date().toISOString(),
    };
  } finally {
    r2SyncRunning = false;
    r2SyncCancelled = false;
  }
}

export async function uploadAllToR2(): Promise<{
  events: { uploaded: number; errors: number };
  people: { uploaded: number; errors: number };
  companies: { uploaded: number; errors: number };
}> {
  log("Starting full R2 sync...", "r2");

  const events = await uploadAllEventsToR2();
  const people = await uploadAllPeopleToR2();
  const companies = await uploadAllCompaniesToR2();

  log(
    `Full R2 sync complete. Events: ${events.uploaded}/${events.uploaded + events.errors}, People: ${people.uploaded}/${people.uploaded + people.errors}, Companies: ${companies.uploaded}/${companies.uploaded + companies.errors}`,
    "r2",
  );

  lastSyncResult = {
    events,
    people,
    companies,
    syncedAt: new Date().toISOString(),
  };

  return { events, people, companies };
}

export function isR2Configured(): boolean {
  return !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
}
