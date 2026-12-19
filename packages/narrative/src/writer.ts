/**
 * Writing chapters (rulings 286, 287, 289, 293): the asked week and every
 * earlier one without a chapter, oldest first, each finished (checked, saved,
 * logged) before the next begins. It stops at the first that fails; the
 * finished ones stay. Everything outside (files, the server, the log, the
 * clock, chance) is passed in.
 */
import { z } from "zod";
import { ChapterTone, type GameEvent } from "@cultivation/schema";
import { chapterToneOutcome, unwrittenWeeks, weekFromMonday, type CultivatorState } from "@cultivation/rules";
import { checkAnswer, privateTerms } from "./check.js";
import { buildRequest, type BuiltRequest } from "./request.js";
import { serverFailure } from "./server-error.js";
import { shelveChapter, shelvedChapters, shelvedRecords, type ChapterEvent, type ShelfFiles } from "./shelf.js";

/** Waits before each new try after 503, 429 or the CPU limit. */
export const RETRY_WAITS_MS = [5_000, 20_000, 60_000] as const;
/** How long the phone waits for one answer: a little over the server's own limit (240 s). */
export const ANSWER_TIMEOUT_MS = 250_000;

/** What `send` throws when no answer came at all. Not retried: the chapter may have been written, and paid for. */
export class NoAnswer extends Error {
  constructor(readonly kind: "timeout" | "network") {
    super(kind);
  }
}

export interface WriterProgress {
  week: string;
  /** This chapter's place, from 1, and how many are to be written. */
  at: number;
  of: number;
  step: "writing" | "waiting" | "again";
}

export interface WriterDeps {
  files: ShelfFiles;
  /** From the chronicle's identity (ruling 276). */
  source: "test" | "real";
  now(): number;
  state(): CultivatorState;
  events(): readonly GameEvent[];
  /** Logs ChapterWritten; a message when it is refused. */
  log(e: ChapterEvent): Promise<string | null>;
  send(path: "/v1/provider" | "/v1/chapter", body?: string): Promise<{ status: number; body: string }>;
  wait(ms: number): Promise<void>;
  /** Uniform in [0, 1). */
  random(): number;
  progress?(p: WriterProgress): void;
  cpuLimit?(status: number): void;
  cancelled?(): boolean;
}

export interface WriteResult {
  written: string[];
  /** Why it stopped before the asked week was written. */
  stopped: { week: string; text: string } | null;
}

class Stop extends Error {}

const Provider = z.object({ accepts: z.enum(["test", "real"]) });
const Answer = z.object({ answer: z.string(), bibleHash: z.string(), provider: z.string(), model: z.string() });

/** The weeks written when `asked` is: every earlier one without a chapter, then itself. */
export function weeksToWrite(state: CultivatorState, asked: string, now: number): string[] {
  const open = unwrittenWeeks(state, now);
  return open.includes(asked) ? open.filter((w) => w <= asked) : [];
}

/**
 * A week's rolled tone, rolled once and kept before anything is asked, so a
 * failed try can't roll again (ruling 261).
 */
function rolledTone(deps: WriterDeps, week: string): ChapterTone {
  const name = `${week}.tone.json`;
  try {
    const kept = ChapterTone.safeParse(JSON.parse(deps.files.read(name) ?? "null"));
    if (kept.success) return kept.data;
  } catch {
    // Damaged: rolled anew.
  }
  const tone = chapterToneOutcome(deps.random());
  deps.files.write(name, JSON.stringify(tone));
  return tone;
}

async function ask(deps: WriterDeps, path: "/v1/provider" | "/v1/chapter", body: string | undefined, retrying: () => void): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    let res: { status: number; body: string };
    try {
      res = await deps.send(path, body);
    } catch (e) {
      if (!(e instanceof NoAnswer)) throw e;
      throw new Stop(e.kind === "timeout" ? "the server took too long to answer" : "the server couldn't be reached, or the connection broke");
    }
    if (res.status >= 200 && res.status < 300) {
      try {
        return JSON.parse(res.body);
      } catch {
        throw new Stop("the server's answer couldn't be read");
      }
    }
    const f = serverFailure(res.status, res.body);
    if (f.kind === "cpu_limit") deps.cpuLimit?.(res.status);
    const base = RETRY_WAITS_MS[attempt];
    if (!f.retry || base === undefined) throw new Stop(attempt > 0 ? `${f.text}, after ${attempt + 1} tries` : f.text);
    retrying();
    // Up to a fifth longer, so tries don't fall in step.
    await deps.wait(Math.round(base * (1 + deps.random() / 5)));
    if (deps.cancelled?.()) throw new Stop("it was stopped");
  }
}

