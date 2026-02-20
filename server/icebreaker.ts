import Anthropic from "@anthropic-ai/sdk";
import { storage } from "./storage";
import * as fs from "fs";
import * as path from "path";

function log(message: string, source: string = "icebreaker") {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`${timestamp} [${source}] ${message}`);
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

  try {
    const response = await fetch(PERPLEXITY_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "sonar",
        messages: [
          {
            role: "system",
            content:
              "Provide a concise summary of recent news. Focus on facts. If no recent news is found, say so briefly.",
          },
          { role: "user", content: searchQuery },
        ],
        temperature: 0.1,
        top_p: 0.9,
        return_images: false,
        return_related_questions: false,
        stream: false,
      }),
    });

    if (!response.ok) {
      log(
        `Perplexity news search failed: ${response.status}`,
        "icebreaker",
      );
      return null;
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";
    const citations: string[] = Array.isArray(data.citations) ? data.citations : [];
    if (!content || content.length < 20) return null;

    const text = content
      .replace(/\*\*/g, "")
      .replace(/\[\d+\]/g, "")
      .replace(/#{1,4}\s*/g, "")
      .trim();

    return { text, citations };
  } catch (err: any) {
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

export async function generateIcebreakers(params: {
  userId?: string;
  speakerName: string;
  speakerCompany?: string;
  query?: string;
  usePerplexity?: boolean;
}): Promise<IcebreakerResponse> {
  const { userId, speakerName, speakerCompany, query, usePerplexity } = params;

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

  try {
    const presenterData = await storage.getPresenterByName(speakerName);
    if (presenterData) {
      speakerInfo = presenterData.speaker;
      enrichment = presenterData.enrichment;
    }
  } catch {
    log(`Could not find presenter data for ${speakerName}, proceeding with minimal context`, "icebreaker");
  }

  const speakerData = {
    name: speakerName,
    title: speakerInfo?.title,
    company: speakerCompany || speakerInfo?.company,
    bio: speakerInfo?.bio,
    enrichment,
  };

  let recentNews: PerplexityNewsResult | null = null;
  if (usePerplexity !== false) {
    recentNews = await fetchRecentNews(
      speakerName,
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

  const prompt = ICEBREAKER_PROMPT_TEMPLATE.replace(
    /\{\{USER_NAME\}\}/g,
    userName,
  )
    .replace(/\{\{USER_ROLE\}\}/g, userRole)
    .replace(/\{\{USER_COMPANY_CONTEXT\}\}/g, userCompanyCtx)
    .replace(/\{\{SPEAKER_NAME\}\}/g, speakerName)
    .replace(/\{\{SPEAKER_ROLE\}\}/g, speakerRole)
    .replace(/\{\{SPEAKER_COMPANY_CONTEXT\}\}/g, speakerCompanyCtx)
    .replace(/\{\{USER_CONTEXT\}\}/g, buildUserContext(userProfile))
    .replace(
      /\{\{SPEAKER_CONTEXT\}\}/g,
      buildSpeakerContext(speakerData),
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

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }],
  });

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