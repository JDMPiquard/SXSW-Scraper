# SXSW Mobile App - API Integration Guide

**Base URL:** `https://<your-domain>`
**Content-Type:** `application/json` for all POST/PUT/PATCH requests

---

## 1. Authentication

All user-specific endpoints use **Stytch** for authentication. The mobile app authenticates via Stytch's SDK and passes the session token as a Bearer token in the `Authorization` header.

### 1.1 Check Auth Availability

```
GET /api/auth/status
```

**Response:**
```json
{
  "configured": true
}
```

Use this on app launch to determine if auth features should be shown.

### 1.2 Send Magic Link

```
POST /api/auth/login-magic-link
```

**Body:**
```json
{
  "email": "user@example.com"
}
```

**Response (200):**
```json
{
  "message": "Magic link sent to user@example.com"
}
```

The user receives an email with a magic link. When they tap it, your app should intercept the deep link and extract the `token` parameter.

### 1.3 Authenticate (Validate Token)

```
POST /api/auth/authenticate
```

**Body:**
```json
{
  "token": "<token-from-magic-link>",
  "type": "magic_links"
}
```

**Response (200):**
```json
{
  "session_token": "stytch-session-abc123...",
  "user": {
    "email": "user@example.com",
    "stytch_user_id": "user-live-..."
  }
}
```

**Important:** Store the `session_token` securely on the device. Use it for all subsequent authenticated requests.

### 1.4 Using the Session Token

For all authenticated requests, include the session token as a Bearer token:

```
Authorization: Bearer <session_token>
```

### 1.5 Get Current User

```
GET /api/auth/me
Authorization: Bearer <session_token>
```

**Response (200):**
```json
{
  "user": { ... },
  "profile": { "id": "uuid", "email": "user@example.com", ... }
}
```

### 1.6 Logout

```
POST /api/auth/logout
Authorization: Bearer <session_token>
```

**Response (200):**
```json
{
  "message": "Logged out"
}
```

---

## 2. User Profile

### 2.1 Get Profile

```
GET /api/mobile/me
Authorization: Bearer <session_token>
```

**Response (authenticated):**
```json
{
  "authenticated": true,
  "email": "user@example.com",
  "profile": {
    "id": "uuid-1234",
    "email": "user@example.com",
    "name": "Jane Doe",
    "phone": "+15551234567",
    "role": "Developer",
    "company": "Acme Inc",
    "bio": "Full-stack developer...",
    "preferences": {
      "interests": ["AI", "Web3"],
      "preferredTracks": ["Technology & Innovation"],
      "preferredEventTypes": ["Session", "Workshop"],
      "preferredTags": ["machine-learning"],
      "quizResponses": { ... }
    },
    "createdAt": "2026-02-01T00:00:00.000Z",
    "updatedAt": "2026-02-15T00:00:00.000Z"
  }
}
```

**Response (unauthenticated):**
```json
{
  "authenticated": false,
  "email": null,
  "profile": null
}
```

### 2.2 Update Profile

```
PATCH /api/mobile/me
Authorization: Bearer <session_token>
```

**Body** (all fields optional):
```json
{
  "name": "Jane Doe",
  "phone": "+15551234567",
  "role": "Developer",
  "company": "Acme Inc",
  "bio": "Full-stack developer passionate about AI"
}
```

**Response (200):** Updated profile object.

**Note:** `id`, `email`, `createdAt`, and `updatedAt` cannot be changed via this endpoint.

---

## 3. Profile Quiz

The quiz captures user preferences to personalize their SXSW experience. Quiz responses are stored within the user's preferences and are also reflected as top-level preference fields (interests, preferred tracks, etc.) for use by recommendation features.

### 3.1 Get Quiz State

```
GET /api/mobile/me/quiz
Authorization: Bearer <session_token>
```

