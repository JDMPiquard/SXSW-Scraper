import Anthropic from "@anthropic-ai/sdk";
import { storage } from "./storage";
import * as fs from "fs";
import * as path from "path";
import { v4 as uuidv4 } from "uuid";
import { getPostHogClient, capturePerplexityLLMEvent } from "./posthog";
import { isInconclusiveResponse } from "./perplexity";

function log(message: string, source: string = "icebreaker") {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`${timestamp} [${source}] ${message}`);
}

const NEWS_INCONCLUSIVE_PATTERNS = [
  /no (?:recent|notable|significant|relevant|major|new)\s+(?:news|updates|developments|activity|announcements|articles|coverage|mentions)/i,
  /(?:hasn'?t|haven'?t|has not|have not)\s+(?:been )?(?:in the news|made (?:any )?(?:news|headlines)|had any (?:recent|notable))/i,
  /(?:no )?(?:publicly available|public)\s+(?:news|information|updates)/i,
  /(?:limited|little|minimal|scarce|sparse)\s+(?:news|information|coverage|details|online presence)/i,
  /(?:did not|didn'?t|does not|doesn'?t)\s+(?:find|have|yield|return|produce)\s+(?:any )?(?:recent|notable|specific|relevant)/i,
  /(?:there (?:is|are|were?) )?no\s+(?:news|updates|articles|coverage|mentions|results)\s+(?:found|available|about|regarding|for)/i,
  /(?:appears? to (?:be|have))\s+(?:a )?(?:relatively )?(?:private|low[- ]profile|under[- ]the[- ]radar)/i,
  /(?:not (?:much|a lot of|enough))\s+(?:information|news|coverage|data)/i,
  /(?:I (?:could|was) )?(?:not |un)?able to (?:find|locate|identify)\s+(?:any )?(?:recent|specific|notable)/i,
];

function isNewsInconclusive(content: string): boolean {
  return NEWS_INCONCLUSIVE_PATTERNS.some((p) => p.test(content));
}

const ICEBREAKER_PROMPT_TEMPLATE = fs.readFileSync(
  path.join(process.cwd(), "server", "prompts", "icebreaker.txt"),
  "utf-8",
);

const PERPLEXITY_API_URL = "https://api.perplexity.ai/chat/completions";

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
});

export interface IcebreakerResult {
  type: "casual" | "panel_question" | "value_first";
  title: string;
  message: string;
  context: string;
}

export interface IcebreakerResponse {
  icebreakers: IcebreakerResult[];
  userContext: {
    name: string;
    role?: string;
    company?: string;
  };
  speakerContext: {
    name: string;
    role?: string;
    company?: string;
  };
  usedPerplexity: boolean;
  sourceLinks: string[];
}

interface PerplexityNewsResult {
  text: string;
  citations: string[];
}

