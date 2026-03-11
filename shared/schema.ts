import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, boolean, timestamp, jsonb, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const sxswEvents = pgTable("sxsw_events", {
  id: varchar("id").primaryKey(),
  eventId: text("event_id").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  date: text("date"),
  startTime: text("start_time"),
  endTime: text("end_time"),
  venue: text("venue"),
  venueBuilding: text("venue_building"),
  venueAddress: text("venue_address"),
  venueLat: text("venue_lat"),
  venueLon: text("venue_lon"),
  venueUrl: text("venue_url"),
  eventType: text("event_type"),
  eventUrl: text("event_url").notNull(),
  tags: text("tags").array(),
  tracks: text("tracks").array(),
  speakers: jsonb("speakers").$type<SpeakerInfo[]>(),
  imageUrl: text("image_url"),
  presentedBy: text("presented_by"),
  r2Uploaded: boolean("r2_uploaded").default(false),
  r2Key: text("r2_key"),
  qdrantUploaded: boolean("qdrant_uploaded").default(false),
  qdrantPointId: text("qdrant_point_id"),
  source: text("source").default("SXSW"),
  scrapedAt: timestamp("scraped_at").defaultNow(),
});

export const insertSxswEventSchema = createInsertSchema(sxswEvents).omit({
  scrapedAt: true,
});

export type InsertSxswEvent = z.infer<typeof insertSxswEventSchema>;
export type SxswEvent = typeof sxswEvents.$inferSelect;

export interface SpeakerInfo {
  name: string;
  title?: string;
  company?: string;
  imageUrl?: string;
  profileUrl?: string;
  entityId?: number;
  bio?: string;
  speakerType?: string;
}

export const speakerEnrichments = pgTable("speaker_enrichments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  speakerName: text("speaker_name").notNull(),
  speakerCompany: text("speaker_company"),
  entityId: integer("entity_id"),
  summary: text("summary"),
  companySummary: text("company_summary"),
  personLocation: text("person_location"),
  companyLocation: text("company_location"),
  keyInterests: text("key_interests"),
  linkedinUrl: text("linkedin_url"),
  companyWebsite: text("company_website"),
  citations: text("citations").array(),
  enrichedAt: timestamp("enriched_at").defaultNow(),
});

export const insertSpeakerEnrichmentSchema = createInsertSchema(speakerEnrichments).omit({
  id: true,
  enrichedAt: true,
});

export type InsertSpeakerEnrichment = z.infer<typeof insertSpeakerEnrichmentSchema>;
export type SpeakerEnrichment = typeof speakerEnrichments.$inferSelect;

export const scrapeJobs = pgTable("scrape_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  status: text("status").notNull().default("pending"),
  totalEvents: integer("total_events").default(0),
  scrapedEvents: integer("scraped_events").default(0),
  uploadedEvents: integer("uploaded_events").default(0),
  errors: integer("errors").default(0),
  errorMessages: text("error_messages").array(),
  startedAt: timestamp("started_at").defaultNow(),
  completedAt: timestamp("completed_at"),
});

export const insertScrapeJobSchema = createInsertSchema(scrapeJobs).omit({
  id: true,
  startedAt: true,
  completedAt: true,
});

export type InsertScrapeJob = z.infer<typeof insertScrapeJobSchema>;
export type ScrapeJob = typeof scrapeJobs.$inferSelect;

export interface QuizResponses {
  attendeeType?: string;
  experienceLevel?: string;
  primaryGoals?: string[];
  interests?: string[];
  preferredTracks?: string[];
  preferredEventTypes?: string[];
  preferredTags?: string[];
  networkingPreference?: string;
  scheduleStyle?: string;
  dietaryRestrictions?: string[];
  accessibilityNeeds?: string[];
  additionalAnswers?: Record<string, unknown>;
  completedAt?: string;
  lastUpdatedAt?: string;
}