**Response (quiz completed):**
```json
{
  "completed": true,
  "responses": {
    "attendeeType": "professional",
    "experienceLevel": "returning",
    "primaryGoals": ["networking", "learning", "discovering-startups"],
    "interests": ["AI", "Music Tech", "Sustainability"],
    "preferredTracks": ["Technology & Innovation", "Music"],
    "preferredEventTypes": ["Session", "Workshop", "Networking Event"],
    "preferredTags": ["machine-learning", "startup", "sustainability"],
    "networkingPreference": "structured",
    "scheduleStyle": "packed",
    "dietaryRestrictions": ["vegetarian"],
    "accessibilityNeeds": [],
    "additionalAnswers": {},
    "completedAt": "2026-02-15T10:30:00.000Z",
    "lastUpdatedAt": "2026-02-15T10:30:00.000Z"
  }
}
```

**Response (quiz not taken):**
```json
{
  "completed": false,
  "responses": null
}
```

**Response (unauthenticated):**
```json
{
  "completed": false,
  "responses": null
}
```

### 3.2 Submit / Update Quiz

```
PUT /api/mobile/me/quiz
Authorization: Bearer <session_token>
```

**Body:**
```json
{
  "attendeeType": "professional",
  "experienceLevel": "returning",
  "primaryGoals": ["networking", "learning"],
  "interests": ["AI", "Music Tech", "Sustainability"],
  "preferredTracks": ["Technology & Innovation", "Music"],
  "preferredEventTypes": ["Session", "Workshop"],
  "preferredTags": ["machine-learning", "startup"],
  "networkingPreference": "structured",
  "scheduleStyle": "packed",
  "dietaryRestrictions": ["vegetarian"],
  "accessibilityNeeds": [],
  "additionalAnswers": {
    "customQuestion1": "answer1"
  },
  "completed": true
}
```

**All fields are optional.** You can submit partial quiz data (e.g., after each step) and set `"completed": true` on the final submission.

**Field Details:**

| Field | Type | Description |
|---|---|---|
| `attendeeType` | string | e.g., "professional", "student", "creator", "investor" |
| `experienceLevel` | string | e.g., "first-time", "returning", "veteran" |
| `primaryGoals` | string[] | e.g., ["networking", "learning", "discovering-startups", "entertainment"] |
| `interests` | string[] | Free-form interest tags |
| `preferredTracks` | string[] | SXSW track names (use `/api/mobile/filters` to get available tracks) |
| `preferredEventTypes` | string[] | Event type names (use `/api/mobile/filters` to get available types) |
| `preferredTags` | string[] | Tag names for filtering |
| `networkingPreference` | string | e.g., "structured", "casual", "minimal" |
| `scheduleStyle` | string | e.g., "packed", "balanced", "relaxed" |
| `dietaryRestrictions` | string[] | e.g., ["vegetarian", "gluten-free"] |
| `accessibilityNeeds` | string[] | e.g., ["wheelchair", "hearing-assistance"] |
| `additionalAnswers` | object | Flexible key-value for custom quiz questions |
| `completed` | boolean | Set `true` to mark quiz as finished (sets `completedAt` timestamp) |

**Response (200):**
```json
{
  "completed": true,
  "responses": {
    "attendeeType": "professional",
    "experienceLevel": "returning",
    ...
    "completedAt": "2026-02-15T10:30:00.000Z",
    "lastUpdatedAt": "2026-02-15T10:30:00.000Z"
  }
}
```

**Incremental Quiz Flow (recommended):**
1. After each quiz screen, `PUT /api/mobile/me/quiz` with that screen's fields (without `"completed": true`)
2. On the final screen, include `"completed": true` to mark the quiz done
3. This allows users to resume an incomplete quiz later

---

## 4. Saved Events

### 4.1 List Saved Events

```
GET /api/mobile/me/saved-events
Authorization: Bearer <session_token>
```

