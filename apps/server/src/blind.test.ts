import { describe, expect, it, vi } from "vitest";
import { RECORD_JSON_SCHEMA, RECORD_MARK, RecordDraft, buildRequest, systemPrompt, weekPrompt } from "@cultivation/narrative";
import { periodKey } from "@cultivation/rules";
import { SCENARIOS } from "@cultivation/scenarios";
import { runBlind, type BlindInput } from "./blind.js";
import { APPROVED_FOR_REAL, FINALISTS, LlmError, UnconfiguredError, pickProvider, type LlmEnv } from "./llm.js";

const tz = -180;
const log = SCENARIOS.find((x) => x.id === "foundation-ready")!.build({ today: Date.UTC(2026, 11, 14, 3), tzOffsetMinutes: tz, userId: "u" });
const { request } = buildRequest({ events: log, week: periodKey("week", log.at(-1)!.at, tz), tone: "heroic", source: "test", sharing: { body: true, soul: true } });
const bible = { text: "the bible", hash: "h" };
const KEYS: LlmEnv = { ANTHROPIC_API_KEY: "key-a", XAI_API_KEY: "key-x", MOONSHOT_API_KEY: "key-m", GEMINI_PAID_API_KEY: "key-g", GEMINI_API_KEY: "key-free" };

const chapter = (model: string) =>
  `# By ${model}\n\n${"The rain fell on the quiet courtyard all night long. ".repeat(8).trim()}\n\n${RECORD_MARK}\n${JSON.stringify({ characters: [], facts: [], tells: [] })}`;

/** Grok answers in JSON, which the server turns back into the contract's format. */
const asJson = (t: string) => {
  const [text, record] = t.split(RECORD_MARK);
  return JSON.stringify({ chapter: text, record: record ? (JSON.parse(record) as object) : null });
};

/** Each provider's own answer format; `text` by model, or a Response to give instead. */
function upstream(text: (model: string) => string | Response = chapter) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const model = /models\/([^:]+):/.exec(u)?.[1] ?? (JSON.parse(init!.body as string) as { model: string }).model;
    const t = text(model);
    if (t instanceof Response) return t;
    const body = u.includes("anthropic")
      ? { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "hmm" }, { type: "text", text: t }], usage: { input_tokens: 10, cache_read_input_tokens: 4, output_tokens: 5 } }
      : u.includes("grok")
        ? { status: "completed", output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: asJson(t) }] }], usage: { input_tokens: 10, input_tokens_details: { cached_tokens: 4 }, output_tokens: 5 } }
        : u.includes("moonshot")
          ? { choices: [{ finish_reason: "stop", message: { reasoning_content: "hmm", content: t } }], usage: { prompt_tokens: 10, cached_tokens: 4, completion_tokens: 5 } }
          : { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "hmm", thought: true }, { text: t }] } }], usageMetadata: { promptTokenCount: 10, cachedContentTokenCount: 4, candidatesTokenCount: 3, thoughtsTokenCount: 2 } };
    return new Response(JSON.stringify(body));
  });
}
const run = (over: Partial<BlindInput> = {}) => runBlind({ request, terms: [], finalists: FINALISTS, keys: KEYS, bible, roll: () => 0, fetcher: upstream(), ...over });
const each = FINALISTS.map((f) => [f.name, f] as const);

