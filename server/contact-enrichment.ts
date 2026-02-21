import { storage } from "./storage";
import type { ContactEnrichmentData, NewsItem } from "@shared/schema";
import { capturePerplexityLLMEvent } from "./posthog";
import * as fs from "fs";
import * as path from "path";

const PERPLEXITY_API_URL = "https://api.perplexity.ai/chat/completions";

const PERSON_ENRICHMENT_PROMPT = fs.readFileSync(
  path.join(process.cwd(), "server", "prompts", "contact-person-enrichment.txt"),
  "utf-8",
);

const COMPANY_ENRICHMENT_PROMPT = fs.readFileSync(
  path.join(process.cwd(), "server", "prompts", "contact-company-enrichment.txt"),
  "utf-8",
);

const NEWS_ENRICHMENT_PROMPT = fs.readFileSync(
  path.join(process.cwd(), "server", "prompts", "contact-news-enrichment.txt"),
  "utf-8",
);

function log(message: string) {
  const timestamp = new Date().toLocaleTimeString();
  console.log(`${timestamp} [contact-enrichment] ${message}`);
}

export function parseEmail(email: string): { local: string; domain: string } {
  const parts = email.toLowerCase().trim().split("@");
  return {
    local: parts[0] || "",
    domain: parts[1] || "",
  };
}

function buildPersonPrompt(params: {
  email: string;
  emailLocal: string;
  emailDomain: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  companyUrl?: string;
}): string {
  let prompt = PERSON_ENRICHMENT_PROMPT
    .replace("{{EMAIL}}", params.email)
    .replace("{{EMAIL_LOCAL}}", params.emailLocal)
    .replace("{{EMAIL_DOMAIN}}", params.emailDomain)
    .replace("{{FIRST_NAME_LINE}}", params.firstName ? `FIRST NAME: ${params.firstName}` : "")
    .replace("{{LAST_NAME_LINE}}", params.lastName ? `LAST NAME: ${params.lastName}` : "")
    .replace("{{COMPANY_NAME_LINE}}", params.companyName ? `COMPANY NAME: ${params.companyName}` : "")
    .replace("{{COMPANY_URL_LINE}}", params.companyUrl ? `COMPANY URL: ${params.companyUrl}` : "");

  return prompt.replace(/\n{3,}/g, "\n\n").trim();
}

function buildCompanyPrompt(params: {
  emailDomain: string;
  companyName?: string;
  companyUrl?: string;
}): string {
  let prompt = COMPANY_ENRICHMENT_PROMPT
    .replace("{{EMAIL_DOMAIN}}", params.emailDomain)
    .replace("{{COMPANY_NAME_LINE}}", params.companyName ? `COMPANY NAME: ${params.companyName}` : "")
    .replace("{{COMPANY_URL_LINE}}", params.companyUrl ? `COMPANY URL: ${params.companyUrl}` : "");

  return prompt.replace(/\n{3,}/g, "\n\n").trim();
}

function buildNewsPrompt(params: {
  personName?: string;
  personRole?: string;
  personCompany?: string;
  companyName?: string;
  emailDomain?: string;
}): string {
  const personParts: string[] = [];
  if (params.personName) personParts.push(`PERSON NAME: ${params.personName}`);
  if (params.personRole) personParts.push(`PERSON ROLE: ${params.personRole}`);
  if (params.personCompany) personParts.push(`PERSON COMPANY: ${params.personCompany}`);

  const companyParts: string[] = [];
  if (params.companyName) companyParts.push(`COMPANY NAME: ${params.companyName}`);
  if (params.emailDomain) companyParts.push(`COMPANY DOMAIN: ${params.emailDomain}`);

  let prompt = NEWS_ENRICHMENT_PROMPT
    .replace("{{PERSON_CONTEXT}}", personParts.length > 0 ? personParts.join("\n") : "No person identified")
    .replace("{{COMPANY_CONTEXT}}", companyParts.length > 0 ? companyParts.join("\n") : "No company identified");

  return prompt.replace(/\n{3,}/g, "\n\n").trim();
}

function parseJsonResponse(content: string): Record<string, any> {
  try {
    let jsonStr = content.trim();
    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      jsonStr = fenceMatch[1].trim();
    }
    const firstBrace = jsonStr.indexOf("{");
    const lastBrace = jsonStr.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1) {
      jsonStr = jsonStr.substring(firstBrace, lastBrace + 1);
    }
    return JSON.parse(jsonStr);
  } catch (err) {
    log(`Failed to parse JSON response: ${err}`);
    return {};
  }
}

function cleanValue(val: any): string | undefined {
  if (!val || typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.toLowerCase() === "n/a" || trimmed.toLowerCase() === "unknown" || trimmed.toLowerCase() === "not found" || trimmed.toLowerCase() === "not available") {
    return undefined;
  }
  return trimmed;
}