export interface UserPreferences {
  interests?: string[];
  preferredTracks?: string[];
  preferredEventTypes?: string[];
  preferredTags?: string[];
  quizResponses?: QuizResponses;
  [key: string]: unknown;
}

export const userProfiles = pgTable("user_profiles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  deviceId: text("device_id").unique(),
  email: text("email").notNull().unique(),
  name: text("name"),
  phone: text("phone"),
  role: text("role"),
  company: text("company"),
  bio: text("bio"),
  badgeType: text("badge_type"),
  quizCompleted: boolean("quiz_completed").default(false),
  preferences: jsonb("preferences").$type<UserPreferences>().default({}),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertUserProfileSchema = createInsertSchema(userProfiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertUserProfile = z.infer<typeof insertUserProfileSchema>;
export type UserProfile = typeof userProfiles.$inferSelect;

export const savedEvents = pgTable("saved_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userProfileId: varchar("user_profile_id").notNull().references(() => userProfiles.id, { onDelete: "cascade" }),
  eventId: varchar("event_id").notNull().references(() => sxswEvents.id, { onDelete: "cascade" }),
  savedAt: timestamp("saved_at").defaultNow(),
}, (table) => [
  uniqueIndex("saved_events_user_event_idx").on(table.userProfileId, table.eventId),
]);

export const insertSavedEventSchema = createInsertSchema(savedEvents).omit({
  id: true,
  savedAt: true,
});

export type InsertSavedEvent = z.infer<typeof insertSavedEventSchema>;
export type SavedEvent = typeof savedEvents.$inferSelect;

export const savedSpeakers = pgTable("saved_speakers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userProfileId: varchar("user_profile_id").notNull().references(() => userProfiles.id, { onDelete: "cascade" }),
  speakerName: text("speaker_name").notNull(),
  speakerCompany: text("speaker_company"),
  savedAt: timestamp("saved_at").defaultNow(),
}, (table) => [
  uniqueIndex("saved_speakers_user_name_idx").on(table.userProfileId, table.speakerName),
]);

export const insertSavedSpeakerSchema = createInsertSchema(savedSpeakers).omit({
  id: true,
  savedAt: true,
});

export type InsertSavedSpeaker = z.infer<typeof insertSavedSpeakerSchema>;
export type SavedSpeaker = typeof savedSpeakers.$inferSelect;

export const savedCompanies = pgTable("saved_companies", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userProfileId: varchar("user_profile_id").notNull().references(() => userProfiles.id, { onDelete: "cascade" }),
  companyName: text("company_name").notNull(),
  savedAt: timestamp("saved_at").defaultNow(),
}, (table) => [
  uniqueIndex("saved_companies_user_name_idx").on(table.userProfileId, table.companyName),
]);

export const insertSavedCompanySchema = createInsertSchema(savedCompanies).omit({
  id: true,
  savedAt: true,
});

export type InsertSavedCompany = z.infer<typeof insertSavedCompanySchema>;
export type SavedCompany = typeof savedCompanies.$inferSelect;

export interface NewsItem {
  headline: string;
  summary: string;
  source?: string;
  url?: string;
  date?: string;
}

export interface ContactEnrichmentData {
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

export const contacts = pgTable("contacts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userProfileId: varchar("user_profile_id").references(() => userProfiles.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  emailLocal: text("email_local").notNull(),
  emailDomain: text("email_domain").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  companyName: text("company_name"),
  companyUrl: text("company_url"),
  phone: text("phone"),
  enrichmentData: jsonb("enrichment_data").$type<ContactEnrichmentData>(),
  enrichmentStatus: text("enrichment_status").default("pending"),
  enrichmentCitations: text("enrichment_citations").array(),
  createdAt: timestamp("created_at").defaultNow(),
  enrichedAt: timestamp("enriched_at"),
});

export const insertContactSchema = createInsertSchema(contacts).omit({
  id: true,
  createdAt: true,
  enrichedAt: true,
});

export type InsertContact = z.infer<typeof insertContactSchema>;
export type Contact = typeof contacts.$inferSelect;
