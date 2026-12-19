import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RECORD_MARK, buildRequest, checkAnswer, systemPrompt, weekPrompt, ChapterRequest as RequestSchema, type ChapterRequest } from "@cultivation/narrative";
import { periodKey } from "@cultivation/rules";
import { SCENARIOS } from "@cultivation/scenarios";
import { createApp, type Env } from "./app.js";
import { loadBible } from "./bible.js";
import { pickProvider } from "./llm.js";
import { SAMPLE, warmUp } from "./warm.js";

const raw = readFileSync(new URL("../../../assets/lore/lore-bible.md", import.meta.url), "utf8");
const bible = loadBible(raw);
const tz = -180;
const log = SCENARIOS.find((x) => x.id === "foundation-ready")!.build({ today: Date.UTC(2026, 11, 14, 3), tzOffsetMinutes: tz, userId: "u" });
const request: ChapterRequest = buildRequest({ events: log, week: periodKey("week", log.at(-1)!.at, tz), tone: "heroic", source: "test", sharing: { body: true, soul: true } }).request;

const TOKEN = "tokenmark-1234567890";
const KEY = "keymark-1234567890";
const env: Env = { SERVER_TOKEN: TOKEN, LLM_PROVIDER: "fake" };
const post = (app: ReturnType<typeof createApp>, body: unknown, e: Env = env, token = TOKEN) =>
  app.request("/v1/chapter", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }, e);

afterEach(() => vi.restoreAllMocks());

describe("POST /v1/chapter", () => {
  it("answers with a chapter the phone accepts, and the bible's version, provider and model", async () => {
    const res = await post(createApp({ bible: () => bible, log: () => {} }), request);
    expect(res.status).toBe(200);
    const out = (await res.json()) as { answer: string; bibleHash: string; provider: string; model: string };
    expect(out).toMatchObject({ provider: "fake", model: "fake", bibleHash: (await bible).hash });
    expect(out.bibleHash).toMatch(/^[0-9a-f]{64}$/);
    expect(checkAnswer({ answer: out.answer, request, terms: [] }).ok).toBe(true);
  });

  it("needs the token, and refuses everything when none is set", async () => {
    const app = createApp({ bible: () => bible, log: () => {} });
    expect((await post(app, request, env, "wrong")).status).toBe(401);
    expect((await app.request("/v1/chapter", { method: "POST" }, env)).status).toBe(401);
    expect((await post(app, request, { LLM_PROVIDER: "fake" })).status).toBe(401);
    expect((await app.request("/v1/provider", {}, env)).status).toBe(401);
    expect((await app.request("/health", {}, env)).status).toBe(200);
  });

  it("never sends a real log to a test-only provider", async () => {
    const fetcher = vi.fn();
    const app = createApp({ bible: () => bible, log: () => {}, provider: (e) => pickProvider(e, fetcher) });
    for (const e of [env, { SERVER_TOKEN: TOKEN, LLM_PROVIDER: "gemini", GEMINI_API_KEY: KEY }]) {
      const res = await post(app, { ...request, source: "real" }, e);
      expect(res.status).toBe(403);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps real and test logs on their own servers (ruling 289)", async () => {
    const paid = { id: "paid", model: "m", testOnly: false, generate: vi.fn(async () => ({ text: "x", usage: { input: 0, cached: 0, output: 0 } })) };
    const app = createApp({ bible: () => bible, log: () => {}, provider: () => paid });
    const real = { ...request, source: "real" };
    const on = async (e: Env) => [(await post(app, real, e)).status, (await post(app, request, e)).status, ((await (await app.request("/v1/provider", { headers: { authorization: `Bearer ${TOKEN}` } }, e)).json()) as { accepts: string }).accepts];
    expect(await on({ ...env, ACCEPTS: "real" })).toEqual([200, 403, "real"]);
    expect(await on(env)).toEqual([403, 200, "test"]);
    // A test-only provider stays one, even on the real server's setting.
    const test = createApp({ bible: () => bible, log: () => {} });
    expect((await post(test, real, { ...env, ACCEPTS: "real" })).status).toBe(403);
  });

  it("refuses unknown fields, private content without its toggle, broken JSON and oversized bodies", async () => {
    const app = createApp({ bible: () => bible, log: () => {} });
    expect((await post(app, { ...request, userId: "u" })).status).toBe(400);
    expect((await post(app, { ...request, shared: { body: false, soul: false } })).status).toBe(400);
    expect((await post(app, "{")).status).toBe(400);
    expect((await post(app, "x".repeat(2_000_001))).status).toBe(413);
  });
});

describe("Gemini", () => {
  const e: Env = { SERVER_TOKEN: TOKEN, LLM_PROVIDER: "gemini", LLM_MODEL: "gemini-3.8-flash", GEMINI_API_KEY: KEY };
  const answering = (status: number, body: unknown) => vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
  const appWith = (f: ReturnType<typeof answering>) => createApp({ bible: () => bible, log: () => {}, provider: (x) => pickProvider(x, f as unknown as typeof fetch) });

  it("sends the contract and bible as the system part, the key in a header, and drops the thoughts", async () => {
    const f = answering(200, { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "hmm", thought: true }, { text: "# A" }, { text: " chapter" }] } }], usageMetadata: { promptTokenCount: 10, cachedContentTokenCount: 4, candidatesTokenCount: 5, thoughtsTokenCount: 2 } });
    const out = (await (await post(appWith(f), request, e)).json()) as { answer: string; usage: object };
    expect(out).toMatchObject({ answer: "# A chapter", usage: { input: 10, cached: 4, output: 7 } });
    const [url, init] = f.mock.calls[0]!;
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    const sent = JSON.parse(init.body as string) as { systemInstruction: { parts: { text: string }[] } };
    expect(sent.systemInstruction.parts[0]!.text).toBe(systemPrompt((await bible).text));
    expect(sent.systemInstruction.parts[0]!.text).toContain(RECORD_MARK);
  });

  it("turns upstream trouble into reasons of its own (ruling 290)", async () => {
    const why = async (f: ReturnType<typeof answering>) => {
      const res = await post(appWith(f), request, e);
      return [res.status, await res.json()];
    };
    const failed = (reason: string, upstream?: number | string) => ({ error: "llm_failed", reason, ...(upstream === undefined ? {} : { upstream }) });
    expect(await why(answering(429, {}))).toEqual([429, failed("quota", 429)]);
    expect(await why(answering(503, {}))).toEqual([503, failed("upstream_busy", 503)]);
    expect(await why(answering(500, {}))).toEqual([503, failed("upstream_busy", 500)]);
    expect(await why(answering(504, {}))).toEqual([504, failed("timeout", 504)]);
    expect(await why(answering(404, {}))).toEqual([502, failed("bad_model", 404)]);
    expect(await why(answering(403, {}))).toEqual([502, failed("other", 403)]);
    expect(await why(answering(200, { promptFeedback: { blockReason: "SAFETY" } }))).toEqual([502, failed("safety_block", "SAFETY")]);
    expect(await why(answering(200, { candidates: [{ finishReason: "MAX_TOKENS" }] }))).toEqual([502, failed("other", "MAX_TOKENS")]);
    // A code that isn't a code never travels on.
    expect(await why(answering(200, { candidates: [{ finishReason: "some words" }] }))).toEqual([502, failed("other")]);
    const slow = vi.fn(async () => Promise.reject(new DOMException("x", "TimeoutError")));
    expect(await why(slow as unknown as ReturnType<typeof answering>)).toEqual([504, failed("timeout")]);
  });
});

