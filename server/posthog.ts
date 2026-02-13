import { PostHog } from "posthog-node";
import { v4 as uuidv4 } from "uuid";

const posthogKey = process.env.POSTHOG_API_KEY || process.env.VITE_POSTHOG_KEY;
const posthogHost = process.env.POSTHOG_HOST || process.env.VITE_POSTHOG_HOST || "https://eu.i.posthog.com";

let phClient: PostHog | null = null;

if (posthogKey) {
  phClient = new PostHog(posthogKey, {
    host: posthogHost,
    flushAt: 1,
    flushInterval: 0,
  });
  console.log(`[PostHog] Server-side LLM analytics initialized (host: ${posthogHost})`);
} else {
  console.warn("[PostHog] No API key found — server-side LLM analytics disabled");
}

export function getPostHogClient(): PostHog | null {
  return phClient;
}

export async function shutdownPostHog(): Promise<void> {
  if (phClient) {
    await phClient.shutdown();
  }
}

export function capturePerplexityLLMEvent({
  model,
  promptMessages,
  responseContent,
  inputTokens,
  outputTokens,
  latencyMs,
  success,
  error,
  metadata,
}: {
  model: string;
  promptMessages: Array<{ role: string; content: string }>;
  responseContent?: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
  success: boolean;
  error?: string;
  metadata?: Record<string, any>;
}): void {
  if (!phClient) {
    console.warn("[PostHog] Client not initialized, skipping Perplexity LLM event capture");
    return;
  }

  const traceId = uuidv4();
  const input = promptMessages.map((m) => `${m.role}: ${m.content}`).join("\n");
  const properties: Record<string, any> = {
    $ai_provider: "perplexity",
    $ai_model: model,
    $ai_input: input,
    $ai_output_choices: responseContent ? [{ role: "assistant", content: responseContent }] : [],
    $ai_latency: latencyMs / 1000,
    $ai_is_error: !success,
    $ai_trace_id: traceId,
    ...(inputTokens !== undefined && { $ai_input_tokens: inputTokens }),
    ...(outputTokens !== undefined && { $ai_output_tokens: outputTokens }),
    ...(error && { $ai_error: error }),
    ...metadata,
  };

  phClient.capture({
    distinctId: "sxsw-server",
    event: "$ai_generation",
    properties,
  });

  phClient.flush().catch((err) => {
    console.error("[PostHog] Failed to flush Perplexity event:", err.message);
  });

  console.log(`[PostHog] Captured Perplexity LLM event (model: ${model}, trace: ${traceId}, success: ${success})`);
}
