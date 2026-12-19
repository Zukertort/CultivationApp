/**
 * The server (rulings 262, 274, 275, 279): takes a filtered chapter request,
 * adds the storyteller's contract and the bible, calls the LLM and hands the
 * answer back. It stores nothing. Its log is one line per request holding
 * only what `Line` names; no body, header or upstream text ever goes in.
 */
import { Hono } from "hono";
import { ChapterRequest, systemPrompt, weekPrompt, type FailureReason } from "@cultivation/narrative";
import type { Bible } from "./bible.js";
import { LlmError, UnconfiguredError, pickProvider, type LlmEnv, type Provider, type Usage } from "./llm.js";

export interface Env extends LlmEnv {
  /** "real" on the server for real chapters, which then refuses test data (ruling 289); anything else takes test data only. */
  ACCEPTS?: string;
  SERVER_TOKEN?: string;
}

interface Line {
  route: "health" | "provider" | "chapter" | "other";
  status: number;
  ms: number;
  error?: string;
  reason?: FailureReason;
  upstream?: number | string;
  provider?: string;
  model?: string;
  usage?: Usage;
}

export interface Deps {
  bible: () => Promise<Bible>;
  log?: (line: string) => void;
  provider?: (env: Env) => Provider;
}

/** A test-only provider never takes real logs, whatever the setting says. */
const accepts = (env: Env, p: Provider): "test" | "real" => (env.ACCEPTS === "real" && !p.testOnly ? "real" : "test");

const MAX_BODY = 2_000_000;
const LLM_TIMEOUT_MS = 240_000;

/** Equal-time comparison: both sides are hashed first, so neither length nor content shows. */
async function sameToken(a: string, b: string): Promise<boolean> {
  const hash = async (x: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

type Vars = { Bindings: Env; Variables: { line: Partial<Line> } };

export function createApp({ bible, log = console.log, provider = pickProvider }: Deps) {
  const app = new Hono<Vars>();

  app.use(async (c, next) => {
    const start = Date.now();
    c.set("line", {});
    await next();
    const path = new URL(c.req.url).pathname;
    const route = path === "/health" ? "health" : path === "/v1/chapter" ? "chapter" : path === "/v1/provider" ? "provider" : "other";
    log(JSON.stringify({ route, status: c.res.status, ms: Date.now() - start, ...c.get("line") } satisfies Line));
  });

  app.use("/v1/*", async (c, next) => {
    const given = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1];
    if (!c.env.SERVER_TOKEN || !given || !(await sameToken(given, c.env.SERVER_TOKEN))) {
      c.get("line").error = "unauthorized";
      return c.json({ error: "unauthorized" }, 401);
    }
    return next();
  });

  app.get("/health", (c) => c.json({ ok: true }));

  /** What a client checks before sending anything: which provider answers, and which logs it takes. */
  app.get("/v1/provider", async (c) => {
    const p = provider(c.env);
    return c.json({ provider: p.id, model: p.model, testOnly: p.testOnly, accepts: accepts(c.env, p), bibleHash: (await bible()).hash });
  });

  app.post("/v1/chapter", async (c) => {
    const line = c.get("line");
    const refuse = (error: string, status: 400 | 403 | 413) => {
      line.error = error;
      return c.json({ error }, status);
    };
    if (Number(c.req.header("content-length") ?? 0) > MAX_BODY) return refuse("too_large", 413);
    const body = await c.req.text();
    if (body.length > MAX_BODY) return refuse("too_large", 413);
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return refuse("bad_request", 400);
    }
    const parsed = ChapterRequest.safeParse(json);
    if (!parsed.success) return refuse("bad_request", 400);

    const llm = provider(c.env);
    line.provider = llm.id;
    line.model = llm.model;
    const takes = accepts(c.env, llm);
    if (parsed.data.source !== takes) return refuse(takes === "test" ? "real_log_on_test_server" : "test_log_on_real_server", 403);

    const lore = await bible();
    const { text, usage } = await llm.generate({ system: systemPrompt(lore.text), user: weekPrompt(parsed.data) }, AbortSignal.timeout(LLM_TIMEOUT_MS));
    line.usage = usage;
    return c.json({ answer: text, bibleHash: lore.hash, provider: llm.id, model: llm.model, usage });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  app.onError((err, c) => {
    // Never the message: it could quote a body. The reason is ours (ruling 290).
    const line: Partial<Line> = c.get("line") ?? {};
    const failure = err instanceof LlmError ? err : err.name === "TimeoutError" ? new LlmError("timeout") : null;
    if (!failure) {
      line.error = err instanceof UnconfiguredError ? "llm_unconfigured" : "internal";
      return c.json({ error: line.error }, 500);
    }
    const { reason, upstream } = failure;
    Object.assign(line, { error: "llm_failed", reason, ...(upstream === undefined ? {} : { upstream }) });
    return c.json({ error: "llm_failed", reason, ...(upstream === undefined ? {} : { upstream }) }, reason === "quota" ? 429 : reason === "upstream_busy" ? 503 : reason === "timeout" ? 504 : 502);
  });

  return app;
}
