import OriginalAnthropic from "@anthropic-ai/sdk";
import { Anthropic as PostHogAnthropic } from "@posthog/ai";
import * as fs from "fs";
import * as path from "path";
import { log } from "./index";
import { getPostHogClient } from "./posthog";

let _anthropic: OriginalAnthropic | InstanceType<typeof PostHogAnthropic> | null = null;

function getAnthropicClient() {
  if (_anthropic) return _anthropic;
  const phClient = getPostHogClient();
  if (phClient) {
    _anthropic = new PostHogAnthropic({
      apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY!,
      baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
      posthog: phClient,
    });
    log("Using PostHog-wrapped Anthropic client for LLM event analysis", "unofficial");
  } else {
    _anthropic = new OriginalAnthropic({
      apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
      baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
    });
    log("Using standard Anthropic client (PostHog not available)", "unofficial");
  }
  return _anthropic;
}

const EXTRACTION_PROMPT = fs.readFileSync(
  path.join(process.cwd(), "server", "prompts", "unofficial-event-extraction.txt"),
  "utf-8",
);

const TAGGING_PROMPT = fs.readFileSync(
  path.join(process.cwd(), "server", "prompts", "unofficial-event-tagging.txt"),
  "utf-8",
);

const LISTING_FILTER_PROMPT = fs.readFileSync(
  path.join(process.cwd(), "server", "prompts", "unofficial-listing-filter.txt"),
  "utf-8",
);

export interface LLMExtractedEvent {
  title: string | null;
  description: string | null;
  date: string | null;
  dates: string[] | null;
  startTime: string | null;
  endTime: string | null;
  venue: string | null;
  venueAddress: string | null;
  organizer: string | null;
  eventType: string | null;
  tags: string[] | null;
  speakers: { name: string; title?: string; company?: string }[] | null;
  price: string | null;
  imageUrl: string | null;
}

function extractVisibleText(html: string): string {
  let text = html;
  text = text.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "");
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
  text = text.replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, "");
  text = text.replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, "");
  text = text.replace(/<header[^>]*>[\s\S]*?<\/header>/gi, " ");

  text = text.replace(/<(h[1-6]|p|div|li|br|tr|td|th)[^>]*>/gi, "\n");
  text = text.replace(/<[^>]+>/g, " ");

  text = text.replace(/&nbsp;/g, " ");
  text = text.replace(/&amp;/g, "&");
  text = text.replace(/&lt;/g, "<");
  text = text.replace(/&gt;/g, ">");
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#39;/g, "'");
  text = text.replace(/&[a-z]+;/gi, " ");

  text = text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");

  text = text.replace(/\n{3,}/g, "\n\n");

  return text.trim();
}

function extractJsonLdBlocks(html: string): string {
  const blocks: string[] = [];
  const regex = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      blocks.push(JSON.stringify(parsed, null, 2));
    } catch {
    }
  }
  return blocks.join("\n\n");
}

function extractMetaInfo(html: string): string {
  const metas: string[] = [];
  const metaRegex = /<meta\s+[^>]*(?:property|name)\s*=\s*["']([^"']+)["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*/gi;
  const metaRegex2 = /<meta\s+[^>]*content\s*=\s*["']([^"']+)["'][^>]*(?:property|name)\s*=\s*["']([^"']+)["'][^>]*/gi;
  let match;

  while ((match = metaRegex.exec(html)) !== null) {
    const prop = match[1];
    if (prop.startsWith("og:") || prop.startsWith("twitter:") || prop === "description") {
      metas.push(`${prop}: ${match[2]}`);
    }
  }
  while ((match = metaRegex2.exec(html)) !== null) {
    const prop = match[2];
    if (prop.startsWith("og:") || prop.startsWith("twitter:") || prop === "description") {
      metas.push(`${prop}: ${match[1]}`);
    }
  }
  return metas.join("\n");
}

export function preparePageContent(html: string, listingTitle: string, listingDate?: string): string {
  const jsonLd = extractJsonLdBlocks(html);
  const metaInfo = extractMetaInfo(html);
  const visibleText = extractVisibleText(html);

  const truncatedText = visibleText.slice(0, 12000);

  let content = `LISTING TITLE FROM RSVP PAGE: ${listingTitle}\n`;
  if (listingDate) {
    content += `LISTING DATE CONTEXT: ${listingDate}\n`;
  }
  content += "\n";

  if (metaInfo) {
    content += `=== META TAGS ===\n${metaInfo}\n\n`;
  }
  if (jsonLd) {
    content += `=== STRUCTURED DATA (JSON-LD) ===\n${jsonLd.slice(0, 4000)}\n\n`;
  }
  content += `=== PAGE TEXT CONTENT ===\n${truncatedText}\n`;

  return content;
}

export async function analyzeEventPage(
  pageContent: string,
): Promise<LLMExtractedEvent | null> {
  try {
    const client = getAnthropicClient();
    const message = await client.messages.create({
      model: "claude-sonnet-4-5",
      max_tokens: 2048,
      messages: [
        {
          role: "user",
          content: `${EXTRACTION_PROMPT}\n\n--- PAGE CONTENT ---\n${pageContent}`,
        },
      ],
      posthogDistinctId: "sxsw-server",
      posthogProperties: { task: "unofficial_event_extraction" },
    } as any);

    const textBlock = message.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") return null;

    let jsonText = textBlock.text.trim();
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }

    const parsed = JSON.parse(jsonText) as LLMExtractedEvent;
    return parsed;
  } catch (err: any) {
    log(`LLM extraction failed: ${err.message}`, "unofficial");
    return null;
  }
}

