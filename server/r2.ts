import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { storage } from "./storage";
import { log } from "./index";
import type { SxswEvent } from "@shared/schema";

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

function eventToDocument(event: SxswEvent): object {
  return {
    id: event.eventId,
    title: event.title,
    description: event.description || "",
    date: event.date || "",
    startTime: event.startTime || "",
    endTime: event.endTime || "",
    venue: event.venue || "",
    venueUrl: event.venueUrl || "",
    eventType: event.eventType || "",
    eventUrl: event.eventUrl,
    tags: event.tags || [],
    tracks: event.tracks || [],
    speakers: (event.speakers || []).map((s) => ({
      name: s.name,
      title: s.title || "",
      company: s.company || "",
    })),
    presentedBy: event.presentedBy || "",
    scrapedAt: event.scrapedAt,
  };
}

export async function uploadEventToR2(event: SxswEvent): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) {
    throw new Error("R2_BUCKET_NAME not configured.");
  }

  const client = getS3Client();
  const document = eventToDocument(event);
  const key = `sxsw-events/${event.eventId}.json`;

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: JSON.stringify(document, null, 2),
      ContentType: "application/json",
    }),
  );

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
        log(`Uploaded ${uploaded}/${events.length} to R2`, "r2");
      }
    } catch (err: any) {
      errors++;
      log(`Error uploading ${event.eventId}: ${err.message}`, "r2");
    }
  }

  log(`R2 upload complete. ${uploaded} uploaded, ${errors} errors.`, "r2");
  return { uploaded, errors };
}

export function isR2Configured(): boolean {
  return !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
}