**Response (200):** Array of full event objects, ordered by most recently saved first.
```json
[
  {
    "id": "sxsw-2026-abc123",
    "eventId": "abc123",
    "title": "The Future of AI",
    "description": "...",
    "date": "2026-03-14",
    "startTime": "10:00",
    "endTime": "11:00",
    "venue": "Austin Convention Center",
    "venueBuilding": "Hall 1",
    "eventType": "Session",
    "eventUrl": "https://schedule.sxsw.com/...",
    "tags": ["AI", "machine-learning"],
    "tracks": ["Technology & Innovation"],
    "speakers": [
      {
        "name": "Jane Smith",
        "title": "CEO",
        "company": "AI Corp",
        "imageUrl": "https://...",
        "profileUrl": "https://schedule.sxsw.com/2026/contributors/123456"
      }
    ],
    "imageUrl": "https://...",
    "source": "SXSW"
  }
]
```

**Unauthenticated:** Returns `[]`

### 4.2 Save an Event

```
POST /api/mobile/me/saved-events
Authorization: Bearer <session_token>
```

**Body:**
```json
{
  "eventId": "sxsw-2026-abc123"
}
```

**Note:** `eventId` is the event's `id` field (the primary key), not the `eventId` field.

**Response (201):**
```json
{
  "id": "uuid",
  "userProfileId": "uuid",
  "eventId": "sxsw-2026-abc123",
  "savedAt": "2026-02-15T10:30:00.000Z"
}
```

**Idempotent:** Saving an already-saved event returns the existing record (200).

### 4.3 Unsave an Event

```
DELETE /api/mobile/me/saved-events/:eventId
Authorization: Bearer <session_token>
```

**Example:** `DELETE /api/mobile/me/saved-events/sxsw-2026-abc123`

**Response (200):**
```json
{
  "message": "Event unsaved"
}
```

### 4.4 Check if Event is Saved

```
GET /api/mobile/me/saved-events/:eventId/check
Authorization: Bearer <session_token>
```

**Response (200):**
```json
{
  "saved": true
}
```

**Unauthenticated:** Returns `{ "saved": false }`

---

## 5. Saved Speakers

Speakers are identified by their **name** (the unique key used across the system).

### 5.1 List Saved Speakers

```
GET /api/mobile/me/saved-speakers
Authorization: Bearer <session_token>
```

**Response (200):** Array of enriched speaker objects, ordered by most recently saved first.
```json
[
  {
    "speakerName": "Jane Smith",
    "speakerCompany": "AI Corp",
    "savedAt": "2026-02-15T10:30:00.000Z",
    "speaker": {
      "name": "Jane Smith",
      "title": "CEO",
      "company": "AI Corp",
      "imageUrl": "https://images.sxsw.com/...",
      "profileUrl": "https://schedule.sxsw.com/2026/contributors/123456",
      "bio": "Jane is a leader in artificial intelligence...",
      "speakerType": "Speaker"
    },
    "eventCount": 3,
    "enrichment": {
      "summary": "Jane Smith is the CEO of AI Corp, a leading...",
      "keyInterests": "artificial intelligence, machine learning, ethics in AI",
      "personLocation": "San Francisco, CA",
      "linkedinUrl": "https://linkedin.com/in/janesmith",
      "companySummary": "AI Corp is a ...",
      "companyLocation": "San Francisco, CA",
      "companyWebsite": "https://aicorp.com"
    }
  }
]
```

**Unauthenticated:** Returns `[]`

**Note:** If a speaker is no longer found in event data, the `speaker` field will be `null` and `eventCount` will be `0`. The `enrichment` field will also be `null` if Perplexity AI hasn't enriched this speaker yet.

### 5.2 Save a Speaker

```
POST /api/mobile/me/saved-speakers
Authorization: Bearer <session_token>
```

**Body:**
```json
{
  "speakerName": "Jane Smith",
  "speakerCompany": "AI Corp"
}
```

| Field | Required | Description |
|---|---|---|
| `speakerName` | Yes | The speaker's full name (must match exactly as shown in event data) |
| `speakerCompany` | No | The speaker's company (stored for reference) |