describe("nothing said is logged (ruling 279)", () => {
  const SENT = "sentmark";
  const GOT = "gotmark";
  const marked = { ...request, protagonist: { ...request.protagonist, name: SENT } };
  const cases: [string, unknown, () => Promise<Response>][] = [
    ["a success", marked, async () => new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: GOT }] } }] }))],
    ["an upstream error quoting the prompt", marked, async () => new Response(`${GOT} ${SENT}`, { status: 400 })],
    ["an upstream answer that isn't JSON", marked, async () => new Response(`${GOT} <html>`)],
    ["a network error quoting the prompt", marked, async () => Promise.reject(new Error(`${GOT} ${SENT}`))],
    ["a refused body", { ...marked, [SENT]: SENT }, async () => new Response()],
    ["broken JSON", `{"${SENT}`, async () => new Response()],
  ];
  it.each(cases)("%s", async (_, body, upstream) => {
    const out: string[] = [];
    for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void out.push(a.map((x) => (x instanceof Error ? `${x.stack}` : String(x))).join(" ")));
    for (const s of [process.stdout, process.stderr]) vi.spyOn(s, "write").mockImplementation((x) => (out.push(String(x)), true));
    // The default logger, as deployed.
    const app = createApp({ bible: () => bible, provider: (x) => pickProvider(x, upstream as unknown as typeof fetch) });
    await post(app, body, { SERVER_TOKEN: TOKEN, LLM_PROVIDER: "gemini", GEMINI_API_KEY: KEY });
    vi.restoreAllMocks();
    expect(out).toHaveLength(1);
    const line = JSON.parse(out[0]!) as Record<string, unknown>;
    expect(line.route).toBe("chapter");
    for (const k of Object.keys(line)) expect(["route", "status", "ms", "error", "reason", "upstream", "provider", "model", "usage"]).toContain(k);
    for (const secret of [SENT, GOT, TOKEN, KEY]) expect(out.join()).not.toContain(secret);
  });
});

describe("the Workers free plan's CPU limit (10 ms a request)", () => {
  it("warms up on a request the schema accepts", () => {
    expect(RequestSchema.safeParse(SAMPLE).success).toBe(true);
    expect(() => warmUp(raw)).not.toThrow();
  });

  it("assembles a full prompt well inside it", async () => {
    const { text } = await bible;
    const body = JSON.stringify(request);
    const runs: number[] = [];
    for (let i = 0; i < 60; i++) {
      const t = performance.now();
      JSON.stringify({ a: systemPrompt(text), b: weekPrompt(RequestSchema.parse(JSON.parse(body))) });
      runs.push(performance.now() - t);
    }
    expect(runs.sort((a, b) => a - b)[30]!).toBeLessThan(5);
  });
});
