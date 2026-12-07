// One function: send the conversation to OpenRouter, get the model's next message back.
// Plain fetch, no SDK, so you can see exactly what goes over the wire.
// Format: OpenAI-style /chat/completions (OpenRouter translates it for Claude).
import { env } from "./env.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// ---- Message shapes (OpenAI chat format) ----------------------------------

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string }; // arguments is a JSON *string*
};

export type AssistantMessage = {
  role: "assistant";
  content: string | null;
  tool_calls?: ToolCall[];
  // OpenRouter may add extra fields (e.g. reasoning details). We keep the message
  // exactly as received and send it back unchanged on the next call.
  [extra: string]: unknown;
};

export type Message =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | AssistantMessage
  | { role: "tool"; tool_call_id: string; content: string };

export type ToolDefinition = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type LlmResult = {
  message: AssistantMessage;
  /** "tool_calls" = wants tools run, "stop" = finished, "length" = hit max_tokens */
  finishReason: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    prompt_tokens_details?: { cached_tokens?: number };
    cost?: number;
  };
};

// ---- The call --------------------------------------------------------------

export async function callLlm(messages: Message[], tools: ToolDefinition[], signal?: AbortSignal): Promise<LlmResult> {
  const body = {
    model: env.OPENROUTER_MODEL,
    messages,
    tools,
    max_tokens: 16_000, // room for writing whole files in one tool call
    // Prompt caching: every step re-sends the whole conversation. With this,
    // the part that was already sent last time is billed at ~10% of the price.
    cache_control: { type: "ephemeral" },
  };

  // Retry a few times on rate limits / server hiccups, waiting longer each time.
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "X-Title": "Lovable Clone (learning project)", // shows up in your OpenRouter dashboard
        },
        body: JSON.stringify(body),
        // Give up after 5 min, or right away when the user presses Stop.
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5 * 60_000)]) : AbortSignal.timeout(5 * 60_000),
      });
    } catch (err) {
      if (signal?.aborted) throw err; // stopped by the user: don't retry
      if (attempt < 3) {
        await sleep(attempt * 2_000);
        continue;
      }
      throw new Error(`Could not reach OpenRouter: ${(err as Error).message}`);
    }

    const json = (await res.json().catch(() => null)) as {
      choices?: { message: AssistantMessage; finish_reason: string }[];
      usage?: LlmResult["usage"];
      error?: { message: string };
    } | null;

    const retryable = res.status === 429 || res.status >= 500;
    if (!res.ok || !json?.choices?.[0]) {
      if (retryable && attempt < 3 && !signal?.aborted) {
        await sleep(attempt * 2_000);
        continue;
      }
      throw new Error(`OpenRouter error ${res.status}: ${json?.error?.message ?? "no response"}`);
    }

    const choice = json.choices[0];
    return { message: choice.message, finishReason: choice.finish_reason, usage: json.usage };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