async function writeOne(deps: WriterDeps, week: string, picked: ChapterTone | null, progress: (step: WriterProgress["step"]) => void): Promise<void> {
  const save = async (event: ChapterEvent) => {
    const refused = await deps.log(event);
    if (refused !== null) throw new Stop(`the chapter is saved, but its event was refused: ${refused}`);
  };
  // Saved before, its event never logged: that is all it still needs.
  const shelved = shelvedChapters(deps.files).find((c) => c.week === week);
  if (shelved) return save(shelved.event);

  progress("writing");
  const { accepts } = await ask(deps, "/v1/provider", undefined, () => progress("waiting")).then((x) => {
    const p = Provider.safeParse(x);
    if (!p.success) throw new Stop("the server doesn't say which logs it takes: it needs an update");
    return p.data;
  });
  if (accepts !== deps.source) throw new Stop(deps.source === "real" ? "this server takes test data only, and this is your real log; nothing was sent" : "this server takes the real log only, and this is a scenario; nothing was sent");

  const tone = picked ?? rolledTone(deps, week);
  const events = deps.events();
  const built: BuiltRequest = buildRequest({ events, week: weekFromMonday(week)!, tone, source: deps.source, records: shelvedRecords(deps.files) });
  const body = JSON.stringify(built.request);
  const terms = privateTerms(events);
  for (let attempt = 0; ; attempt++) {
    progress(attempt === 0 ? "writing" : "again");
    const out = Answer.safeParse(await ask(deps, "/v1/chapter", body, () => progress("waiting")));
    if (!out.success) throw new Stop("the server's answer couldn't be read");
    const checked = checkAnswer({ answer: out.data.answer, request: built.request, terms });
    if (!checked.ok) {
      if (attempt === 0) continue;
      throw new Stop(`this phone refused two versions of the chapter, the last for: ${checked.problems.map((p) => `${p.code} (${p.detail})`).join("; ")}`);
    }
    const told = checked.tells.flatMap((ref) => built.sources[ref] ?? []);
    const ids = (pick: (x: (typeof told)[number]) => string | null) => [...new Set(told.flatMap((x) => pick(x) ?? []))];
    const event: ChapterEvent = {
      week,
      tone,
      toneFrom: picked === null ? "rolled" : "picked",
      eventIds: ids((x) => x.eventId),
      tribulationIds: ids((x) => x.tribulationId),
      bibleHash: out.data.bibleHash,
      provider: out.data.provider,
      model: out.data.model,
    };
    shelveChapter(deps.files, { chapter: checked.chapter, record: checked.record, shared: built.request.shared, event, savedAt: deps.now() });
    return save(event);
  }
}

/** `picked` is the asked week's tone (null rolls it); the earlier weeks' are rolled (ruling 289). */
export async function writeChapters(asked: string, picked: ChapterTone | null, deps: WriterDeps): Promise<WriteResult> {
  const weeks = weeksToWrite(deps.state(), asked, deps.now());
  const written: string[] = [];
  if (weeks.length === 0) return { written, stopped: { week: asked, text: "this week has no chapter to write" } };
  for (const [i, week] of weeks.entries()) {
    if (deps.cancelled?.()) return { written, stopped: { week, text: "it was stopped" } };
    try {
      await writeOne(deps, week, week === asked ? picked : null, (step) => deps.progress?.({ week, at: i + 1, of: weeks.length, step }));
    } catch (e) {
      return { written, stopped: { week, text: e instanceof Stop ? e.message : `something broke on this phone: ${e instanceof Error ? e.message : String(e)}` } };
    }
    written.push(week);
  }
  return { written, stopped: null };
}
