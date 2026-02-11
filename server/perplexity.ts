import { storage } from "./storage";
import type { SpeakerEnrichment } from "@shared/schema";
import { log } from "./index";

const PERPLEXITY_API_URL = "https://api.perplexity.ai/chat/completions";

export function isPerplexityConfigured(): boolean {
  return !!process.env.PERPLEXITY_API_KEY;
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
  const prompt = `Provide a brief professional summary about ${speakerName}${companyContext}. Include:
1. Their professional background and current role
2. Notable achievements or expertise areas
3. If they work at a company, briefly describe what the company does

Keep the response concise (3-5 sentences for the person, 2-3 sentences for the company). Format the response as:
PERSON: [summary about the person]
COMPANY: [summary about the company, or "N/A" if no company is known]`;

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

    let summary = content;
    let companySummary = "";

    const personMatch = content.match(/PERSON:\s*([\s\S]*?)(?=COMPANY:|$)/i);
    const companyMatch = content.match(/COMPANY:\s*([\s\S]*?)$/i);

    const cleanMarkdown = (text: string) =>
      text.replace(/\*\*/g, "").replace(/\[\d+\]/g, "").replace(/\n{3,}/g, "\n\n").trim();

    if (personMatch) {
      summary = cleanMarkdown(personMatch[1]);
    } else {
      summary = cleanMarkdown(summary);
    }
    if (companyMatch) {
      const cs = cleanMarkdown(companyMatch[1]);
      if (cs && cs.toLowerCase() !== "n/a") {
        companySummary = cs;
      }
    }

    const enrichment = await storage.saveSpeakerEnrichment({
      speakerName,
      speakerCompany: speakerCompany || null,
      entityId: entityId || null,
      summary,
      companySummary: companySummary || null,
      citations: citations.length > 0 ? citations : null,
    });

    log(`Enriched speaker: ${speakerName}`, "perplexity");
    return enrichment;
  } catch (err: any) {
    log(`Perplexity enrichment failed for ${speakerName}: ${err.message}`, "perplexity");
    throw err;
  }
}
