/**
 * Event Document Configuration
 *
 * This file defines what fields are included when building event documents
 * for Qdrant vectorization and R2 storage. Edit this file to change what
 * data gets indexed, vectorized, or stored externally.
 */

/**
 * VECTORIZATION CONFIG
 *
 * Controls what text is combined into the vector embedding for Qdrant search.
 * Each section can be toggled on/off. The label prefix (e.g., "Event:")
 * appears before the value in the vectorized text.
 *
 * The final text is truncated to `maxLength` characters before embedding.
 */
export const vectorizationConfig = {
  maxLength: 8000,

  preFields: [
    { field: "title", label: "Event", enabled: true },
    { field: "description", label: "Description", enabled: true },
  ],

  postFields: [
    { field: "presentedBy", label: "Presented by", enabled: true },
    { field: "eventType", label: "Event Type", enabled: true },
  ],

  trackFields: {
    enabled: true,
    label: "Tracks",
  },

  tagFields: {
    enabled: true,
    label: "Tags",
  },

  speakerFields: [
    { field: "name", label: "Speaker", enabled: true },
    { field: "company", label: "Company", enabled: true },
    { field: "title", label: "Title", enabled: true },
    { field: "bio", label: "Bio", enabled: true },
    { field: "speakerType", label: "Role", enabled: true },
  ],

  enrichmentFields: [
    { field: "summary", label: "Speaker Details", enabled: true },
    { field: "keyInterests", label: "Key Interests", enabled: true },
    { field: "personLocation", label: "Location", enabled: true },
    { field: "companySummary", label: "Company Details", enabled: true },
    { field: "companyLocation", label: "Company Location", enabled: true },
  ],
};

/**
 * PERSON VECTORIZATION CONFIG
 *
 * Controls what text is combined into the vector embedding for person/speaker
 * Qdrant points. These are standalone points separate from event points.
 */
export const personVectorizationConfig = {
  maxLength: 8000,

  fields: [
    { field: "name", label: "Person", enabled: true },
    { field: "title", label: "Title", enabled: true },
    { field: "company", label: "Company", enabled: true },
    { field: "bio", label: "Bio", enabled: true },
    { field: "speakerType", label: "Role", enabled: true },
  ],

  enrichmentFields: [
    { field: "summary", label: "About", enabled: true },
    { field: "keyInterests", label: "Key Interests", enabled: true },
    { field: "personLocation", label: "Location", enabled: true },
    { field: "companySummary", label: "Company Details", enabled: true },
    { field: "companyLocation", label: "Company Location", enabled: true },
  ],

  includeEventTitles: true,
  eventTitlesLabel: "Speaking at",
};

/**
 * COMPANY VECTORIZATION CONFIG
 *
 * Controls what text is combined into the vector embedding for company
 * Qdrant points. These are standalone points separate from event points.
 */
export const companyVectorizationConfig = {
  maxLength: 8000,

  enrichmentFields: [
    { field: "companySummary", label: "About", enabled: true },
    { field: "companyLocation", label: "Location", enabled: true },
    { field: "companyWebsite", label: "Website", enabled: true },
  ],

  includeSpeakerNames: true,
  speakerNamesLabel: "People",

  includeEventTitles: true,
  eventTitlesLabel: "Events",
};

/**
 * QDRANT FILTERABLE FIELDS
 *
 * Defines which payload fields are indexed in Qdrant for filtering.
 * - "keyword" indexes allow exact-match and "any" filtering
 * - "text" indexes allow full-text search within the field
 *
 * Add or remove entries to change what users can filter by in search.
 */
