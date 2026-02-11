import {
  type User,
  type InsertUser,
  type SxswEvent,
  type InsertSxswEvent,
  type ScrapeJob,
  type InsertScrapeJob,
  type SpeakerEnrichment,
  type InsertSpeakerEnrichment,
  users,
  sxswEvents,
  scrapeJobs,
  speakerEnrichments,
} from "@shared/schema";
import { eq, desc, and, sql, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool);

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  getAllEvents(): Promise<SxswEvent[]>;
  getEventById(id: string): Promise<SxswEvent | undefined>;
  getEventByEventId(eventId: string): Promise<SxswEvent | undefined>;
  upsertEvent(event: InsertSxswEvent): Promise<SxswEvent>;
  getEventStats(): Promise<{
    totalEvents: number;
    uploadedEvents: number;
    uniqueTracks: number;
    uniqueTypes: number;
  }>;
  markEventUploaded(id: string, r2Key: string): Promise<void>;
  getUnuploadedEvents(): Promise<SxswEvent[]>;
  getEventsByVenue(venueBuilding: string): Promise<SxswEvent[]>;

  getEventsBySpeakerName(speakerName: string): Promise<SxswEvent[]>;
  getEventsByCompany(company: string): Promise<SxswEvent[]>;
  getSpeakersByCompany(company: string): Promise<{ name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string }[]>;
  getSpeakerEnrichment(speakerName: string, speakerCompany?: string): Promise<SpeakerEnrichment | null>;
  getCompanyEnrichments(company: string): Promise<SpeakerEnrichment[]>;
  saveSpeakerEnrichment(enrichment: InsertSpeakerEnrichment): Promise<SpeakerEnrichment>;

  createScrapeJob(job: InsertScrapeJob): Promise<ScrapeJob>;
  updateScrapeJob(
    id: string,
    updates: Partial<ScrapeJob>,
  ): Promise<ScrapeJob | undefined>;
  getLatestScrapeJob(): Promise<ScrapeJob | null>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async getAllEvents(): Promise<SxswEvent[]> {
    return db.select().from(sxswEvents).orderBy(sxswEvents.date, sxswEvents.startTime);
  }

  async getEventById(id: string): Promise<SxswEvent | undefined> {
    const [event] = await db
      .select()
      .from(sxswEvents)
      .where(eq(sxswEvents.id, id));
    return event;
  }

  async getEventByEventId(eventId: string): Promise<SxswEvent | undefined> {
    const [event] = await db
      .select()
      .from(sxswEvents)
      .where(eq(sxswEvents.eventId, eventId));
    return event;
  }

  async upsertEvent(event: InsertSxswEvent): Promise<SxswEvent> {
    const [result] = await db
      .insert(sxswEvents)
      .values(event)
      .onConflictDoUpdate({
        target: sxswEvents.eventId,
        set: {
          title: event.title,
          description: event.description,
          date: event.date,
          startTime: event.startTime,
          endTime: event.endTime,
          venue: event.venue,
          venueBuilding: event.venueBuilding,
          venueAddress: event.venueAddress,
          venueLat: event.venueLat,
          venueLon: event.venueLon,
          venueUrl: event.venueUrl,
          eventType: event.eventType,
          eventUrl: event.eventUrl,
          tags: event.tags,
          tracks: event.tracks,
          speakers: event.speakers,
          imageUrl: event.imageUrl,
          presentedBy: event.presentedBy,
        },
      })
      .returning();
    return result;
  }

  async getEventStats() {
    const totalResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sxswEvents);
    const uploadedResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sxswEvents)
      .where(eq(sxswEvents.r2Uploaded, true));

    const tracksResult = await db.execute(
      sql`SELECT count(DISTINCT unnest) as count FROM (SELECT unnest(tracks) FROM sxsw_events WHERE tracks IS NOT NULL) t`,
    );
    const typesResult = await db.execute(
      sql`SELECT count(DISTINCT event_type)::int as count FROM sxsw_events WHERE event_type IS NOT NULL`,
    );

    return {
      totalEvents: totalResult[0]?.count || 0,
      uploadedEvents: uploadedResult[0]?.count || 0,
      uniqueTracks: Number((tracksResult as any).rows?.[0]?.count || 0),
      uniqueTypes: Number((typesResult as any).rows?.[0]?.count || 0),
    };
  }

  async markEventUploaded(id: string, r2Key: string): Promise<void> {
    await db
      .update(sxswEvents)
      .set({ r2Uploaded: true, r2Key })
      .where(eq(sxswEvents.id, id));
  }

  async getUnuploadedEvents(): Promise<SxswEvent[]> {
    return db
      .select()
      .from(sxswEvents)
      .where(eq(sxswEvents.r2Uploaded, false));
  }

  async getEventsByVenue(venueBuilding: string): Promise<SxswEvent[]> {
    return db
      .select()
      .from(sxswEvents)
      .where(eq(sxswEvents.venueBuilding, venueBuilding))
      .orderBy(sxswEvents.date, sxswEvents.startTime);
  }

  async getEventsBySpeakerName(speakerName: string): Promise<SxswEvent[]> {
    const results = await db
      .select()
      .from(sxswEvents)
      .where(
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements(${sxswEvents.speakers}) AS s
          WHERE s->>'name' = ${speakerName}
        )`
      )
      .orderBy(sxswEvents.date, sxswEvents.startTime);
    return results;
  }

  async getEventsByCompany(company: string): Promise<SxswEvent[]> {
    const results = await db
      .select()
      .from(sxswEvents)
      .where(
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements(${sxswEvents.speakers}) AS s
          WHERE s->>'company' = ${company}
        )`
      )
      .orderBy(sxswEvents.date, sxswEvents.startTime);
    return results;
  }

  async getSpeakersByCompany(company: string): Promise<{ name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string }[]> {
    const events = await this.getEventsByCompany(company);
    const speakerMap = new Map<string, { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string }>();
    for (const event of events) {
      if (event.speakers) {
        for (const s of event.speakers) {
          if (s.company === company && !speakerMap.has(s.name)) {
            speakerMap.set(s.name, {
              name: s.name,
              title: s.title,
              company: s.company,
              imageUrl: s.imageUrl,
              bio: s.bio,
              speakerType: s.speakerType,
              entityId: s.entityId,
              profileUrl: s.profileUrl,
            });
          }
        }
      }
    }
    return Array.from(speakerMap.values());
  }

  async getCompanyEnrichments(company: string): Promise<SpeakerEnrichment[]> {
    return db
      .select()
      .from(speakerEnrichments)
      .where(eq(speakerEnrichments.speakerCompany, company));
  }

  async getSpeakerEnrichment(speakerName: string, speakerCompany?: string): Promise<SpeakerEnrichment | null> {
    const conditions = [eq(speakerEnrichments.speakerName, speakerName)];
    if (speakerCompany) {
      conditions.push(eq(speakerEnrichments.speakerCompany, speakerCompany));
    }
    const [result] = await db
      .select()
      .from(speakerEnrichments)
      .where(and(...conditions))
      .limit(1);
    return result || null;
  }

  async saveSpeakerEnrichment(enrichment: InsertSpeakerEnrichment): Promise<SpeakerEnrichment> {
    const [result] = await db
      .insert(speakerEnrichments)
      .values(enrichment)
      .returning();
    return result;
  }

  async createScrapeJob(job: InsertScrapeJob): Promise<ScrapeJob> {
    const [result] = await db.insert(scrapeJobs).values(job).returning();
    return result;
  }

  async updateScrapeJob(
    id: string,
    updates: Partial<ScrapeJob>,
  ): Promise<ScrapeJob | undefined> {
    const [result] = await db
      .update(scrapeJobs)
      .set(updates)
      .where(eq(scrapeJobs.id, id))
      .returning();
    return result;
  }

  async getLatestScrapeJob(): Promise<ScrapeJob | null> {
    const [job] = await db
      .select()
      .from(scrapeJobs)
      .orderBy(desc(scrapeJobs.startedAt))
      .limit(1);
    return job || null;
  }
}

export const storage = new DatabaseStorage();
