/**
 * The LLM provider interface (ruling 273): picked by LLM_PROVIDER and
 * LLM_MODEL. A `testOnly` provider never receives a real log. The finalists
 * join with Roadmap 8's blind test, after their data policies are checked.
 */
import { RECORD_JSON_SCHEMA, RECORD_MARK, type FailureReason } from "@cultivation/narrative";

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

/** Why a generation failed, in words of our own: an upstream body could quote the prompt. `upstream` is a status or a short code, never text. */
export class LlmError extends Error {
  readonly upstream?: number | string;
  constructor(
    readonly reason: FailureReason,
    upstream?: number | string,
  ) {
    super(reason);
    if (typeof upstream === "number" || (upstream !== undefined && /^[A-Z_]{1,40}$/.test(upstream))) this.upstream = upstream;
  }
}

/** An upstream HTTP status as a reason (ruling 290). */
export function reasonOf(status: number): FailureReason {
  if (status === 429) return "quota";
  if (status === 408 || status === 504) return "timeout";
  if (status === 404) return "bad_model";
  return status >= 500 ? "upstream_busy" : "other";
}

const SAFETY = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "CONTENT_BLOCKED"]);
const stopped = (code: string | undefined) => new LlmError(code !== undefined && SAFETY.has(code) ? "safety_block" : "other", code);

/** A server without a usable provider: its setup, not the LLM. */
export class UnconfiguredError extends Error {}

export interface LlmEnv {
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  /** Grok's reasoning effort. */
  LLM_EFFORT?: string;
  /** The fake provider's thinking time, for measuring waits. */
  FAKE_SECONDS?: string;
  /** The free tier's key: test data only, for good. */
  GEMINI_API_KEY?: string;
  /** A key of a project with billing on: Google's paid terms. */
  GEMINI_PAID_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  XAI_API_KEY?: string;
  MOONSHOT_API_KEY?: string;
}

/** Answers without calling anyone: local work, tests and CPU measurements (it encodes the prompt as a real call would). */
function fake(model: string, seconds: number): Provider {
  return {
    id: "fake",
    model,
    testOnly: true,
    async generate({ system, user }) {
      if (seconds > 0) await new Promise((done) => setTimeout(done, seconds * 1000));
      const bytes = new TextEncoder().encode(JSON.stringify({ system, user })).length;
      const prose = "The lamps of the courtyard were still burning when the cultivator set the brush down and listened to the rain. ".repeat(6);
      const record = { characters: [], facts: [{ text: "It rained on the courtyard.", paths: ["main"], refs: [] }], tells: [] };
      return { text: `# A Quiet Week\n\n${prose}\n\n${RECORD_MARK}\n${JSON.stringify(record)}`, usage: { input: Math.ceil(bytes / 4), cached: 0, output: 200 } };
    },
  };
}

/** Thoughts included where the provider counts them: far above any chapter, low enough to bound a runaway. */
const MAX_OUTPUT = 32_768;

export const EFFORTS = ["low", "medium", "high"] as const;
export type Effort = (typeof EFFORTS)[number];
const effortOf = (x: string | undefined): Effort => EFFORTS.find((e) => e === x) ?? "low";

interface Call {
  id: string;
  model: string;
  key: string;
  fetcher: typeof fetch;
  testOnly: boolean;
  effort: Effort;
}

