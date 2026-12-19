/**
 * The blind test (rulings 273, 289): the same week written by every finalist,
 * the chapters under shuffled letters, who wrote which kept apart. It goes
 * through the server's own route, so what a server refuses is refused here
 * too, and a real log is stopped before anything is sent unless every
 * finalist asked has its data policy approved.
 */
import { RECORD_MARK, checkAnswer, type ChapterRequest, type PrivateTerm } from "@cultivation/narrative";
import { createApp } from "./app.js";
import type { Bible } from "./bible.js";
import { APPROVED_FOR_REAL, FINALISTS, pickProvider, type Effort, type LlmEnv, type Usage } from "./llm.js";

export type Finalist = (typeof FINALISTS)[number] & { effort?: Effort };

export interface BlindInput {
  request: ChapterRequest;
  terms: readonly PrivateTerm[];
  finalists: readonly Finalist[];
  keys: LlmEnv;
  bible: Bible;
  /** A whole number from 0 up to, not including, n. */
  roll: (n: number) => number;
  fetcher?: typeof fetch;
  approved?: readonly string[];
}

export interface KeyEntry {
  name: string;
  model: string;
  /** Null when there is no chapter to read. */
  label: string | null;
  effort?: Effort;
  seconds: number;
  usage: Usage | null;
  /** Why there is no chapter, or what the phone's check would refuse. */
  trouble: string | null;
}

export interface BlindResult {
  chapters: { label: string; text: string }[];
  key: KeyEntry[];
}

export class NotApproved extends Error {}

const TOKEN = "blind";

export async function runBlind({ request, terms, finalists, keys, bible, roll, fetcher = fetch, approved = APPROVED_FOR_REAL }: BlindInput): Promise<BlindResult> {
  if (request.source === "real") {
    const waiting = finalists.filter((f) => !approved.includes(f.model));
    if (waiting.length > 0) throw new NotApproved(`Nothing was sent. The data policy isn't approved for real logs yet: ${waiting.map((f) => f.name).join(", ")}.`);
  }
  const app = createApp({ bible: async () => bible, log: () => {}, provider: (env) => pickProvider(env, fetcher, approved) });
  const written = await Promise.all(
    finalists.map(async (f): Promise<{ text: string | null; entry: Omit<KeyEntry, "label"> }> => {
      const start = Date.now();
      const res = await app.request(
        "/v1/chapter",
        { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(request) },
        { ...keys, SERVER_TOKEN: TOKEN, ACCEPTS: request.source, LLM_PROVIDER: f.provider, LLM_MODEL: f.model, ...(f.effort ? { LLM_EFFORT: f.effort } : {}) },
      );
      const out = (await res.json()) as { answer?: string; usage?: Usage; error?: string; reason?: string };
      const entry = { name: f.name, model: f.model, ...(f.effort ? { effort: f.effort } : {}), seconds: Math.round((Date.now() - start) / 1000), usage: out.usage ?? null };
      if (!out.answer) return { text: null, entry: { ...entry, trouble: `no chapter: ${out.reason ?? out.error ?? res.status}` } };
      const checked = checkAnswer({ answer: out.answer, request, terms });
      // A chapter the phone would refuse can still be judged as writing, without its record; the key says what was wrong.
      return checked.ok
        ? { text: checked.chapter, entry: { ...entry, trouble: null } }
        : { text: out.answer.split(RECORD_MARK)[0]!.trim(), entry: { ...entry, trouble: `refused by the phone: ${checked.problems.map((p) => p.code).join(", ")}` } };
    }),
  );
  // Fisher-Yates over those with a chapter.
  const order = written.filter((w) => w.text !== null);
  for (let i = order.length - 1; i > 0; i--) {
    const j = roll(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const label = (w: (typeof written)[number]) => (order.includes(w) ? String.fromCharCode(65 + order.indexOf(w)) : null);
  return { chapters: order.map((w) => ({ label: label(w)!, text: w.text! })), key: written.map((w) => ({ ...w.entry, label: label(w) })) };
}