**Response (201):**
```json
{
  "id": "uuid",
  "userProfileId": "uuid",
  "speakerName": "Jane Smith",
  "speakerCompany": "AI Corp",
  "savedAt": "2026-02-15T10:30:00.000Z"
}
```

**Idempotent:** Saving an already-saved speaker returns the existing record.

### 5.3 Unsave a Speaker

```
DELETE /api/mobile/me/saved-speakers/:speakerName
Authorization: Bearer <session_token>
```

**Example:** `DELETE /api/mobile/me/saved-speakers/Jane%20Smith`

**Important:** The speaker name must be URL-encoded (spaces become `%20`).

**Response (200):**
```json
{
  "message": "Speaker unsaved"
}
```

### 5.4 Check if Speaker is Saved

```
GET /api/mobile/me/saved-speakers/:speakerName/check
Authorization: Bearer <session_token>
```

**Example:** `GET /api/mobile/me/saved-speakers/Jane%20Smith/check`

**Response (200):**
```json
{
  "saved": true
}
```

**Unauthenticated:** Returns `{ "saved": false }`

---

## 6. Saved Companies

Companies are identified by their **name**.

### 6.1 List Saved Companies

```
GET /api/mobile/me/saved-companies
Authorization: Bearer <session_token>
```

**Response (200):** Array of enriched company objects, ordered by most recently saved first.
```json
[
  {
    "companyName": "AI Corp",
    "savedAt": "2026-02-15T10:30:00.000Z",
    "speakerCount": 5,
    "eventCount": 8,
    "speakers": [
      {
        "name": "Jane Smith",
        "title": "CEO",
        "imageUrl": "https://images.sxsw.com/..."
      }
    ],
    "enrichment": {
      "companySummary": "AI Corp is a leading artificial intelligence company...",
      "companyLocation": "San Francisco, CA",
      "companyWebsite": "https://aicorp.com"
    }
  }
]
```

**Unauthenticated:** Returns `[]`

**Note:** The `speakers` array includes up to 5 speakers from the company. `enrichment` is `null` if the company hasn't been AI-enriched yet.

### 6.2 Save a Company

```
POST /api/mobile/me/saved-companies
Authorization: Bearer <session_token>
```

**Body:**
```json
{
  "companyName": "AI Corp"
}
```

**Response (201):**
```json
{
  "id": "uuid",
  "userProfileId": "uuid",
  "companyName": "AI Corp",
  "savedAt": "2026-02-15T10:30:00.000Z"
}
```

**Idempotent:** Saving an already-saved company returns the existing record.

### 6.3 Unsave a Company

```
DELETE /api/mobile/me/saved-companies/:companyName
Authorization: Bearer <session_token>
```

**Example:** `DELETE /api/mobile/me/saved-companies/AI%20Corp`

**Important:** The company name must be URL-encoded.

**Response (200):**
```json
{
  "message": "Company unsaved"
}
```

### 6.4 Check if Company is Saved

```
GET /api/mobile/me/saved-companies/:companyName/check
Authorization: Bearer <session_token>
```

**Response (200):**
```json
{
  "saved": true
}
```

**Unauthenticated:** Returns `{ "saved": false }`

---

## 7. Data Endpoints (Public)

These endpoints do not require authentication.

### 7.1 List Events

```
GET /api/mobile/events?search=AI&track=Technology&eventType=Session&source=SXSW&page=1&limit=20
```

**Query Parameters:**

| Param | Type | Description |
|---|---|---|
| `search` | string | Search in title and description |
| `track` | string | Filter by track name |
| `eventType` | string | Filter by event type |
| `source` | string | Filter by source ("SXSW", "SXSW EDU", "unofficial") |
| `tag` | string | Filter by tag |
| `date` | string | Filter by date (YYYY-MM-DD) |
| `page` | number | Page number (default: 1) |
| `limit` | number | Results per page (default: 20, max: 100) |

**Response (200):**
```json
{
  "events": [ ... ],
  "total": 1500,
  "page": 1,
  "limit": 20,
  "totalPages": 75
}
```

### 7.2 Get Event by ID

