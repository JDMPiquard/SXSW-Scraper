import {
  type User,
  type InsertUser,
  type SxswEvent,
  type InsertSxswEvent,
  type ScrapeJob,
  type InsertScrapeJob,
  type SpeakerEnrichment,
  type InsertSpeakerEnrichment,
  type UserProfile,
  type InsertUserProfile,
  type SavedEvent,
  type InsertSavedEvent,
  type SavedSpeaker,
  type SavedCompany,
  type UserPreferences,
  type Contact,
  type InsertContact,
  type ContactEnrichmentData,
  users,
  sxswEvents,
  scrapeJobs,
  speakerEnrichments,
  userProfiles,
  savedEvents,
  savedSpeakers,
  savedCompanies,
  contacts,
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
  getEventsByEventIds(eventIds: string[]): Promise<SxswEvent[]>;
  upsertEvent(event: InsertSxswEvent): Promise<SxswEvent>;
  getEventStats(): Promise<{
    totalEvents: number;
    uploadedEvents: number;
    qdrantUploadedEvents: number;
    uniqueTracks: number;
    uniqueTypes: number;
    uniquePresenters: number;
    uniqueCompanies: number;
    enrichedPresenters: number;
    enrichedCompanies: number;
  }>;
  getAllPresenters(): Promise<{ name: string; title?: string; company?: string; imageUrl?: string; eventCount: number; entityId?: number }[]>;
  getAllCompanies(): Promise<{ company: string; speakerCount: number; eventCount: number }[]>;
  getAllTracks(): Promise<{ track: string; eventCount: number }[]>;
  getAllEventTypes(): Promise<{ eventType: string; eventCount: number }[]>;
  getAllVenues(): Promise<{ venue: string; eventCount: number }[]>;
  getAllDates(): Promise<{ date: string; eventCount: number }[]>;
  markEventUploaded(id: string, r2Key: string): Promise<void>;
  getUnuploadedEvents(): Promise<SxswEvent[]>;
  markEventQdrantUploaded(id: string, pointId: string): Promise<void>;
  getQdrantUnuploadedEvents(): Promise<SxswEvent[]>;
  getQdrantUploadedCount(): Promise<number>;
  getEventsByVenue(venueBuilding: string): Promise<SxswEvent[]>;
  getAllEventIds(): Promise<string[]>;

  getEventsBySpeakerName(speakerName: string): Promise<SxswEvent[]>;
  getEventsByCompany(company: string): Promise<SxswEvent[]>;
  getSpeakersByCompany(company: string): Promise<{ name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string }[]>;
  getSpeakerEnrichment(speakerName: string, speakerCompany?: string): Promise<SpeakerEnrichment | null>;
  getCompanyEnrichments(company: string): Promise<SpeakerEnrichment[]>;
  getAllSpeakerEnrichments(): Promise<SpeakerEnrichment[]>;
  saveSpeakerEnrichment(enrichment: InsertSpeakerEnrichment): Promise<SpeakerEnrichment>;
  bulkImportSpeakerEnrichments(enrichments: InsertSpeakerEnrichment[]): Promise<{ imported: number; skipped: number; errors: number }>;

  searchEvents(params: {
    search?: string;
    track?: string;
    tag?: string;
    source?: string;
    eventType?: string;
    venue?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }): Promise<{ events: SxswEvent[]; total: number; page: number; limit: number; totalPages: number }>;

  searchPresenters(params: {
    search?: string;
    company?: string;
    page?: number;
    limit?: number;
  }): Promise<{ presenters: { name: string; title?: string; company?: string; imageUrl?: string; eventCount: number; entityId?: number; enrichment?: SpeakerEnrichment | null }[]; total: number; page: number; limit: number; totalPages: number }>;

  searchCompanies(params: {
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{ companies: { company: string; speakerCount: number; eventCount: number }[]; total: number; page: number; limit: number; totalPages: number }>;

  getCompanyByName(companyName: string): Promise<{
    company: string;
    speakers: { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string }[];
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }>;

  getPresenterByName(name: string): Promise<{
    speaker: { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string } | null;
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }>;

  getPresenterByEntityId(entityId: number): Promise<{
    speaker: { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string } | null;
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }>;

  createScrapeJob(job: InsertScrapeJob): Promise<ScrapeJob>;
  updateScrapeJob(
    id: string,
    updates: Partial<ScrapeJob>,
  ): Promise<ScrapeJob | undefined>;
  getLatestScrapeJob(): Promise<ScrapeJob | null>;

  createUserProfile(profile: InsertUserProfile): Promise<UserProfile>;
  getUserProfileByEmail(email: string): Promise<UserProfile | undefined>;
  getUserProfileById(id: string): Promise<UserProfile | undefined>;
  getUserProfileByDeviceId(deviceId: string): Promise<UserProfile | undefined>;
  upsertUserProfileByDeviceId(deviceId: string, data: Partial<InsertUserProfile>): Promise<UserProfile>;
  updateUserProfile(id: string, updates: Partial<InsertUserProfile>): Promise<UserProfile | undefined>;
  deleteUserProfile(id: string): Promise<boolean>;

  saveEvent(userProfileId: string, eventId: string): Promise<SavedEvent>;
  unsaveEvent(userProfileId: string, eventId: string): Promise<boolean>;
  getSavedEvents(userProfileId: string): Promise<SxswEvent[]>;
  isEventSaved(userProfileId: string, eventId: string): Promise<boolean>;
  getSavedEventsByEmail(email: string): Promise<SxswEvent[]>;

  saveSpeaker(userProfileId: string, speakerName: string, speakerCompany?: string): Promise<SavedSpeaker>;
  unsaveSpeaker(userProfileId: string, speakerName: string): Promise<boolean>;
  getSavedSpeakers(userProfileId: string): Promise<SavedSpeaker[]>;
  isSpeakerSaved(userProfileId: string, speakerName: string): Promise<boolean>;

  saveCompany(userProfileId: string, companyName: string): Promise<SavedCompany>;
  unsaveCompany(userProfileId: string, companyName: string): Promise<boolean>;
  getSavedCompanies(userProfileId: string): Promise<SavedCompany[]>;
  isCompanySaved(userProfileId: string, companyName: string): Promise<boolean>;

  updateUserPreferences(id: string, preferences: UserPreferences): Promise<UserProfile | undefined>;

  createContact(contact: InsertContact): Promise<Contact>;
  getContactById(id: string): Promise<Contact | undefined>;
  getContactsByUserProfileId(userProfileId: string): Promise<Contact[]>;
  updateContactEnrichment(id: string, enrichmentData: ContactEnrichmentData, citations: string[]): Promise<Contact | undefined>;
  updateContactEnrichmentStatus(id: string, status: string): Promise<void>;
  getAllContacts(): Promise<Contact[]>;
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

  async getEventsByEventIds(eventIds: string[]): Promise<SxswEvent[]> {
    if (eventIds.length === 0) return [];
    return db
      .select()
      .from(sxswEvents)
      .where(sql`${sxswEvents.eventId} = ANY(${eventIds})`)
      .orderBy(sxswEvents.date, sxswEvents.startTime);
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
          source: event.source,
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

    const qdrantUploadedResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sxswEvents)
      .where(eq(sxswEvents.qdrantUploaded, true));

    const tracksResult = await db.execute(
      sql`SELECT count(DISTINCT unnest) as count FROM (SELECT unnest(tracks) FROM sxsw_events WHERE tracks IS NOT NULL) t`,
    );
    const typesResult = await db.execute(
      sql`SELECT count(DISTINCT event_type)::int as count FROM sxsw_events WHERE event_type IS NOT NULL`,
    );

    const presentersResult = await db.execute(
      sql`SELECT count(DISTINCT speaker->>'name')::int as count FROM sxsw_events, jsonb_array_elements(speakers::jsonb) AS speaker WHERE speakers IS NOT NULL`,
    );
    const companiesResult = await db.execute(
      sql`SELECT count(DISTINCT speaker->>'company')::int as count FROM sxsw_events, jsonb_array_elements(speakers::jsonb) AS speaker WHERE speakers IS NOT NULL AND speaker->>'company' IS NOT NULL AND speaker->>'company' != ''`,
    );

    const enrichedPresentersResult = await db.execute(
      sql`SELECT count(DISTINCT se.speaker_name)::int as count
          FROM speaker_enrichments se
          WHERE se.summary IS NOT NULL AND se.summary != ''
          AND se.speaker_name IN (
            SELECT DISTINCT speaker->>'name' FROM sxsw_events, jsonb_array_elements(speakers::jsonb) AS speaker WHERE speakers IS NOT NULL
          )`,
    );
    const enrichedCompaniesResult = await db.execute(
      sql`SELECT count(DISTINCT se.speaker_company)::int as count
          FROM speaker_enrichments se
          WHERE se.company_summary IS NOT NULL AND se.company_summary != ''
          AND se.speaker_company IN (
            SELECT DISTINCT speaker->>'company' FROM sxsw_events, jsonb_array_elements(speakers::jsonb) AS speaker WHERE speakers IS NOT NULL AND speaker->>'company' IS NOT NULL AND speaker->>'company' != ''
          )`,
    );

    return {
      totalEvents: totalResult[0]?.count || 0,
      uploadedEvents: uploadedResult[0]?.count || 0,
      qdrantUploadedEvents: qdrantUploadedResult[0]?.count || 0,
      uniqueTracks: Number((tracksResult as any).rows?.[0]?.count || 0),
      uniqueTypes: Number((typesResult as any).rows?.[0]?.count || 0),
      uniquePresenters: Number((presentersResult as any).rows?.[0]?.count || 0),
      uniqueCompanies: Number((companiesResult as any).rows?.[0]?.count || 0),
      enrichedPresenters: Number((enrichedPresentersResult as any).rows?.[0]?.count || 0),
      enrichedCompanies: Number((enrichedCompaniesResult as any).rows?.[0]?.count || 0),
    };
  }

  async getAllPresenters(): Promise<{ name: string; title?: string; company?: string; imageUrl?: string; eventCount: number; entityId?: number }[]> {
    const result = await db.execute(
      sql`SELECT 
        speaker->>'name' as name,
        (array_agg(speaker->>'title'))[1] as title,
        (array_agg(speaker->>'company'))[1] as company,
        (array_agg(speaker->>'imageUrl'))[1] as "imageUrl",
        (array_agg((speaker->>'entityId')::int) FILTER (WHERE speaker->>'entityId' IS NOT NULL))[1] as "entityId",
        count(DISTINCT e.id)::int as "eventCount"
      FROM sxsw_events e, jsonb_array_elements(e.speakers::jsonb) AS speaker
      WHERE e.speakers IS NOT NULL AND speaker->>'name' IS NOT NULL
      GROUP BY speaker->>'name'
      ORDER BY speaker->>'name'`,
    );
    return (result as any).rows || [];
  }

  async getAllCompanies(): Promise<{ company: string; speakerCount: number; eventCount: number }[]> {
    const result = await db.execute(
      sql`SELECT 
        speaker->>'company' as company,
        count(DISTINCT speaker->>'name')::int as "speakerCount",
        count(DISTINCT e.id)::int as "eventCount"
      FROM sxsw_events e, jsonb_array_elements(e.speakers::jsonb) AS speaker
      WHERE e.speakers IS NOT NULL AND speaker->>'company' IS NOT NULL AND speaker->>'company' != ''
      GROUP BY speaker->>'company'
      ORDER BY speaker->>'company'`,
    );
    return (result as any).rows || [];
  }

  async getAllTracks(): Promise<{ track: string; eventCount: number }[]> {
    const result = await db.execute(
      sql`SELECT unnest as track, count(*)::int as "eventCount"
      FROM (SELECT unnest(tracks), id FROM sxsw_events WHERE tracks IS NOT NULL) t
      GROUP BY unnest
      ORDER BY unnest`,
    );
    return (result as any).rows || [];
  }

  async getAllEventTypes(): Promise<{ eventType: string; eventCount: number }[]> {
    const result = await db.execute(
      sql`SELECT event_type as "eventType", count(*)::int as "eventCount"
      FROM sxsw_events
      WHERE event_type IS NOT NULL
      GROUP BY event_type
      ORDER BY event_type`,
    );
    return (result as any).rows || [];
  }

  async getAllVenues(): Promise<{ venue: string; eventCount: number }[]> {
    const result = await db.execute(
      sql`SELECT venue_building as venue, count(*)::int as "eventCount"
      FROM sxsw_events
      WHERE venue_building IS NOT NULL AND venue_building != ''
      GROUP BY venue_building
      ORDER BY venue_building`,
    );
    return (result as any).rows || [];
  }

  async getAllDates(): Promise<{ date: string; eventCount: number }[]> {
    const result = await db.execute(
      sql`SELECT date, count(*)::int as "eventCount"
      FROM sxsw_events
      WHERE date IS NOT NULL AND date != ''
      GROUP BY date
      ORDER BY date`,
    );
    return (result as any).rows || [];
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

  async markEventQdrantUploaded(id: string, pointId: string): Promise<void> {
    await db
      .update(sxswEvents)
      .set({ qdrantUploaded: true, qdrantPointId: pointId })
      .where(eq(sxswEvents.id, id));
  }

  async getQdrantUnuploadedEvents(): Promise<SxswEvent[]> {
    return db
      .select()
      .from(sxswEvents)
      .where(eq(sxswEvents.qdrantUploaded, false));
  }

  async getQdrantUploadedCount(): Promise<number> {
    const [result] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sxswEvents)
      .where(eq(sxswEvents.qdrantUploaded, true));
    return result?.count || 0;
  }

  async getEventsByVenue(venueBuilding: string): Promise<SxswEvent[]> {
    return db
      .select()
      .from(sxswEvents)
      .where(eq(sxswEvents.venueBuilding, venueBuilding))
      .orderBy(sxswEvents.date, sxswEvents.startTime);
  }

  async getAllEventIds(): Promise<string[]> {
    const results = await db
      .select({ eventId: sxswEvents.eventId })
      .from(sxswEvents);
    return results.map(r => r.eventId);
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

  async getAllSpeakerEnrichments(): Promise<SpeakerEnrichment[]> {
    return db.select().from(speakerEnrichments);
  }

  async saveSpeakerEnrichment(enrichment: InsertSpeakerEnrichment): Promise<SpeakerEnrichment> {
    const [result] = await db
      .insert(speakerEnrichments)
      .values(enrichment)
      .returning();
    return result;
  }

  async bulkImportSpeakerEnrichments(enrichments: InsertSpeakerEnrichment[]): Promise<{ imported: number; skipped: number; errors: number }> {
    const existing = await db.select({
      name: speakerEnrichments.speakerName,
      company: speakerEnrichments.speakerCompany,
    }).from(speakerEnrichments);
    const existingKeys = new Set(
      existing.map(e => `${e.name}|||${e.company || ""}`)
    );

    const toInsert: typeof enrichments = [];
    for (const e of enrichments) {
      const key = `${e.speakerName}|||${e.speakerCompany || ""}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        toInsert.push(e);
      }
    }

    const skipped = enrichments.length - toInsert.length;
    let imported = 0;
    let errors = 0;
    const BATCH_SIZE = 100;

    for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
      const batch = toInsert.slice(i, i + BATCH_SIZE);
      try {
        const result = await db
          .insert(speakerEnrichments)
          .values(batch)
          .onConflictDoNothing()
          .returning({ id: speakerEnrichments.id });
        imported += result.length;
      } catch (err: any) {
        for (const single of batch) {
          try {
            const result = await db
              .insert(speakerEnrichments)
              .values(single)
              .onConflictDoNothing()
              .returning({ id: speakerEnrichments.id });
            imported += result.length;
          } catch {
            errors++;
          }
        }
      }
    }

    return { imported, skipped, errors };
  }

  async searchEvents(params: {
    search?: string;
    track?: string;
    tag?: string;
    source?: string;
    eventType?: string;
    venue?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }): Promise<{ events: SxswEvent[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;

    const conditions: any[] = [];

    if (params.search) {
      const searchTerm = `%${params.search}%`;
      conditions.push(
        sql`(${sxswEvents.title} ILIKE ${searchTerm} OR ${sxswEvents.description} ILIKE ${searchTerm} OR ${sxswEvents.presentedBy} ILIKE ${searchTerm})`
      );
    }

    if (params.track) {
      conditions.push(sql`${params.track} = ANY(${sxswEvents.tracks})`);
    }

    if (params.tag) {
      conditions.push(sql`${params.tag} = ANY(${sxswEvents.tags})`);
    }

    if (params.source) {
      conditions.push(eq(sxswEvents.source, params.source));
    }

    if (params.eventType) {
      conditions.push(eq(sxswEvents.eventType, params.eventType));
    }

    if (params.venue) {
      conditions.push(sql`${sxswEvents.venueBuilding} ILIKE ${`%${params.venue}%`}`);
    }

    if (params.date) {
      conditions.push(sql`${sxswEvents.date} ILIKE ${`%${params.date}%`}`);
    }

    if (params.startDate) {
      conditions.push(sql`${sxswEvents.date} >= ${params.startDate}`);
    }

    if (params.endDate) {
      conditions.push(sql`${sxswEvents.date} <= ${params.endDate}`);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countResult] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sxswEvents)
      .where(whereClause);

    const total = countResult?.count || 0;

    const events = await db
      .select()
      .from(sxswEvents)
      .where(whereClause)
      .orderBy(sxswEvents.date, sxswEvents.startTime)
      .limit(limit)
      .offset(offset);

    return {
      events,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async searchPresenters(params: {
    search?: string;
    company?: string;
    page?: number;
    limit?: number;
  }): Promise<{ presenters: { name: string; title?: string; company?: string; imageUrl?: string; eventCount: number; entityId?: number; enrichment?: SpeakerEnrichment | null }[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;

    const filterParts: ReturnType<typeof sql>[] = [];
    filterParts.push(sql`e.speakers IS NOT NULL AND speaker->>'name' IS NOT NULL`);

    if (params.search) {
      filterParts.push(sql`speaker->>'name' ILIKE ${'%' + params.search + '%'}`);
    }

    if (params.company) {
      filterParts.push(sql`speaker->>'company' ILIKE ${'%' + params.company + '%'}`);
    }

    const whereFragment = sql.join(filterParts, sql` AND `);

    const countResult = await db.execute(
      sql`SELECT count(DISTINCT speaker->>'name')::int as count
          FROM sxsw_events e, jsonb_array_elements(e.speakers::jsonb) AS speaker
          WHERE ${whereFragment}`
    );

    const total = Number((countResult as any).rows?.[0]?.count || 0);

    const dataResult = await db.execute(
      sql`SELECT 
            speaker->>'name' as name,
            (array_agg(speaker->>'title'))[1] as title,
            (array_agg(speaker->>'company'))[1] as company,
            (array_agg(speaker->>'imageUrl'))[1] as "imageUrl",
            (array_agg((speaker->>'entityId')::int) FILTER (WHERE speaker->>'entityId' IS NOT NULL))[1] as "entityId",
            count(DISTINCT e.id)::int as "eventCount"
          FROM sxsw_events e, jsonb_array_elements(e.speakers::jsonb) AS speaker
          WHERE ${whereFragment}
          GROUP BY speaker->>'name'
          ORDER BY speaker->>'name'
          LIMIT ${limit} OFFSET ${offset}`
    );

    const presenters = (dataResult as any).rows || [];

    return {
      presenters,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getPresenterByName(name: string): Promise<{
    speaker: { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string } | null;
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }> {
    const events = await this.getEventsBySpeakerName(name);
    let speakerInfo = null;
    for (const event of events) {
      const match = event.speakers?.find((s) => s.name === name);
      if (match) {
        speakerInfo = {
          name: match.name,
          title: match.title,
          company: match.company,
          imageUrl: match.imageUrl,
          bio: match.bio,
          speakerType: match.speakerType,
          entityId: match.entityId,
          profileUrl: match.profileUrl,
        };
        break;
      }
    }
    const enrichment = await this.getSpeakerEnrichment(name, speakerInfo?.company || undefined);
    return { speaker: speakerInfo, events, enrichment };
  }

  async getPresenterByEntityId(entityId: number): Promise<{
    speaker: { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string } | null;
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }> {
    const allMatching = await db
      .select()
      .from(sxswEvents)
      .where(
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements(${sxswEvents.speakers}) AS s
          WHERE (s->>'entityId')::int = ${entityId}
        )`
      )
      .orderBy(sxswEvents.date, sxswEvents.startTime);

    let speakerInfo = null;
    for (const event of allMatching) {
      const match = event.speakers?.find((s) => s.entityId === entityId);
      if (match) {
        speakerInfo = {
          name: match.name,
          title: match.title,
          company: match.company,
          imageUrl: match.imageUrl,
          bio: match.bio,
          speakerType: match.speakerType,
          entityId: match.entityId,
          profileUrl: match.profileUrl,
        };
        break;
      }
    }

    if (!speakerInfo) {
      return { speaker: null, events: [], enrichment: null };
    }

    const events = await this.getEventsBySpeakerName(speakerInfo.name);
    const enrichment = await this.getSpeakerEnrichment(speakerInfo.name, speakerInfo.company || undefined);
    return { speaker: speakerInfo, events, enrichment };
  }

  async searchCompanies(params: {
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{ companies: { company: string; speakerCount: number; eventCount: number }[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;

    const filterParts: ReturnType<typeof sql>[] = [];
    filterParts.push(sql`e.speakers IS NOT NULL AND speaker->>'company' IS NOT NULL AND speaker->>'company' != ''`);

    if (params.search) {
      filterParts.push(sql`speaker->>'company' ILIKE ${'%' + params.search + '%'}`);
    }

    const whereFragment = sql.join(filterParts, sql` AND `);

    const countResult = await db.execute(
      sql`SELECT count(DISTINCT speaker->>'company')::int as count
          FROM sxsw_events e, jsonb_array_elements(e.speakers::jsonb) AS speaker
          WHERE ${whereFragment}`
    );

    const total = Number((countResult as any).rows?.[0]?.count || 0);

    const dataResult = await db.execute(
      sql`SELECT 
            speaker->>'company' as company,
            count(DISTINCT speaker->>'name')::int as "speakerCount",
            count(DISTINCT e.id)::int as "eventCount"
          FROM sxsw_events e, jsonb_array_elements(e.speakers::jsonb) AS speaker
          WHERE ${whereFragment}
          GROUP BY speaker->>'company'
          ORDER BY speaker->>'company'
          LIMIT ${limit} OFFSET ${offset}`
    );

    const companies = (dataResult as any).rows || [];

    return {
      companies,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getCompanyByName(companyName: string): Promise<{
    company: string;
    speakers: { name: string; title?: string; company?: string; imageUrl?: string; bio?: string; speakerType?: string; entityId?: number; profileUrl?: string }[];
    events: SxswEvent[];
    enrichment: SpeakerEnrichment | null;
  }> {
    const [speakers, events, enrichments] = await Promise.all([
      this.getSpeakersByCompany(companyName),
      this.getEventsByCompany(companyName),
      this.getCompanyEnrichments(companyName),
    ]);
    const bestEnrichment = enrichments.find(e => e.companySummary) || enrichments[0] || null;
    return { company: companyName, speakers, events, enrichment: bestEnrichment };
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

  async createUserProfile(profile: InsertUserProfile): Promise<UserProfile> {
    const [result] = await db.insert(userProfiles).values(profile).returning();
    return result;
  }

  async getUserProfileByEmail(email: string): Promise<UserProfile | undefined> {
    const [result] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.email, email.toLowerCase()));
    return result;
  }

  async getUserProfileById(id: string): Promise<UserProfile | undefined> {
    const [result] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.id, id));
    return result;
  }

  async getUserProfileByDeviceId(deviceId: string): Promise<UserProfile | undefined> {
    const [result] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.deviceId, deviceId));
    return result;
  }

  async upsertUserProfileByDeviceId(deviceId: string, data: Partial<InsertUserProfile>): Promise<UserProfile> {
    const existing = await this.getUserProfileByDeviceId(deviceId);
    if (existing) {
      const updates: any = { ...data, updatedAt: new Date() };
      delete updates.id;
      delete updates.createdAt;
      if (updates.preferences && existing.preferences) {
        const existingPrefs = existing.preferences as any;
        const newPrefs = updates.preferences as any;
        const mergedQuizResponses = newPrefs.quizResponses
          ? { ...(existingPrefs.quizResponses || {}), ...newPrefs.quizResponses }
          : existingPrefs.quizResponses;
        updates.preferences = { ...existingPrefs, ...newPrefs };
        if (mergedQuizResponses) {
          updates.preferences.quizResponses = mergedQuizResponses;
        }
      }
      const [result] = await db
        .update(userProfiles)
        .set(updates)
        .where(eq(userProfiles.deviceId, deviceId))
        .returning();
      return result;
    }
    const email = (data.email || `${deviceId}@device.local`).toLowerCase();
    const [result] = await db
      .insert(userProfiles)
      .values({
        ...data,
        deviceId,
        email,
      })
      .returning();
    return result;
  }

  async updateUserProfile(id: string, updates: Partial<InsertUserProfile>): Promise<UserProfile | undefined> {
    const [result] = await db
      .update(userProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(userProfiles.id, id))
      .returning();
    return result;
  }

  async deleteUserProfile(id: string): Promise<boolean> {
    const result = await db
      .delete(userProfiles)
      .where(eq(userProfiles.id, id))
      .returning();
    return result.length > 0;
  }

  async saveEvent(userProfileId: string, eventId: string): Promise<SavedEvent> {
    const [result] = await db
      .insert(savedEvents)
      .values({ userProfileId, eventId })
      .onConflictDoNothing()
      .returning();
    if (!result) {
      const [existing] = await db
        .select()
        .from(savedEvents)
        .where(and(eq(savedEvents.userProfileId, userProfileId), eq(savedEvents.eventId, eventId)));
      return existing;
    }
    return result;
  }

  async unsaveEvent(userProfileId: string, eventId: string): Promise<boolean> {
    const result = await db
      .delete(savedEvents)
      .where(and(eq(savedEvents.userProfileId, userProfileId), eq(savedEvents.eventId, eventId)))
      .returning();
    return result.length > 0;
  }

  async getSavedEvents(userProfileId: string): Promise<SxswEvent[]> {
    const results = await db
      .select({ event: sxswEvents })
      .from(savedEvents)
      .innerJoin(sxswEvents, eq(savedEvents.eventId, sxswEvents.id))
      .where(eq(savedEvents.userProfileId, userProfileId))
      .orderBy(desc(savedEvents.savedAt));
    return results.map(r => r.event);
  }

  async isEventSaved(userProfileId: string, eventId: string): Promise<boolean> {
    const [result] = await db
      .select({ id: savedEvents.id })
      .from(savedEvents)
      .where(and(eq(savedEvents.userProfileId, userProfileId), eq(savedEvents.eventId, eventId)))
      .limit(1);
    return !!result;
  }

  async getSavedEventsByEmail(email: string): Promise<SxswEvent[]> {
    const profile = await this.getUserProfileByEmail(email);
    if (!profile) return [];
    return this.getSavedEvents(profile.id);
  }

  async saveSpeaker(userProfileId: string, speakerName: string, speakerCompany?: string): Promise<SavedSpeaker> {
    const [result] = await db
      .insert(savedSpeakers)
      .values({ userProfileId, speakerName, speakerCompany: speakerCompany || null })
      .onConflictDoNothing()
      .returning();
    if (!result) {
      const [existing] = await db
        .select()
        .from(savedSpeakers)
        .where(and(eq(savedSpeakers.userProfileId, userProfileId), eq(savedSpeakers.speakerName, speakerName)));
      return existing;
    }
    return result;
  }

  async unsaveSpeaker(userProfileId: string, speakerName: string): Promise<boolean> {
    const result = await db
      .delete(savedSpeakers)
      .where(and(eq(savedSpeakers.userProfileId, userProfileId), eq(savedSpeakers.speakerName, speakerName)))
      .returning();
    return result.length > 0;
  }

  async getSavedSpeakers(userProfileId: string): Promise<SavedSpeaker[]> {
    return db
      .select()
      .from(savedSpeakers)
      .where(eq(savedSpeakers.userProfileId, userProfileId))
      .orderBy(desc(savedSpeakers.savedAt));
  }

  async isSpeakerSaved(userProfileId: string, speakerName: string): Promise<boolean> {
    const [result] = await db
      .select({ id: savedSpeakers.id })
      .from(savedSpeakers)
      .where(and(eq(savedSpeakers.userProfileId, userProfileId), eq(savedSpeakers.speakerName, speakerName)))
      .limit(1);
    return !!result;
  }

  async saveCompany(userProfileId: string, companyName: string): Promise<SavedCompany> {
    const [result] = await db
      .insert(savedCompanies)
      .values({ userProfileId, companyName })
      .onConflictDoNothing()
      .returning();
    if (!result) {
      const [existing] = await db
        .select()
        .from(savedCompanies)
        .where(and(eq(savedCompanies.userProfileId, userProfileId), eq(savedCompanies.companyName, companyName)));
      return existing;
    }
    return result;
  }

  async unsaveCompany(userProfileId: string, companyName: string): Promise<boolean> {
    const result = await db
      .delete(savedCompanies)
      .where(and(eq(savedCompanies.userProfileId, userProfileId), eq(savedCompanies.companyName, companyName)))
      .returning();
    return result.length > 0;
  }

  async getSavedCompanies(userProfileId: string): Promise<SavedCompany[]> {
    return db
      .select()
      .from(savedCompanies)
      .where(eq(savedCompanies.userProfileId, userProfileId))
      .orderBy(desc(savedCompanies.savedAt));
  }

  async isCompanySaved(userProfileId: string, companyName: string): Promise<boolean> {
    const [result] = await db
      .select({ id: savedCompanies.id })
      .from(savedCompanies)
      .where(and(eq(savedCompanies.userProfileId, userProfileId), eq(savedCompanies.companyName, companyName)))
      .limit(1);
    return !!result;
  }

  async updateUserPreferences(id: string, preferences: UserPreferences): Promise<UserProfile | undefined> {
    const existing = await this.getUserProfileById(id);
    if (!existing) return undefined;
    const merged = { ...(existing.preferences || {}), ...preferences };
    const [result] = await db
      .update(userProfiles)
      .set({ preferences: merged, updatedAt: new Date() })
      .where(eq(userProfiles.id, id))
      .returning();
    return result;
  }

  async createContact(contact: InsertContact): Promise<Contact> {
    const [result] = await db.insert(contacts).values(contact).returning();
    return result;
  }

  async getContactById(id: string): Promise<Contact | undefined> {
    const [result] = await db.select().from(contacts).where(eq(contacts.id, id));
    return result;
  }

  async getContactsByUserProfileId(userProfileId: string): Promise<Contact[]> {
    return db
      .select()
      .from(contacts)
      .where(eq(contacts.userProfileId, userProfileId))
      .orderBy(desc(contacts.createdAt));
  }

  async updateContactEnrichment(id: string, enrichmentData: ContactEnrichmentData, citations: string[]): Promise<Contact | undefined> {
    const [result] = await db
      .update(contacts)
      .set({
        enrichmentData,
        enrichmentStatus: "completed",
        enrichmentCitations: citations,
        enrichedAt: new Date(),
      })
      .where(eq(contacts.id, id))
      .returning();
    return result;
  }

  async updateContactEnrichmentStatus(id: string, status: string): Promise<void> {
    await db
      .update(contacts)
      .set({ enrichmentStatus: status })
      .where(eq(contacts.id, id));
  }

  async getAllContacts(): Promise<Contact[]> {
    return db.select().from(contacts).orderBy(desc(contacts.createdAt));
  }
}

export const storage = new DatabaseStorage();