export const qdrantFilterableFields: Array<{
  field: string;
  schema: "keyword" | "text";
}> = [
  { field: "doc_type", schema: "keyword" },
  { field: "tracks", schema: "keyword" },
  { field: "event_type", schema: "keyword" },
  { field: "tags", schema: "keyword" },
  { field: "date", schema: "keyword" },
  { field: "date_int", schema: "integer" as any },
  { field: "start_time_minutes", schema: "integer" as any },
  { field: "end_time_minutes", schema: "integer" as any },
  { field: "venue", schema: "keyword" },
  { field: "venue_building", schema: "keyword" },
  { field: "source", schema: "keyword" },
  { field: "speaker_names", schema: "keyword" },
  { field: "company_names", schema: "keyword" },
  { field: "searchable_text", schema: "text" },
];

/**
 * R2 EVENT DOCUMENT CONFIG
 *
 * Controls which fields are included in the JSON documents uploaded to
 * Cloudflare R2 for AI search. Toggle fields on/off to control what
 * gets stored and indexed by Cloudflare AutoRAG.
 */
export const r2EventDocumentFields = {
  coreFields: [
    { field: "eventId", outputKey: "id", enabled: true },
    { field: "title", outputKey: "title", enabled: true },
    { field: "description", outputKey: "description", enabled: true, default: "" },
    { field: "date", outputKey: "date", enabled: true, default: "" },
    { field: "startTime", outputKey: "startTime", enabled: true, default: "" },
    { field: "endTime", outputKey: "endTime", enabled: true, default: "" },
    { field: "venue", outputKey: "venue", enabled: true, default: "" },
    { field: "venueBuilding", outputKey: "venueBuilding", enabled: true, default: "" },
    { field: "venueAddress", outputKey: "venueAddress", enabled: true, default: "" },
    { field: "venueLat", outputKey: "venueLat", enabled: true, default: "" },
    { field: "venueLon", outputKey: "venueLon", enabled: true, default: "" },
    { field: "venueUrl", outputKey: "venueUrl", enabled: true, default: "" },
    { field: "eventType", outputKey: "eventType", enabled: true, default: "" },
    { field: "eventUrl", outputKey: "eventUrl", enabled: true },
    { field: "imageUrl", outputKey: "imageUrl", enabled: true, default: "" },
    { field: "presentedBy", outputKey: "presentedBy", enabled: true, default: "" },
    { field: "source", outputKey: "source", enabled: true, default: "" },
    { field: "scrapedAt", outputKey: "scrapedAt", enabled: true },
  ],

  arrayFields: [
    { field: "tags", outputKey: "tags", enabled: true },
    { field: "tracks", outputKey: "tracks", enabled: true },
  ],

  includeSpeakers: true,
  speakerFields: [
    { field: "name", outputKey: "name", enabled: true },
    { field: "title", outputKey: "title", enabled: true, default: "" },
    { field: "company", outputKey: "company", enabled: true, default: "" },
    { field: "imageUrl", outputKey: "imageUrl", enabled: true, default: "" },
    { field: "profileUrl", outputKey: "profileUrl", enabled: true, default: "" },
    { field: "bio", outputKey: "bio", enabled: true, default: "" },
    { field: "speakerType", outputKey: "speakerType", enabled: true, default: "" },
    { field: "entityId", outputKey: "entityId", enabled: true, default: null },
  ],

  includePersonEnrichment: true,
  personEnrichmentFields: [
    { field: "summary", outputKey: "summary", enabled: true, default: "" },
    { field: "personLocation", outputKey: "personLocation", enabled: true, default: "" },
    { field: "keyInterests", outputKey: "keyInterests", enabled: true, default: "" },
    { field: "linkedinUrl", outputKey: "linkedinUrl", enabled: true, default: "" },
    { field: "citations", outputKey: "citations", enabled: true, default: [] },
  ],

  includeCompanyEnrichment: true,
  companyEnrichmentFields: [
    { field: "companySummary", outputKey: "companySummary", enabled: true, default: "" },
    { field: "companyLocation", outputKey: "companyLocation", enabled: true, default: "" },
    { field: "companyWebsite", outputKey: "companyWebsite", enabled: true, default: "" },
  ],
};