```
GET /api/mobile/events/:id
```

**Response (200):** Full event object with enriched speaker data (including enrichment info).

### 7.3 Search Presenters

```
GET /api/mobile/presenters?search=Jane&company=AI+Corp&page=1&limit=20
```

### 7.4 Get Presenter by Name

```
GET /api/mobile/presenters/:name
```

**Response (200):**
```json
{
  "speaker": {
    "name": "Jane Smith",
    "title": "CEO",
    "company": "AI Corp",
    "imageUrl": "...",
    "profileUrl": "https://schedule.sxsw.com/2026/contributors/123456",
    "bio": "...",
    "speakerType": "Speaker"
  },
  "events": [ ... ],
  "enrichment": {
    "summary": "...",
    "keyInterests": "...",
    "personLocation": "...",
    "linkedinUrl": "...",
    "companySummary": "...",
    "companyLocation": "...",
    "companyWebsite": "..."
  }
}
```

### 7.5 Search Companies

```
GET /api/mobile/companies?search=AI&page=1&limit=20
```

### 7.6 Get Company by Name

```
GET /api/mobile/companies/:name
```

**Response (200):**
```json
{
  "company": "AI Corp",
  "speakers": [ ... ],
  "events": [ ... ],
  "enrichment": { ... }
}
```

### 7.7 Unified Search

```
GET /api/mobile/search?q=artificial+intelligence
```

Searches across events, presenters, and companies simultaneously.

### 7.8 Get Filter Options

```
GET /api/mobile/filters
```

**Response (200):**
```json
{
  "tracks": ["Technology & Innovation", "Music", ...],
  "eventTypes": ["Session", "Workshop", "Networking Event", ...],
  "sources": ["SXSW", "SXSW EDU", "unofficial"]
}
```

Use this to populate filter dropdowns and quiz option lists.

---

## 8. AI-Powered Search

### 8.1 Get AI Search Options

```
GET /api/mobile/ai-search/filters
```

Returns available filter fields, backends, and reranking status.

### 8.2 Semantic Search

```
POST /api/mobile/ai-search
```

**Body:**
```json
{
  "query": "sessions about AI ethics and responsible technology",
  "maxResults": 10,
  "backend": "qdrant",
  "rerank": true,
  "types": ["event", "person", "company"],
  "filters": {
    "tracks": ["Technology & Innovation"],
    "event_type": "Session",
    "date": "2026-03-14",
    "source": "SXSW"
  },
  "startDate": "2026-03-08",
  "endDate": "2026-03-16"
}
```

| Field | Required | Description |
|---|---|---|
| `query` | Yes | Natural language search query |
| `maxResults` | No | Max results (default: 20) |
| `backend` | No | "qdrant" (default) or "r2" |
| `rerank` | No | Enable BGE reranking (default: true if configured) |
| `types` | No | Filter by doc type: "event", "person", "company" |
| `filters` | No | Filter object (tracks, event_type, tags, date, venue, source, speaker_names, company_names) |
| `startDate` | No | Filter events starting after this date |
| `endDate` | No | Filter events ending before this date |

**Response (200):**
```json
{
  "success": true,
  "backend": "qdrant",
  "reranked": true,
  "rerankAvailable": true,
  "results": [
    {
      "type": "event",
      "score": 0.89,
      "originalScore": 0.72,
      "data": {
        "id": "sxsw-2026-abc",
        "title": "AI Ethics in Practice",
        "speakers": [
          {
            "name": "...",
            "profileUrl": "https://...",
            "enrichment": { ... }
          }
        ],
        ...
      }
    },
    {
      "type": "person",
      "score": 0.85,
      "data": {
        "name": "Jane Smith",
        "title": "CEO",
        "company": "AI Corp",
        "imageUrl": "...",
        "profileUrl": "https://...",
        "eventCount": 3,
        "enrichment": { ... }
      }
    },
    {
      "type": "company",
      "score": 0.80,
      "data": {
        "company": "AI Corp",
        "speakerCount": 5,
        "eventCount": 8,
        "speakers": [ ... ],
        "enrichment": { ... }
      }
    }
  ]
}
```

