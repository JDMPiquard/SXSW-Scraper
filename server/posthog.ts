import { PostHog } from "posthog-node";

const posthogKey = process.env.POSTHOG_API_KEY || process.env.VITE_POSTHOG_KEY;
const posthogHost = process.env.POSTHOG_HOST || process.env.VITE_POSTHOG_HOST || "https://us.i.posthog.com";

let phClient: PostHog | null = null;

if (posthogKey) {
  phClient = new PostHog(posthogKey, {
    host: posthogHost,
  });
  console.log("[PostHog] Server-side LLM analytics initialized");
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
  if (!phClient) return;

  const input = promptMessages.map((m) => `${m.role}: ${m.content}`).join("\n");
  const properties: Record<string, any> = {
    $ai_provider: "perplexity",
    $ai_model: model,
    $ai_input: input,
    $ai_output: responseContent || "",
    $ai_latency: latencyMs / 1000,
    $ai_is_error: !success,
    ...(inputTokens !== undefined && { $ai_input_tokens: inputTokens }),
    ...(outputTokens !== undefined && { $ai_output_tokens: outputTokens }),
    ...(error && { $ai_error: error }),
    ...metadata,
  };

  phClient.capture({
    distinctId: "server",
    event: "$ai_generation",
    properties,
  });
}