function parseNewsJson(content: string): { personNews: NewsItem[]; companyNews: NewsItem[] } {
  const parsed = parseJsonResponse(content);

  const personNews = (parsed.personNews || []).map((item: any) => ({
    headline: item.headline || "",
    summary: item.summary || "",
    source: item.source || undefined,
    url: item.url || undefined,
    date: item.date || undefined,
  })).filter((item: NewsItem) => item.headline && item.summary);

  const companyNews = (parsed.companyNews || []).map((item: any) => ({
    headline: item.headline || "",
    summary: item.summary || "",
    source: item.source || undefined,
    url: item.url || undefined,
    date: item.date || undefined,
  })).filter((item: NewsItem) => item.headline && item.summary);

  return { personNews, companyNews };
}

async function callPerplexity(
  promptMessages: Array<{ role: string; content: string }>,
  taskName: string,
  metadata: Record<string, any>,
): Promise<{ content: string; citations: string[]; usage: { prompt_tokens?: number; completion_tokens?: number } }> {
  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) {
    throw new Error("PERPLEXITY_API_KEY is not configured");
  }

  const startTime = Date.now();

  try {
    const response = await fetch(PERPLEXITY_API_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "sonar",
        messages: promptMessages,
        temperature: 0.2,
        top_p: 0.9,
        return_images: false,
        return_related_questions: false,
        stream: false,
        frequency_penalty: 1,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      const error = `Perplexity API error ${response.status}: ${errText}`;
      capturePerplexityLLMEvent({
        model: "sonar",
        promptMessages,
        latencyMs: Date.now() - startTime,
        success: false,
        error,
        metadata: { task: taskName, ...metadata },
      });
      throw new Error(error);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";
    const citations = data.citations || [];

    capturePerplexityLLMEvent({
      model: "sonar",
      promptMessages,
      responseContent: content,
      inputTokens: data.usage?.prompt_tokens,
      outputTokens: data.usage?.completion_tokens,
      latencyMs: Date.now() - startTime,
      success: true,
      metadata: { task: taskName, ...metadata },
    });

    return {
      content,
      citations,
      usage: data.usage || {},
    };
  } catch (err: any) {
    if (!err.message?.startsWith("Perplexity API error")) {
      capturePerplexityLLMEvent({
        model: "sonar",
        promptMessages,
        latencyMs: Date.now() - startTime,
        success: false,
        error: err.message,
        metadata: { task: taskName, ...metadata },
      });
    }
    throw err;
  }
}