### 8.3 LLM Proxy

```
POST /api/mobile/llm
```

**Body:**
```json
{
  "messages": [
    { "role": "user", "content": "What are the best AI sessions at SXSW 2026?" }
  ],
  "systemPrompt": "You are a helpful SXSW guide.",
  "maxTokens": 1000
}
```

Proxies to Anthropic Claude for conversational AI features.

---

## 9. Error Handling

All endpoints follow a consistent error format:

```json
{
  "message": "Human-readable error description"
}
```

For validation errors (400):
```json
{
  "message": "Invalid request",
  "errors": {
    "speakerName": ["Required"]
  }
}
```

**HTTP Status Codes:**

| Code | Meaning |
|---|---|
| 200 | Success |
| 201 | Created (save operations) |
| 400 | Bad request / validation error |
| 401 | Authentication required |
| 404 | Resource not found |
| 500 | Internal server error |

---

## 10. Recommended Integration Flow

### First Launch
1. `GET /api/auth/status` - Check if auth is available
2. Show login screen if auth is configured

### After Login
1. `POST /api/auth/login-magic-link` - Send magic link
2. User taps link in email -> app intercepts deep link
3. `POST /api/auth/authenticate` - Validate token, get session
4. `GET /api/mobile/me` - Load profile
5. `GET /api/mobile/me/quiz` - Check if quiz is completed
6. If quiz not completed, show quiz flow

### Quiz Flow
1. `GET /api/mobile/filters` - Get available tracks, event types for quiz options
2. Show quiz screens one at a time
3. After each screen: `PUT /api/mobile/me/quiz` with that screen's answers
4. On final screen: include `"completed": true`

### Browsing Events
1. `GET /api/mobile/events` - List with filters/pagination
2. `GET /api/mobile/events/:id` - Event detail
3. `GET /api/mobile/me/saved-events/:id/check` - Check save state for toggle button
4. `POST /api/mobile/me/saved-events` or `DELETE /api/mobile/me/saved-events/:id` - Toggle save

### Browsing Speakers
1. `GET /api/mobile/presenters` - Search/browse speakers
2. `GET /api/mobile/presenters/:name` - Speaker detail with events and enrichment
3. `GET /api/mobile/me/saved-speakers/:name/check` - Check save state
4. `POST /api/mobile/me/saved-speakers` or `DELETE /api/mobile/me/saved-speakers/:name` - Toggle save

### Browsing Companies
1. `GET /api/mobile/companies` - Search/browse companies
2. `GET /api/mobile/companies/:name` - Company detail with speakers and events
3. `GET /api/mobile/me/saved-companies/:name/check` - Check save state
4. `POST /api/mobile/me/saved-companies` or `DELETE /api/mobile/me/saved-companies/:name` - Toggle save

### My Saved Items Tab
1. `GET /api/mobile/me/saved-events` - Full event objects
2. `GET /api/mobile/me/saved-speakers` - Enriched speaker data
3. `GET /api/mobile/me/saved-companies` - Enriched company data

### AI Search
1. `POST /api/mobile/ai-search` - Natural language search
2. Results come as mixed types (event/person/company) - render each type differently

---

## 11. URL Encoding Notes

When using speaker or company names in URL paths (DELETE, check endpoints), names must be **URL-encoded**:

- Spaces: `Jane Smith` -> `Jane%20Smith`
- Ampersands: `AT&T` -> `AT%26T`
- Special characters: encode with `encodeURIComponent()` (JavaScript) or equivalent

---

## 12. Offline / Caching Recommendations

- Cache `GET /api/mobile/filters` locally (changes infrequently)
- Cache event listings with short TTL (5-10 minutes)
- Cache saved items locally and sync on app foreground
- Use `/check` endpoints to verify saved state when displaying individual items
- Quiz state can be cached locally and synced on connectivity restore