describe("the paid providers (ruling 273)", () => {
  it.each(each)("%s gets the whole prompt, its key in a header only, and gives back the text without its thoughts", async (_, f) => {
    const fetcher = upstream();
    const p = pickProvider({ ...KEYS, LLM_PROVIDER: f.provider, LLM_MODEL: f.model }, fetcher);
    const prompt = { system: systemPrompt(bible.text), user: weekPrompt(request) };
    expect(await p.generate(prompt, AbortSignal.timeout(1000))).toEqual({ text: chapter(f.model), usage: { input: 10, cached: 4, output: 5 } });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0]!;
    const body = init!.body as string;
    expect(body).toContain(JSON.stringify(prompt.system));
    expect(body).toContain(JSON.stringify(prompt.user).slice(1, -1));
    expect(`${String(url)}${body}`).not.toContain(KEYS[f.key]);
    expect(JSON.stringify(init!.headers)).toContain(KEYS[f.key]);
    if (f.provider === "xai") expect(JSON.parse(body)).toMatchObject({ store: false, reasoning: { effort: "low" }, text: { format: { type: "json_schema" } } });
  });

  it.each(each)("%s: refusals, cut chapters and errors become reasons of our own", async (_, f) => {
    const why = async (body: object, status = 200) => {
      const p = pickProvider({ ...KEYS, LLM_PROVIDER: f.provider, LLM_MODEL: f.model }, async () => new Response(JSON.stringify(body), { status }));
      const e = await p.generate({ system: "s", user: "u" }, AbortSignal.timeout(1000)).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(LlmError);
      return (e as LlmError).reason;
    };
    const refusal = {
      anthropic: { stop_reason: "refusal" },
      xai: { status: "incomplete", incomplete_details: { reason: "content_filter" } },
      moonshot: { choices: [{ finish_reason: "content_filter" }] },
      "gemini-paid": { promptFeedback: { blockReason: "SAFETY" } },
    }[f.provider];
    const cut = {
      anthropic: { stop_reason: "max_tokens" },
      xai: { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } },
      moonshot: { choices: [{ finish_reason: "length" }] },
      "gemini-paid": { candidates: [{ finishReason: "MAX_TOKENS" }] },
    }[f.provider];
    const got = [await why(refusal), await why(cut), await why({}), await why({}, 429), await why({}, 529), await why({}, 404), await why({}, 401)];
    expect(got).toEqual(["safety_block", "other", "other", "quota", "upstream_busy", "bad_model", "other"]);
  });

  it("holds Grok to a schema that says what the phone's check accepts (ruling 300)", () => {
    const entry = { paths: ["main"], refs: ["f1"] };
    const full = {
      characters: [{ name: "Jian Mo", introduced: true, interaction: "x", ...entry }],
      facts: [{ text: "x", ...entry }],
      relationships: [{ character: "Jian Mo", text: "x", ...entry }],
      places: [{ name: "x", text: "x", ...entry }],
      recommendations: [{ by: null, text: "x", ...entry }],
      threads: [{ text: "x", ...entry }],
      resolved: ["x"],
      tells: ["f1"],
    };
    const parsed = RecordDraft.parse(full);
    const lists = RECORD_JSON_SCHEMA.properties as Record<string, { items: { properties?: object } }>;
    expect(Object.keys(lists)).toEqual(Object.keys(parsed));
    for (const [k, v] of Object.entries(full)) {
      const first: unknown = v[0];
      if (typeof first === "object") expect(Object.keys(lists[k]!.items.properties!).sort()).toEqual(Object.keys(first!).sort());
    }
  });

  it("answers only as a finalist with its key, and takes no real log before its policy is approved", () => {
    // The designer's list: a change here needs their approval of the policy (ruling 298).
    expect(APPROVED_FOR_REAL).toEqual(["grok-4.7"]);
    expect(() => pickProvider({ ...KEYS, LLM_PROVIDER: "anthropic", LLM_MODEL: "another" })).toThrow(UnconfiguredError);
    expect(() => pickProvider({ LLM_PROVIDER: "xai", LLM_MODEL: "grok-4.7" })).toThrow(UnconfiguredError);
    const testOnly = (provider: string, model: string, approved: string[]) => pickProvider({ ...KEYS, LLM_PROVIDER: provider, LLM_MODEL: model }, fetch, approved).testOnly;
    expect(testOnly("xai", "grok-4.7", [])).toBe(true);
    expect(testOnly("xai", "grok-4.7", ["grok-4.7"])).toBe(false);
    expect(testOnly("anthropic", "claude-fable-5-2", ["claude-opus-5-5"])).toBe(true);
    // The free tier never takes one, approved or not.
    expect(testOnly("gemini", "gemini-4-carbon", ["gemini-4-carbon"])).toBe(true);
  });
});

describe("the blind test (rulings 273, 289)", () => {
  it("has all five write the same week, under shuffled letters, with the key apart", async () => {
    const { chapters, key } = await run();
    expect(chapters.map((c) => c.label)).toEqual(["A", "B", "C", "D", "E"]);
    expect(key.map((k) => k.name)).toEqual(FINALISTS.map((f) => f.name));
    for (const k of key) expect(chapters.find((c) => c.label === k.label)!.text).toContain(`By ${k.model}`);
    expect(key.map((k) => k.label)).not.toEqual(["A", "B", "C", "D", "E"]);
    for (const c of chapters) expect(c.text).not.toContain(RECORD_MARK);
  });

  it("writes several samples with one finalist", async () => {
    const { chapters, key } = await run({ finalists: [FINALISTS[2], FINALISTS[2]] });
    expect(chapters.map((c) => c.label)).toEqual(["A", "B"]);
    expect(key.map((k) => [k.model, k.label]).sort()).toEqual([["grok-4.7", "A"], ["grok-4.7", "B"]]);
  });

  it("asks Grok at the effort named, low when none is", async () => {
    const fetcher = upstream();
    const grok = FINALISTS[2];
    const { key } = await run({ fetcher, finalists: [{ ...grok, effort: "medium" }, grok] });
    expect(fetcher.mock.calls.map(([, init]) => (JSON.parse(init!.body as string) as { reasoning: object }).reasoning)).toEqual([{ effort: "medium" }, { effort: "low" }]);
    expect(key.map((k) => k.effort)).toEqual(["medium", undefined]);
  });

  it("goes on without one that fails, and notes what the phone would refuse", async () => {
    const text = (m: string) => (m === "grok-4.7" ? new Response("", { status: 503 }) : m === "kimi-k3.1-pro" ? `# No record\n\n${"words ".repeat(60)}` : chapter(m));
    const { chapters, key } = await run({ fetcher: upstream(text) });
    expect(chapters).toHaveLength(4);
    expect(key.find((k) => k.model === "grok-4.7")).toMatchObject({ label: null, trouble: "no chapter: upstream_busy" });
    expect(key.find((k) => k.model === "kimi-k3.1-pro")).toMatchObject({ trouble: "refused by the phone: no_record" });
  });

  it("sends a real log to nobody while one finalist's policy isn't approved", async () => {
    const fetcher = upstream();
    const real = { ...request, source: "real" as const };
    await expect(run({ request: real, fetcher })).rejects.toThrow(/Nothing was sent.*Claude Opus 5\.5.*Gemini 4 Carbon/);
    await expect(run({ request: real, fetcher, approved: FINALISTS.slice(1).map((f) => f.model) })).rejects.toThrow(/yet: Claude Opus 5\.5\.$/);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await run({ request: real, fetcher, finalists: [FINALISTS[0]], approved: ["claude-opus-5-5"] })).chapters).toHaveLength(1);
  });
});