export async function generateEventTags(
  title: string,
  description?: string,
  organizer?: string,
  platform?: string,
): Promise<string[]> {
  try {
    const input = [
      `Title: ${title}`,
      description ? `Description: ${description.slice(0, 1000)}` : "",
      organizer ? `Organizer: ${organizer}` : "",
      platform ? `Platform: ${platform}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const client = getAnthropicClient();
    const message = await client.messages.create({
      model: "claude-sonnet-4-5",
      max_tokens: 512,
      messages: [
        {
          role: "user",
          content: `${TAGGING_PROMPT}\n\n--- EVENT INFO ---\n${input}`,
        },
      ],
      posthogDistinctId: "sxsw-server",
      posthogProperties: { task: "unofficial_event_tagging" },
    } as any);

    const textBlock = message.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") return ["Unofficial", "SXSW 2026"];

    let jsonText = textBlock.text.trim();
    const arrayMatch = jsonText.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
      jsonText = arrayMatch[0];
    }

    const tags = JSON.parse(jsonText) as string[];
    const cleaned = tags
      .filter((t) => t.length > 0);

    if (!cleaned.includes("Unofficial")) cleaned.unshift("Unofficial");
    if (!cleaned.includes("SXSW 2026")) cleaned.splice(1, 0, "SXSW 2026");

    return cleaned;
  } catch (err: any) {
    log(`LLM tagging failed: ${err.message}`, "unofficial");
    return ["Unofficial", "SXSW 2026"];
  }
}

export interface ListingForFilter {
  title: string;
  rsvpUrl: string;
  date?: string;
}

export async function filterListingsFor2026(
  listings: ListingForFilter[],
): Promise<number[]> {
  try {
    const client = getAnthropicClient();

    const batchSize = 100;
    const allIndices: number[] = [];

    for (let start = 0; start < listings.length; start += batchSize) {
      const batch = listings.slice(start, start + batchSize);

      const batchInput = batch.map((l, i) => ({
        index: i,
        title: l.title,
        date: l.date || "",
      }));

      const message = await client.messages.create({
        model: "claude-sonnet-4-5",
        max_tokens: 2048,
        messages: [
          {
            role: "user",
            content: `${LISTING_FILTER_PROMPT}\n\n--- EVENT LISTINGS ---\n${JSON.stringify(batchInput, null, 2)}`,
          },
        ],
        posthogDistinctId: "sxsw-server",
        posthogProperties: { task: "unofficial_listing_filter" },
      } as any);

      const textBlock = message.content.find((b) => b.type === "text");
      if (!textBlock || textBlock.type !== "text") continue;

      let jsonText = textBlock.text.trim();
      const arrayMatch = jsonText.match(/\[[\s\S]*\]/);
      if (arrayMatch) {
        jsonText = arrayMatch[0];
      }

      const batchLocalIndices = JSON.parse(jsonText) as number[];
      for (const idx of batchLocalIndices) {
        if (idx >= 0 && idx < batch.length) {
          allIndices.push(start + idx);
        }
      }
    }

    return allIndices;
  } catch (err: any) {
    log(`LLM listing filter failed: ${err.message}`, "unofficial");
    return [];
  }
}
