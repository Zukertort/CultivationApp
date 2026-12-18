/**
 * The LLM provider interface (ruling 273): picked by LLM_PROVIDER and
 * LLM_MODEL. A `testOnly` provider never receives a real log. The finalists
 * join with Roadmap 8's blind test, after their data policies are checked.
 */
import { RECORD_MARK } from "@cultivation/narrative";

export interface Prompt {
  /** The contract and the bible: the same for every chapter, so providers can cache it. */
  system: string;
  user: string;
}

export interface Usage {
  input: number;
  cached: number;
  output: number;
}

export interface Generation {
  text: string;
  usage: Usage;
}

export interface Provider {
  id: string;
  model: string;
  testOnly: boolean;
  generate(prompt: Prompt, signal: AbortSignal): Promise<Generation>;
}

/** Why a generation failed, in words of our own: an upstream body could quote the prompt. */
export class LlmError extends Error {
  constructor(
    readonly code: "llm_unconfigured" | "llm_rate_limited" | "llm_busy" | "llm_refused" | "llm_cut_short" | "llm_failed",
    readonly upstream?: number | string,
  ) {
    super(code);
  }
}

export interface LlmEnv {
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  GEMINI_API_KEY?: string;
}

/** Answers without calling anyone: local work, tests and CPU measurements (it encodes the prompt as a real call would). */
function fake(model: string): Provider {
  return {
    id: "fake",
    model,
    testOnly: true,
    async generate({ system, user }) {
      const bytes = new TextEncoder().encode(JSON.stringify({ system, user })).length;
      const prose = "The lamps of the courtyard were still burning when the cultivator set the brush down and listened to the rain. ".repeat(6);
      const record = { characters: [], facts: [{ text: "It rained on the courtyard.", paths: ["main"], refs: [] }], tells: [] };
      return { text: `# A Quiet Week\n\n${prose}\n\n${RECORD_MARK}\n${JSON.stringify(record)}`, usage: { input: Math.ceil(bytes / 4), cached: 0, output: 200 } };
    },
  };
}

interface GeminiAnswer {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

/** Gemini's free tier: what is sent may be used by Google, so test data only. */
function gemini(model: string, key: string, fetcher: typeof fetch): Provider {
  return {
    id: "gemini",
    model,
    testOnly: true,
    async generate({ system, user }, signal) {
      const res = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: 32_768, thinkingConfig: { thinkingLevel: "low" } },
        }),
        signal,
      });
      if (!res.ok) {
        await res.body?.cancel();
        throw new LlmError(res.status === 429 ? "llm_rate_limited" : res.status === 503 ? "llm_busy" : "llm_failed", res.status);
      }
      const out = (await res.json()) as GeminiAnswer;
      const c = out.candidates?.[0];
      if (out.promptFeedback?.blockReason || !c) throw new LlmError("llm_refused", out.promptFeedback?.blockReason);
      if (c.finishReason === "MAX_TOKENS") throw new LlmError("llm_cut_short");
      if (c.finishReason !== "STOP") throw new LlmError("llm_refused", c.finishReason);
      const text = (c.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
      const u = out.usageMetadata ?? {};
      return { text, usage: { input: u.promptTokenCount ?? 0, cached: u.cachedContentTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) } };
    },
  };
}

export function pickProvider(env: LlmEnv, fetcher: typeof fetch = fetch): Provider {
  if (env.LLM_PROVIDER === "fake") return fake(env.LLM_MODEL ?? "fake");
  if (env.LLM_PROVIDER === "gemini" && env.GEMINI_API_KEY) return gemini(env.LLM_MODEL ?? "gemini-3.8-flash", env.GEMINI_API_KEY, (...a) => fetcher(...a));
  throw new LlmError("llm_unconfigured");
}
