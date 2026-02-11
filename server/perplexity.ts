import { storage } from "./storage";
import type { SpeakerEnrichment } from "@shared/schema";
import { log } from "./index";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PERPLEXITY_API_URL = "https://api.perplexity.ai/chat/completions";

const SPEAKER_ENRICHMENT_PROMPT = fs.readFileSync(
  path.join(__dirname, "prompts", "perplexity-speaker-enrichment.txt"),
  "utf-8",
);

const COMPANY_ENRICHMENT_PROMPT = fs.readFileSync(
  path.join(__dirname, "prompts", "perplexity-company-enrichment.txt"),
  "utf-8",
);

export function isPerplexityConfigured(): boolean {
  return !!process.env.PERPLEXITY_API_KEY;
}

export async function enrichCompany(
  companyName: string,
  speakerName?: string,
): Promise<SpeakerEnrichment> {
  const existing = await storage.getSpeakerEnrichment(speakerName || companyName, companyName);
  if (existing && existing.companySummary) {
    return existing;
  }

  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) {
    throw new Error("PERPLEXITY_API_KEY is not configured");
  }

  const prompt = COMPANY_ENRICHMENT_PROMPT.replace("{{COMPANY_NAME}}", companyName);

  try {
    const response = await fetch(PERPLEXITY_API_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "sonar",
        messages: [
          {
            role: "system",
            content: "Be precise and concise. Provide factual information about companies.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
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
      throw new Error(`Perplexity API error ${response.status}: ${errText}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";
    const citations = data.citations || [];

    const cleanMarkdown = (text: string) =>
      text.replace(/\*\*/g, "").replace(/\[\d+\]/g, "").replace(/#{1,4}\s*/g, "").replace(/\n{3,}/g, "\n\n").trim();

    const cleaned = cleanMarkdown(content);

    const extractField = (label: string, nextLabels: string[]): string => {
      const nextPattern = nextLabels.map(l => l + ":?").join("|");
      const regex = new RegExp(`${label}:?\\s*([\\s\\S]*?)(?=${nextPattern}|$)`, "i");
      const match = cleaned.match(regex);
      if (!match) return "";
      const val = match[1].replace(/\n{3,}/g, "\n\n").trim();
      return (val.toLowerCase() === "n/a" || val.toLowerCase() === "unknown") ? "" : val;
    };

    const allLabels = ["COMPANY_SUMMARY", "COMPANY_LOCATION", "COMPANY_WEBSITE", "COMPANY_INDUSTRY", "COMPANY_SIZE", "KEY_PRODUCTS"];
    const companySummary = extractField("COMPANY_SUMMARY", allLabels) || cleanMarkdown(content);
    const companyLocation = extractField("COMPANY_LOCATION", allLabels);
    const companyWebsite = extractField("COMPANY_WEBSITE", allLabels);
    const companyIndustry = extractField("COMPANY_INDUSTRY", allLabels);
    const companySize = extractField("COMPANY_SIZE", allLabels);
    const keyProducts = extractField("KEY_PRODUCTS", allLabels);

    const enrichment = await storage.saveSpeakerEnrichment({
      speakerName: speakerName || companyName,
      speakerCompany: companyName,
      entityId: null,
      summary: companyIndustry ? `Industry: ${companyIndustry}${companySize ? ` | Size: ${companySize}` : ""}` : null,
      companySummary,
      personLocation: null,
      companyLocation: companyLocation || null,
      keyInterests: keyProducts || null,
      linkedinUrl: null,
      companyWebsite: companyWebsite || null,
      citations: citations.length > 0 ? citations : null,
    });

    log(`Enriched company: ${companyName}`, "perplexity");
    return enrichment;
  } catch (err: any) {
    log(`Perplexity company enrichment failed for ${companyName}: ${err.message}`, "perplexity");
    throw err;
  }
}

export async function enrichSpeaker(
  speakerName: string,
  speakerCompany?: string,
  entityId?: number,
): Promise<SpeakerEnrichment> {
  const existing = await storage.getSpeakerEnrichment(speakerName, speakerCompany || undefined);
  if (existing) {
    return existing;
  }

  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) {
    throw new Error("PERPLEXITY_API_KEY is not configured");
  }

  const companyContext = speakerCompany ? ` who works at ${speakerCompany}` : "";
  const prompt = SPEAKER_ENRICHMENT_PROMPT
    .replace("{{SPEAKER_NAME}}", speakerName)
    .replace("{{COMPANY_CONTEXT}}", companyContext);

  try {
    const response = await fetch(PERPLEXITY_API_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "sonar",
        messages: [
          {
            role: "system",
            content: "Be precise and concise. Provide factual information about people and companies.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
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
      throw new Error(`Perplexity API error ${response.status}: ${errText}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";
    const citations = data.citations || [];

    const cleanMarkdown = (text: string) =>
      text.replace(/\*\*/g, "").replace(/\[\d+\]/g, "").replace(/#{1,4}\s*/g, "").replace(/\n{3,}/g, "\n\n").trim();

    const cleaned = cleanMarkdown(content);

    const extractField = (label: string, nextLabels: string[]): string => {
      const nextPattern = nextLabels.map(l => l + ":?").join("|");
      const regex = new RegExp(`${label}:?\\s*([\\s\\S]*?)(?=${nextPattern}|$)`, "i");
      const match = cleaned.match(regex);
      if (!match) return "";
      const val = match[1].replace(/\n{3,}/g, "\n\n").trim();
      return (val.toLowerCase() === "n/a" || val.toLowerCase() === "unknown") ? "" : val;
    };

    const allLabels = ["PERSON_SUMMARY", "PERSON_LOCATION", "KEY_INTERESTS", "LINKEDIN", "COMPANY_SUMMARY", "COMPANY_LOCATION", "COMPANY_WEBSITE"];
    const summary = extractField("PERSON_SUMMARY", allLabels) || cleanMarkdown(content);
    const personLocation = extractField("PERSON_LOCATION", allLabels);
    const keyInterests = extractField("KEY_INTERESTS", allLabels);
    const linkedinUrl = extractField("LINKEDIN", allLabels);
    const companySummary = extractField("COMPANY_SUMMARY", allLabels);
    const companyLocation = extractField("COMPANY_LOCATION", allLabels);
    const companyWebsite = extractField("COMPANY_WEBSITE", allLabels);

    const enrichment = await storage.saveSpeakerEnrichment({
      speakerName,
      speakerCompany: speakerCompany || null,
      entityId: entityId || null,
      summary,
      companySummary: companySummary || null,
      personLocation: personLocation || null,
      companyLocation: companyLocation || null,
      keyInterests: keyInterests || null,
      linkedinUrl: linkedinUrl || null,
      companyWebsite: companyWebsite || null,
      citations: citations.length > 0 ? citations : null,
    });

    log(`Enriched speaker: ${speakerName}`, "perplexity");
    return enrichment;
  } catch (err: any) {
    log(`Perplexity enrichment failed for ${speakerName}: ${err.message}`, "perplexity");
    throw err;
  }
}
