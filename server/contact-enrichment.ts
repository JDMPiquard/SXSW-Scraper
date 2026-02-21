import { storage } from "./storage";
import type { ContactEnrichmentData, NewsItem } from "@shared/schema";
import { capturePerplexityLLMEvent } from "./posthog";
import { isInconclusiveResponse } from "./perplexity";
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

const cleanMarkdown = (text: string) =>
  text.replace(/\*\*/g, "").replace(/\[\d+\]/g, "").replace(/#{1,4}\s*/g, "").replace(/\n{3,}/g, "\n\n").trim();

function extractField(cleaned: string, label: string, allLabels: string[]): string {
  const nextPattern = allLabels.filter(l => l !== label).map(l => l + ":?").join("|");
  const regex = new RegExp(`${label}:?\\s*([\\s\\S]*?)(?=${nextPattern}|$)`, "i");
  const match = cleaned.match(regex);
  if (!match) return "";
  const val = match[1].replace(/\n{3,}/g, "\n\n").trim();
  return (val.toLowerCase() === "n/a" || val.toLowerCase() === "unknown" || val.toLowerCase() === "not found") ? "" : val;
}

function parseNewsJson(content: string): { personNews: NewsItem[]; companyNews: NewsItem[] } {
  try {
    let jsonStr = content.trim();
    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      jsonStr = fenceMatch[1].trim();
    }
    const parsed = JSON.parse(jsonStr);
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
  } catch (err) {
    log(`Failed to parse news JSON: ${err}`);
    return { personNews: [], companyNews: [] };
  }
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
      { role: "system", content: "You are a professional researcher specializing in finding detailed information about people from their email addresses and available context. Be thorough and precise. Search deeply for the person's professional background, current role, expertise, and social profiles. Only include information you can verify from real sources." },
      { role: "user", content: personPrompt },
    ];

    log(`Searching for person behind ${contact.email}...`);
    const personResult = await callPerplexity(personMessages, "contact_person_enrichment", {
      email: contact.email,
      emailDomain: contact.emailDomain,
    });

    const personCleaned = cleanMarkdown(personResult.content);
    const personLabels = [
      "PERSON_SUMMARY", "PERSON_ROLE", "PERSON_LOCATION", "KEY_INTERESTS",
      "LINKEDIN", "TWITTER", "COMPANY_NAME", "COMPANY_SUMMARY",
      "COMPANY_INDUSTRY", "COMPANY_SIZE", "COMPANY_LOCATION", "COMPANY_WEBSITE", "COMPANY_LINKEDIN",
    ];

    let resolvedPersonName = "";
    let resolvedCompanyName = contact.companyName || "";

    if (!isInconclusiveResponse(personResult.content)) {
      enrichmentData.personSummary = extractField(personCleaned, "PERSON_SUMMARY", personLabels) || undefined;
      enrichmentData.personRole = extractField(personCleaned, "PERSON_ROLE", personLabels) || undefined;
      enrichmentData.personLocation = extractField(personCleaned, "PERSON_LOCATION", personLabels) || undefined;
      enrichmentData.keyInterests = extractField(personCleaned, "KEY_INTERESTS", personLabels) || undefined;
      enrichmentData.linkedinUrl = extractField(personCleaned, "LINKEDIN", personLabels) || undefined;
      enrichmentData.twitterUrl = extractField(personCleaned, "TWITTER", personLabels) || undefined;
      enrichmentData.companySummary = extractField(personCleaned, "COMPANY_SUMMARY", personLabels) || undefined;
      enrichmentData.companyIndustry = extractField(personCleaned, "COMPANY_INDUSTRY", personLabels) || undefined;
      enrichmentData.companySize = extractField(personCleaned, "COMPANY_SIZE", personLabels) || undefined;
      enrichmentData.companyLocation = extractField(personCleaned, "COMPANY_LOCATION", personLabels) || undefined;
      enrichmentData.companyWebsite = extractField(personCleaned, "COMPANY_WEBSITE", personLabels) || undefined;
      enrichmentData.companyLinkedin = extractField(personCleaned, "COMPANY_LINKEDIN", personLabels) || undefined;

      const extractedCompanyName = extractField(personCleaned, "COMPANY_NAME", personLabels);
      if (extractedCompanyName) {
        resolvedCompanyName = extractedCompanyName;
      }

      if (enrichmentData.personSummary) {
        const nameFromSummary = enrichmentData.personSummary.split(/\s+(is|serves|works|leads|founded|co-founded)/i)[0];
        if (nameFromSummary && nameFromSummary.length < 60) {
          resolvedPersonName = nameFromSummary.trim();
        }
      }
      if (contact.firstName || contact.lastName) {
        resolvedPersonName = `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
      }
    }

    allCitations = [...allCitations, ...personResult.citations];

    if (!enrichmentData.companySummary || enrichmentData.companySummary.length < 20) {
      log(`Running additional company search for domain ${contact.emailDomain}...`);
      const companyPrompt = buildCompanyPrompt({
        emailDomain: contact.emailDomain,
        companyName: contact.companyName || undefined,
        companyUrl: contact.companyUrl || undefined,
      });

      const companyMessages = [
        { role: "system", content: "You are a business research specialist. Provide detailed, factual information about companies based on their domain name and available context." },
        { role: "user", content: companyPrompt },
      ];

      const companyResult = await callPerplexity(companyMessages, "contact_company_enrichment", {
        emailDomain: contact.emailDomain,
        companyName: contact.companyName,
      });

      const companyCleaned = cleanMarkdown(companyResult.content);
      const companyLabels = [
        "COMPANY_NAME", "COMPANY_SUMMARY", "COMPANY_INDUSTRY", "COMPANY_SIZE",
        "COMPANY_LOCATION", "COMPANY_WEBSITE", "COMPANY_LINKEDIN", "KEY_PRODUCTS",
      ];

      if (!isInconclusiveResponse(companyResult.content)) {
        if (!enrichmentData.companySummary) {
          enrichmentData.companySummary = extractField(companyCleaned, "COMPANY_SUMMARY", companyLabels) || undefined;
        }
        if (!enrichmentData.companyIndustry) {
          enrichmentData.companyIndustry = extractField(companyCleaned, "COMPANY_INDUSTRY", companyLabels) || undefined;
        }
        if (!enrichmentData.companySize) {
          enrichmentData.companySize = extractField(companyCleaned, "COMPANY_SIZE", companyLabels) || undefined;
        }
        if (!enrichmentData.companyLocation) {
          enrichmentData.companyLocation = extractField(companyCleaned, "COMPANY_LOCATION", companyLabels) || undefined;
        }
        if (!enrichmentData.companyWebsite) {
          enrichmentData.companyWebsite = extractField(companyCleaned, "COMPANY_WEBSITE", companyLabels) || undefined;
        }
        if (!enrichmentData.companyLinkedin) {
          enrichmentData.companyLinkedin = extractField(companyCleaned, "COMPANY_LINKEDIN", companyLabels) || undefined;
        }

        const extractedName = extractField(companyCleaned, "COMPANY_NAME", companyLabels);
        if (extractedName && !resolvedCompanyName) {
          resolvedCompanyName = extractedName;
        }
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