async function fetchRecentNews(
  speakerName: string,
  companyName?: string,
): Promise<PerplexityNewsResult | null> {
  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) return null;

  const searchQuery = companyName
    ? `Recent news about ${speakerName} at ${companyName}, or recent news about ${companyName}. Focus on notable achievements, product launches, announcements, or public appearances in the last 6 months.`
    : `Recent news about ${speakerName}. Focus on notable achievements, announcements, talks, or public appearances in the last 6 months.`;

  const promptMessages = [
    {
      role: "system",
      content:
        "Provide a concise summary of recent news. Focus on facts. If no recent news is found, say so briefly.",
    },
    { role: "user", content: searchQuery },
  ];
  const startTime = Date.now();

  try {
    const response = await fetch(PERPLEXITY_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "sonar",
        messages: promptMessages,
        temperature: 0.1,
        top_p: 0.9,
        return_images: false,
        return_related_questions: false,
        stream: false,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      capturePerplexityLLMEvent({
        model: "sonar",
        promptMessages,
        latencyMs: Date.now() - startTime,
        success: false,
        error: `Perplexity API error ${response.status}: ${errText}`,
        metadata: { task: "icebreaker_news_search", speaker: speakerName, company: companyName },
      });
      log(
        `Perplexity news search failed: ${response.status}`,
        "icebreaker",
      );
      return null;
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";
    const citations: string[] = Array.isArray(data.citations) ? data.citations : [];

    capturePerplexityLLMEvent({
      model: "sonar",
      promptMessages,
      responseContent: content,
      inputTokens: data.usage?.prompt_tokens,
      outputTokens: data.usage?.completion_tokens,
      latencyMs: Date.now() - startTime,
      success: true,
      metadata: { task: "icebreaker_news_search", speaker: speakerName, company: companyName, citationCount: citations.length },
    });

    if (!content || content.length < 20) return null;

    if (isInconclusiveResponse(content) || isNewsInconclusive(content)) {
      log(`Perplexity returned inconclusive news for ${speakerName}, skipping`, "icebreaker");
      return null;
    }

    const text = content
      .replace(/\*\*/g, "")
      .replace(/\[\d+\]/g, "")
      .replace(/#{1,4}\s*/g, "")
      .trim();

    if (text.length < 30) return null;

    return { text, citations };
  } catch (err: any) {
    capturePerplexityLLMEvent({
      model: "sonar",
      promptMessages,
      latencyMs: Date.now() - startTime,
      success: false,
      error: err.message,
      metadata: { task: "icebreaker_news_search", speaker: speakerName, company: companyName },
    });
    log(
      `Perplexity news search error: ${err.message}`,
      "icebreaker",
    );
    return null;
  }
}

function buildUserContext(profile: {
  name?: string | null;
  role?: string | null;
  company?: string | null;
  bio?: string | null;
  preferences?: any;
}): string {
  const parts: string[] = [];
  if (profile.name) parts.push(`Name: ${profile.name}`);
  if (profile.role) parts.push(`Role: ${profile.role}`);
  if (profile.company) parts.push(`Company: ${profile.company}`);
  if (profile.bio) parts.push(`Bio: ${profile.bio}`);
  if (profile.preferences?.interests?.length) {
    parts.push(`Interests: ${profile.preferences.interests.join(", ")}`);
  }
  if (profile.preferences?.quizResponses?.primaryGoals?.length) {
    parts.push(
      `Goals: ${profile.preferences.quizResponses.primaryGoals.join(", ")}`,
    );
  }
  return parts.length > 0
    ? parts.join("\n")
    : "No detailed profile available.";
}

function buildSpeakerContext(speaker: {
  name: string;
  title?: string;
  company?: string;
  bio?: string;
  enrichment?: {
    summary?: string | null;
    keyInterests?: string | null;
    companySummary?: string | null;
    personLocation?: string | null;
  } | null;
}): string {
  const parts: string[] = [];
  parts.push(`Name: ${speaker.name}`);
  if (speaker.title) parts.push(`Title: ${speaker.title}`);
  if (speaker.company) parts.push(`Company: ${speaker.company}`);
  if (speaker.bio) parts.push(`Bio: ${speaker.bio}`);
  if (speaker.enrichment?.summary)
    parts.push(`Background: ${speaker.enrichment.summary}`);
  if (speaker.enrichment?.keyInterests)
    parts.push(`Key Interests: ${speaker.enrichment.keyInterests}`);
  if (speaker.enrichment?.companySummary)
    parts.push(`Company Info: ${speaker.enrichment.companySummary}`);
  if (speaker.enrichment?.personLocation)
    parts.push(`Location: ${speaker.enrichment.personLocation}`);
  return parts.join("\n");
}

function buildEventsContext(events: { title: string; description?: string | null; date?: string | null; startTime?: string | null; venue?: string | null; tracks?: string[] | null; tags?: string[] | null }[]): string {
  if (!events.length) return "";
  const summaries = events.slice(0, 8).map((e) => {
    const parts: string[] = [`- "${e.title}"`];
    if (e.date) parts.push(`on ${e.date}${e.startTime ? ` at ${e.startTime}` : ""}`);
    if (e.venue) parts.push(`at ${e.venue}`);
    if (e.tracks?.length) parts.push(`[${e.tracks.join(", ")}]`);
    if (e.description) {
      const desc = e.description.replace(/<[^>]*>/g, "").trim();
      if (desc.length > 200) {
        parts.push(`— ${desc.substring(0, 200)}...`);
      } else if (desc) {
        parts.push(`— ${desc}`);
      }
    }
    return parts.join(" ");
  });
  return summaries.join("\n");
}

function buildCompanyContext(companyName: string, companySpeakers: { name: string; title?: string }[], companyEnrichment?: { companySummary?: string | null; companyLocation?: string | null; companyWebsite?: string | null } | null): string {
  const parts: string[] = [];
  parts.push(`Company: ${companyName}`);
  if (companyEnrichment?.companySummary) parts.push(`About: ${companyEnrichment.companySummary}`);
  if (companyEnrichment?.companyLocation) parts.push(`Location: ${companyEnrichment.companyLocation}`);
  if (companyEnrichment?.companyWebsite) parts.push(`Website: ${companyEnrichment.companyWebsite}`);
  const colleagues = companySpeakers.filter((s) => s.title).slice(0, 5);
  if (colleagues.length > 0) {
    parts.push(`Other speakers from this company: ${colleagues.map((s) => `${s.name} (${s.title})`).join(", ")}`);
  }
  return parts.join("\n");
}

export async function generateIcebreakers(params: {
  userId?: string;
  speakerName: string;
  speakerCompany?: string;
  speakerId?: number;
  query?: string;
  usePerplexity?: boolean;
}): Promise<IcebreakerResponse> {
  const { userId, speakerName, speakerCompany, speakerId, query, usePerplexity } = params;

  let userProfile: {
    name?: string | null;
    role?: string | null;
    company?: string | null;
    bio?: string | null;
    preferences?: any;
  } = { name: "An attendee" };

  if (userId) {
    const profile = await storage.getUserProfileById(userId);
    if (profile) {
      userProfile = profile;
    }
  }

  let speakerInfo: { name: string; title?: string; company?: string; bio?: string } | null = null;
  let enrichment: Awaited<ReturnType<typeof storage.getSpeakerEnrichment>> = null;
  let speakerEvents: { title: string; description?: string | null; date?: string | null; startTime?: string | null; venue?: string | null; tracks?: string[] | null; tags?: string[] | null }[] = [];

  try {
    let presenterData;
    if (speakerId) {
      presenterData = await storage.getPresenterByEntityId(speakerId);
    }
    if (!presenterData?.speaker) {
      presenterData = await storage.getPresenterByName(speakerName);
    }
    if (presenterData) {
      speakerInfo = presenterData.speaker;
      enrichment = presenterData.enrichment;
      speakerEvents = presenterData.events;
    }
  } catch {
    log(`Could not find presenter data for ${speakerName}${speakerId ? ` (id: ${speakerId})` : ""}, proceeding with minimal context`, "icebreaker");
  }

  const resolvedCompany = speakerCompany || speakerInfo?.company;

  let companySpeakers: { name: string; title?: string }[] = [];
  let companyEnrichment: Awaited<ReturnType<typeof storage.getSpeakerEnrichment>> = null;
  if (resolvedCompany) {
    try {
      const [speakers, companyData] = await Promise.all([
        storage.getSpeakersByCompany(resolvedCompany),
        storage.getCompanyEnrichments(resolvedCompany),
      ]);
      companySpeakers = speakers
        .filter((s) => s.name !== (speakerInfo?.name || speakerName))
        .map((s) => ({ name: s.name, title: s.title }));
      if (companyData.length > 0) {
        companyEnrichment = companyData[0];
      }
    } catch {
      log(`Could not fetch company data for ${resolvedCompany}`, "icebreaker");
    }
  }

  const speakerData = {
    name: speakerInfo?.name || speakerName,
    title: speakerInfo?.title,
    company: resolvedCompany,
    bio: speakerInfo?.bio,
    enrichment,
  };

  let recentNews: PerplexityNewsResult | null = null;
  if (usePerplexity !== false) {
    recentNews = await fetchRecentNews(
      speakerData.name,
      speakerData.company || speakerCompany,
    );
  }

  const userName = userProfile.name || "An attendee";
  const userRole = userProfile.role || "attendee";
  const userCompanyCtx = userProfile.company
    ? ` at ${userProfile.company}`
    : "";
  const speakerRole = speakerData.title || "speaker";
  const speakerCompanyCtx = speakerData.company
    ? ` at ${speakerData.company}`
    : "";

  const eventsCtx = buildEventsContext(speakerEvents);
  const companyCtx = resolvedCompany
    ? buildCompanyContext(resolvedCompany, companySpeakers, companyEnrichment)
    : "";

  const prompt = ICEBREAKER_PROMPT_TEMPLATE.replace(
    /\{\{USER_NAME\}\}/g,
    userName,
  )
    .replace(/\{\{USER_ROLE\}\}/g, userRole)
    .replace(/\{\{USER_COMPANY_CONTEXT\}\}/g, userCompanyCtx)
    .replace(/\{\{SPEAKER_NAME\}\}/g, speakerData.name)
    .replace(/\{\{SPEAKER_ROLE\}\}/g, speakerRole)
    .replace(/\{\{SPEAKER_COMPANY_CONTEXT\}\}/g, speakerCompanyCtx)
    .replace(/\{\{USER_CONTEXT\}\}/g, buildUserContext(userProfile))
    .replace(
      /\{\{SPEAKER_CONTEXT\}\}/g,
      buildSpeakerContext(speakerData),
    )
    .replace(
      /\{\{SPEAKER_EVENTS_CONTEXT\}\}/g,
      eventsCtx
        ? `## Their SXSW Sessions & Events\n\n${eventsCtx}`
        : "",
    )
    .replace(
      /\{\{COMPANY_CONTEXT\}\}/g,
      companyCtx
        ? `## Their Company\n\n${companyCtx}`
        : "",
    )
    .replace(
      /\{\{RECENT_NEWS_CONTEXT\}\}/g,
      recentNews
        ? `## Recent News & Activity\n\n${recentNews.text}`
        : "",
    )
    .replace(
      /\{\{CUSTOM_QUERY_CONTEXT\}\}/g,
      query
        ? `## Additional Instructions from the User\n\n${query}`
        : "",
    );

  const claudeModel = "claude-sonnet-4-5";
  const claudeStartTime = Date.now();
  const traceId = uuidv4();
  let response: Anthropic.Message;

  try {
    response = await anthropic.messages.create({
      model: claudeModel,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    });
  } catch (err: any) {
    const phClient = getPostHogClient();
    if (phClient) {
      phClient.capture({
        distinctId: userId || "anonymous",
        event: "$ai_generation",
        properties: {
          $ai_provider: "anthropic",
          $ai_model: claudeModel,
          $ai_input: prompt,
          $ai_output_choices: [],
          $ai_latency: (Date.now() - claudeStartTime) / 1000,
          $ai_is_error: true,
          $ai_error: err.message,
          $ai_trace_id: traceId,
          task: "icebreaker_generation",
          speaker: speakerName,
          speakerCompany: speakerData.company,
          usedPerplexity: !!recentNews,
        },
      });
      phClient.flush().catch(() => {});
    }
    throw err;
  }

  const textBlock = response.content.find((b) => b.type === "text");
  const rawText = textBlock?.text || "";

  let parsed: { icebreakers: IcebreakerResult[] };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      parsed = JSON.parse(jsonMatch[0]);
    } else {
      throw new Error("Failed to parse icebreaker response from AI");
    }
  }

  if (
    !parsed.icebreakers ||
    !Array.isArray(parsed.icebreakers) ||
    parsed.icebreakers.length !== 3
  ) {
    throw new Error("Invalid icebreaker response structure");
  }

  const phClient = getPostHogClient();
  if (phClient) {
    phClient.capture({
      distinctId: userId || "anonymous",
      event: "$ai_generation",
      properties: {
        $ai_provider: "anthropic",
        $ai_model: claudeModel,
        $ai_input: prompt,
        $ai_output_choices: [{ role: "assistant", content: rawText }],
        $ai_latency: (Date.now() - claudeStartTime) / 1000,
        $ai_is_error: false,
        $ai_trace_id: traceId,
        $ai_input_tokens: response.usage?.input_tokens,
        $ai_output_tokens: response.usage?.output_tokens,
        task: "icebreaker_generation",
        speaker: speakerName,
        speakerCompany: speakerData.company,
        userName,
        usedPerplexity: !!recentNews,
        sourceLinksCount: recentNews?.citations?.length || 0,
      },
    });
    phClient.flush().catch((err) => {
      console.error("[PostHog] Failed to flush icebreaker event:", err.message);
    });
    log(`[PostHog] Captured icebreaker generation (trace: ${traceId})`, "icebreaker");
  }

  log(
    `Generated icebreakers for ${speakerName} (user: ${userName})`,
    "icebreaker",
  );

  return {
    icebreakers: parsed.icebreakers,
    userContext: {
      name: userName,
      role: userProfile.role || undefined,
      company: userProfile.company || undefined,
    },
    speakerContext: {
      name: speakerName,
      role: speakerData.title || undefined,
      company: speakerData.company || undefined,
    },
    usedPerplexity: !!recentNews,
    sourceLinks: recentNews?.citations || [],
  };
}