/** Posts with the key in a header and reads the JSON; a failure keeps its status only. */
async function ask({ key, fetcher }: Call, url: string, headers: Record<string, string>, body: object, signal: AbortSignal): Promise<unknown> {
  const res = await fetcher(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}`, ...headers }, body: JSON.stringify(body), signal });
  if (!res.ok) {
    await res.body?.cancel();
    throw new LlmError(reasonOf(res.status), res.status);
  }
  return res.json();
}

/** A stop word of theirs as an error: never their text. */
const cutShort = (why: string | null | undefined, refused: boolean) => new LlmError(refused ? "safety_block" : "other", why?.toUpperCase());

/** Claude's Messages API. */
function anthropic(call: Call): Provider {
  return {
    id: call.id,
    model: call.model,
    testOnly: call.testOnly,
    async generate({ system, user }, signal) {
      const body = { model: call.model, max_tokens: MAX_OUTPUT, system, messages: [{ role: "user", content: user }] };
      const out = (await ask(call, "https://api.anthropic.com/v1/messages", { "anthropic-version": "2026-10-21" }, body, signal)) as {
        content?: { type: string; text?: string }[];
        stop_reason?: string;
        usage?: { input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number };
      };
      if (out.stop_reason !== "end_turn") throw cutShort(out.stop_reason, out.stop_reason === "refusal");
      const text = (out.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      return { text, usage: { input: out.usage?.input_tokens ?? 0, cached: out.usage?.cache_read_input_tokens ?? 0, output: out.usage?.output_tokens ?? 0 } };
    },
  };
}

/**
 * Left to free text, Grok at low effort forgot the continuity record half the
 * time (ruling 300). Held to a schema it can't, and the phone still gets the
 * format the contract describes.
 */
const AS_JSON = `Here the answer is one JSON object instead of two parts with a line between: "chapter" holds the whole chapter in Markdown, its "# " title included, and "record" the continuity record.`;
const ANSWER_SCHEMA = { type: "object", properties: { chapter: { type: "string", minLength: 1000 }, record: RECORD_JSON_SCHEMA }, required: ["chapter", "record"], additionalProperties: false };

function inOurFormat(json: string): string {
  let out: { chapter?: unknown; record?: unknown };
  try {
    out = JSON.parse(json) as typeof out;
  } catch {
    throw new LlmError("other", "BAD_JSON");
  }
  if (typeof out?.chapter !== "string") throw new LlmError("other", "BAD_JSON");
  return `${out.chapter.trim()}\n\n${RECORD_MARK}\n${JSON.stringify(out.record)}`;
}

/** Grok's Responses API. `store: false`: the answer isn't kept for later turns; the 30-day audit copy is the account's setting. Low
 * effort unless LLM_EFFORT says otherwise: about a minute, where medium and high (its own default) take three or more (ruling 298). */
function xai(call: Call): Provider {
  return {
    id: call.id,
    model: call.model,
    testOnly: call.testOnly,
    async generate({ system, user }, signal) {
      const body = {
        model: call.model,
        store: false,
        reasoning: { effort: call.effort },
        max_output_tokens: MAX_OUTPUT,
        input: [{ role: "system", content: system }, { role: "user", content: `${user}\n\n${AS_JSON}` }],
        text: { format: { type: "json_schema", name: "chapter", strict: true, schema: ANSWER_SCHEMA } },
      };
      const out = (await ask(call, "https://api.grok.com/v1/responses", {}, body, signal)) as {
        status?: string;
        incomplete_details?: { reason?: string } | null;
        output?: { type: string; content?: { type: string; text?: string }[] }[];
        usage?: { input_tokens?: number; input_tokens_details?: { cached_tokens?: number }; output_tokens?: number };
      };
      const parts = (out.output ?? []).filter((x) => x.type === "message").flatMap((x) => x.content ?? []);
      const refused = parts.some((x) => x.type === "refusal") || out.incomplete_details?.reason === "content_filter";
      if (out.status !== "completed" || refused) throw cutShort(out.incomplete_details?.reason ?? out.status, refused);
      const text = inOurFormat(parts.filter((x) => x.type === "output_text").map((x) => x.text ?? "").join(""));
      return { text, usage: { input: out.usage?.input_tokens ?? 0, cached: out.usage?.input_tokens_details?.cached_tokens ?? 0, output: out.usage?.output_tokens ?? 0 } };
    },
  };
}

/** Kimi's chat completions. Its default effort is "max", which can outlast the phone's wait. */
function moonshot(call: Call): Provider {
  return {
    id: call.id,
    model: call.model,
    testOnly: call.testOnly,
    async generate({ system, user }, signal) {
      const body = { model: call.model, reasoning_effort: "high", max_completion_tokens: MAX_OUTPUT, messages: [{ role: "system", content: system }, { role: "user", content: user }] };
      const out = (await ask(call, "https://api.moonshot.ai/v1/chat/completions", {}, body, signal)) as {
        choices?: { message?: { content?: string | null }; finish_reason?: string }[];
        usage?: { prompt_tokens?: number; cached_tokens?: number; completion_tokens?: number };
      };
      const c = out.choices?.[0];
      if (c?.finish_reason !== "stop") throw cutShort(c?.finish_reason, c?.finish_reason === "content_filter");
      return { text: c.message?.content ?? "", usage: { input: out.usage?.prompt_tokens ?? 0, cached: out.usage?.cached_tokens ?? 0, output: out.usage?.completion_tokens ?? 0 } };
    },
  };
}

/** The blind test's five (ruling 273). Gemini 4 Argon was retired on Dec 15, 2026, in favor of Gemini 4 Carbon. */
export const FINALISTS = [
  { provider: "anthropic", model: "claude-opus-5-5", name: "Claude Opus 5.5", key: "ANTHROPIC_API_KEY" },
  { provider: "anthropic", model: "claude-fable-5-2", name: "Claude Fable 5.2", key: "ANTHROPIC_API_KEY" },
  { provider: "xai", model: "grok-4.7", name: "Grok 4.7", key: "XAI_API_KEY" },
  { provider: "moonshot", model: "kimi-k3.1-pro", name: "Kimi K3.1 Pro", key: "MOONSHOT_API_KEY" },
  { provider: "gemini-paid", model: "gemini-4-carbon", name: "Gemini 4 Carbon", key: "GEMINI_PAID_API_KEY" },
] as const satisfies readonly { provider: string; model: string; name: string; key: keyof LlmEnv }[];

/**
 * The models whose data policy the designer has approved for real logs
 * (rulings 273, 289; the policies: docs/llm-policies.md). In code on purpose:
 * no server setting can let a real log out. Grok alone, since Dec 18, 2026 (ruling 298).
 */
export const APPROVED_FOR_REAL: readonly string[] = ["grok-4.7"];

interface GeminiAnswer {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

/** Gemini, on the free tier (what is sent may be used by Google, so test data only) or the paid one. */
function gemini({ id, model, key, fetcher, testOnly }: Call): Provider {
  return {
    id,
    model,
    testOnly,
    async generate({ system, user }, signal) {
      const res = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: MAX_OUTPUT, ...(id === "gemini" ? { thinkingConfig: { thinkingLevel: "low" } } : {}) },
        }),
        signal,
      });
      if (!res.ok) {
        await res.body?.cancel();
        throw new LlmError(reasonOf(res.status), res.status);
      }
      const out = (await res.json()) as GeminiAnswer;
      const c = out.candidates?.[0];
      if (out.promptFeedback?.blockReason || !c) throw stopped(out.promptFeedback?.blockReason);
      // MAX_TOKENS too: a chapter cut short is no chapter.
      if (c.finishReason !== "STOP") throw stopped(c.finishReason);
      const text = (c.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
      const u = out.usageMetadata ?? {};
      return { text, usage: { input: u.promptTokenCount ?? 0, cached: u.cachedContentTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) } };
    },
  };
}

const PAID = { anthropic, xai, moonshot, "gemini-paid": gemini } as const;

export function pickProvider(env: LlmEnv, fetcher: typeof fetch = fetch, approved: readonly string[] = APPROVED_FOR_REAL): Provider {
  const go: typeof fetch = (...a) => fetcher(...a);
  if (env.LLM_PROVIDER === "fake") return fake(env.LLM_MODEL ?? "fake", Number(env.FAKE_SECONDS) || 0);
  if (env.LLM_PROVIDER === "gemini" && env.GEMINI_API_KEY) return gemini({ id: "gemini", model: env.LLM_MODEL ?? "gemini-3.8-flash", key: env.GEMINI_API_KEY, fetcher: go, testOnly: true, effort: "low" });
  // A paid provider answers only as one of the finalists, so the model approved is the model asked.
  const f = FINALISTS.find((x) => x.provider === env.LLM_PROVIDER && x.model === env.LLM_MODEL);
  const key = f && env[f.key];
  if (!f || !key) throw new UnconfiguredError();
  return PAID[f.provider]({ id: f.provider, model: f.model, key, fetcher: go, testOnly: !approved.includes(f.model), effort: effortOf(env.LLM_EFFORT) });
}