export async function enrichContact(contactId: string): Promise<void> {
  const contact = await storage.getContactById(contactId);
  if (!contact) {
    throw new Error(`Contact ${contactId} not found`);
  }

  await storage.updateContactEnrichmentStatus(contactId, "enriching");

  const enrichmentData: ContactEnrichmentData = {};
  let allCitations: string[] = [];

  try {
    const personPrompt = buildPersonPrompt({
      email: contact.email,
      emailLocal: contact.emailLocal,
      emailDomain: contact.emailDomain,
      firstName: contact.firstName || undefined,
      lastName: contact.lastName || undefined,
      companyName: contact.companyName || undefined,
      companyUrl: contact.companyUrl || undefined,
    });

    const personMessages = [
      { role: "system", content: "You are a professional researcher specializing in finding detailed information about people from their email addresses and available context. Be thorough and precise. Search deeply for the person's professional background, current role, expertise, and social profiles. Only include information you can verify from real sources. Always respond with valid JSON only, no markdown formatting." },
      { role: "user", content: personPrompt },
    ];

    log(`Searching for person behind ${contact.email}...`);
    const personResult = await callPerplexity(personMessages, "contact_person_enrichment", {
      email: contact.email,
      emailDomain: contact.emailDomain,
    });

    const personData = parseJsonResponse(personResult.content);
    log(`Person search result keys: ${Object.keys(personData).join(", ")}`);

    let resolvedPersonName = "";
    let resolvedCompanyName = contact.companyName || "";

    enrichmentData.personSummary = cleanValue(personData.personSummary);
    enrichmentData.personRole = cleanValue(personData.personRole);
    enrichmentData.personLocation = cleanValue(personData.personLocation);
    enrichmentData.keyInterests = cleanValue(personData.keyInterests);
    enrichmentData.linkedinUrl = cleanValue(personData.linkedinUrl);
    enrichmentData.twitterUrl = cleanValue(personData.twitterUrl);
    enrichmentData.companySummary = cleanValue(personData.companySummary);
    enrichmentData.companyIndustry = cleanValue(personData.companyIndustry);
    enrichmentData.companySize = cleanValue(personData.companySize);
    enrichmentData.companyLocation = cleanValue(personData.companyLocation);
    enrichmentData.companyWebsite = cleanValue(personData.companyWebsite);
    enrichmentData.companyLinkedin = cleanValue(personData.companyLinkedin);

    const extractedCompanyName = cleanValue(personData.companyName);
    if (extractedCompanyName) {
      resolvedCompanyName = extractedCompanyName;
    }

    if (contact.firstName || contact.lastName) {
      resolvedPersonName = `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
    } else if (enrichmentData.personSummary) {
      const nameFromSummary = enrichmentData.personSummary.split(/\s+(is|serves|works|leads|founded|co-founded)/i)[0];
      if (nameFromSummary && nameFromSummary.length < 60) {
        resolvedPersonName = nameFromSummary.trim();
      }
    }

    log(`Person enrichment: summary=${!!enrichmentData.personSummary}, role=${enrichmentData.personRole || "none"}, name=${resolvedPersonName || "none"}`);
    allCitations = [...allCitations, ...personResult.citations];

    if (!enrichmentData.companySummary || enrichmentData.companySummary.length < 20) {
      log(`Running additional company search for domain ${contact.emailDomain}...`);
      const companyPrompt = buildCompanyPrompt({
        emailDomain: contact.emailDomain,
        companyName: contact.companyName || undefined,
        companyUrl: contact.companyUrl || undefined,
      });

      const companyMessages = [
        { role: "system", content: "You are a business research specialist. Provide detailed, factual information about companies based on their domain name and available context. Always respond with valid JSON only, no markdown formatting." },
        { role: "user", content: companyPrompt },
      ];

      const companyResult = await callPerplexity(companyMessages, "contact_company_enrichment", {
        emailDomain: contact.emailDomain,
        companyName: contact.companyName,
      });

      const companyData = parseJsonResponse(companyResult.content);

      if (!enrichmentData.companySummary) {
        enrichmentData.companySummary = cleanValue(companyData.companySummary);
      }
      if (!enrichmentData.companyIndustry) {
        enrichmentData.companyIndustry = cleanValue(companyData.companyIndustry);
      }
      if (!enrichmentData.companySize) {
        enrichmentData.companySize = cleanValue(companyData.companySize);
      }
      if (!enrichmentData.companyLocation) {
        enrichmentData.companyLocation = cleanValue(companyData.companyLocation);
      }
      if (!enrichmentData.companyWebsite) {
        enrichmentData.companyWebsite = cleanValue(companyData.companyWebsite);
      }
      if (!enrichmentData.companyLinkedin) {
        enrichmentData.companyLinkedin = cleanValue(companyData.companyLinkedin);
      }

      const extractedName = cleanValue(companyData.companyName);
      if (extractedName && !resolvedCompanyName) {
        resolvedCompanyName = extractedName;
      }

      allCitations = [...allCitations, ...companyResult.citations];
    }

    if (resolvedPersonName || resolvedCompanyName) {
      log(`Searching for news about ${resolvedPersonName || "person"} and ${resolvedCompanyName || contact.emailDomain}...`);

      const newsPrompt = buildNewsPrompt({
        personName: resolvedPersonName || undefined,
        personRole: enrichmentData.personRole || undefined,
        personCompany: resolvedCompanyName || undefined,
        companyName: resolvedCompanyName || undefined,
        emailDomain: contact.emailDomain,
      });

      const newsMessages = [
        { role: "system", content: "You are a news research specialist. Search for the most recent and relevant news about people and companies. Return results as valid JSON only, with no markdown formatting or code fences. Focus on verifiable news from the past 12 months." },
        { role: "user", content: newsPrompt },
      ];

      try {
        const newsResult = await callPerplexity(newsMessages, "contact_news_enrichment", {
          email: contact.email,
          personName: resolvedPersonName,
          companyName: resolvedCompanyName,
        });

        const { personNews, companyNews } = parseNewsJson(newsResult.content);

        if (personNews.length > 0) {
          enrichmentData.personNews = personNews;
        }
        if (companyNews.length > 0) {
          enrichmentData.companyNews = companyNews;
        }
        if (newsResult.citations.length > 0) {
          enrichmentData.newsCitations = newsResult.citations;
        }

        allCitations = [...allCitations, ...newsResult.citations];
        log(`Found ${personNews.length} person news items and ${companyNews.length} company news items`);
      } catch (newsErr: any) {
        log(`News search failed (non-fatal): ${newsErr.message}`);
      }
    }

    const uniqueCitations = Array.from(new Set(allCitations));
    await storage.updateContactEnrichment(contactId, enrichmentData, uniqueCitations);
    log(`Contact enrichment completed for ${contact.email}`);
  } catch (err: any) {
    log(`Contact enrichment failed for ${contact.email}: ${err.message}`);
    await storage.updateContactEnrichmentStatus(contactId, "failed");
    throw err;
  }
}

export function isPerplexityConfiguredForContacts(): boolean {
  return !!process.env.PERPLEXITY_API_KEY;
}
