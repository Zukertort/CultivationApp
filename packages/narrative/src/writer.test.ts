import { describe, expect, it } from "vitest";
import { GameEvent, OATH_TEXT, type ChapterTone } from "@cultivation/schema";
import { DAY, RULES_V1, advanceTo, applyEvent, replay } from "@cultivation/rules";
import { ChapterRequest, NoAnswer, RECORD_MARK, RETRY_WAITS_MS, chapterText, shelvedChapters, weeksToWrite, writeChapters, type WriterDeps } from "./index.js";
import { memoryFiles } from "./shelf.test-support.js";

// Monday 2026-11-02 00:00 in Buenos Aires (UTC-3).
const T0 = Date.UTC(2026, 10, 2, 3);
const NOW = T0 + 22 * DAY;
const WEEKS = ["2026-11-02", "2026-11-09", "2026-11-16"];
let n = 0;
const ev = (type: string, at: number, rest: object) => GameEvent.parse({ id: `w${++n}`, userId: "u", at, type, ...rest });
const LOG = [
  ev("CultivatorCreated", T0, { name: "Ricardo", tzOffsetMinutes: -180, oath: OATH_TEXT }),
  ev("InterviewAnswered", T0 + 1, { interests: { main: "Math", body: "Gym", soul: "Calm" } }),
  ev("MainTaskDefined", T0 + DAY, { taskId: "t", name: "Read", difficulty: "mid", effort: "session", schedule: { kind: "once", deadline: T0 + 3 * DAY } }),
  ev("MainTaskCompleted", T0 + 2 * DAY, { taskId: "t" }),
];

type Reply = { status: number; body: string } | Error | "good" | "bad";
const good = (r: ChapterRequest) => `# Week ${r.week}\n\n${"The lamps burned low over the quiet court. ".repeat(12)}\n${RECORD_MARK}\n${JSON.stringify({ characters: [], facts: [{ text: `Rain in ${r.week}.`, paths: ["main"], refs: [] }], tells: r.facts.map((f) => f.ref) })}`;
const answer = (text: string) => ({ status: 200, body: JSON.stringify({ answer: text, bibleHash: "b".repeat(64), provider: "fake", model: "m" }) });
const failed = (status: number, reason: string) => ({ status, body: JSON.stringify({ error: "llm_failed", reason, upstream: status }) });

/** A phone with that log; `replies` answer its chapter requests in turn, then all is well. */
function phone(replies: Reply[] = [], over: Partial<WriterDeps> & { accepts?: "test" | "real" } = {}) {
  const files = memoryFiles();
  let state = advanceTo(replay(LOG, RULES_V1), NOW, RULES_V1);
  const requests: ChapterRequest[] = [];
  const waits: number[] = [];
  const events = [...LOG];
  const deps: WriterDeps = {
    files,
    source: "test",
    now: () => NOW,
    state: () => state,
    events: () => events,
    log: async (e) => {
      // What is logged is already on the phone.
      expect(chapterText(files, e.week)).not.toBeNull();
      const event = ev("ChapterWritten", NOW, e);
      state = applyEvent(state, event, RULES_V1);
      events.push(event);
      return null;
    },
    send: async (path, body) => {
      if (path === "/v1/provider") return { status: 200, body: JSON.stringify({ accepts: over.accepts ?? "test" }) };
      const r = ChapterRequest.parse(JSON.parse(body!));
      requests.push(r);
      const reply = replies.shift() ?? "good";
      if (reply instanceof Error) throw reply;
      return reply === "good" ? answer(good(r)) : reply === "bad" ? answer("no record here") : reply;
    },
    wait: async (ms) => void waits.push(ms),
    random: () => 0,
    ...over,
  };
  return { deps, files, requests, waits, events, written: () => Object.keys(state.narrative.chapters) };
}

describe("writing chapters (rulings 286, 287, 289, 293)", () => {
  it("writes every earlier week first, each on the one before, with the picked tone only on the asked week", async () => {
    const p = phone();
    expect(weeksToWrite(p.deps.state(), "2026-11-16", NOW)).toEqual(WEEKS);
    expect(await writeChapters("2026-11-16", "mocking", p.deps)).toEqual({ written: WEEKS, stopped: null });
    expect(p.requests.map((r) => [r.week, r.tone])).toEqual([["2026-11-02", "pep_talk"], ["2026-11-09", "pep_talk"], ["2026-11-16", "mocking"]]);
    expect(p.requests.map((r) => r.continuity.recent.map((x) => x.week))).toEqual([[], ["2026-11-02"], ["2026-11-02", "2026-11-09"]]);
    expect(p.written()).toEqual(WEEKS);
    const [first, , last] = shelvedChapters(p.files);
    expect(first!.event).toMatchObject({ toneFrom: "rolled", provider: "fake", bibleHash: "b".repeat(64) });
    expect(first!.event.eventIds).toContain(LOG[3]!.id);
    expect(last!.event.toneFrom).toBe("picked");
  });

  it("writes up to the asked week only, and a week with nothing logged too", async () => {
    const p = phone();
    await writeChapters("2026-11-09", null, p.deps);
    expect(p.written()).toEqual(WEEKS.slice(0, 2));
    expect((await writeChapters("2026-11-09", null, p.deps)).stopped?.text).toBe("this week has no chapter to write");
    expect((await writeChapters("2026-11-23", null, p.deps)).written).toEqual([]);
  });

  it("tries again after 503, 429 and the CPU limit, waiting longer each time", async () => {
    const limits: number[] = [];
    const p = phone([failed(503, "upstream_busy"), failed(429, "quota"), { status: 503, body: "error code: 1102" }], { cpuLimit: (s) => limits.push(s) });
    expect((await writeChapters("2026-11-02", null, p.deps)).stopped).toBeNull();
    expect(p.waits).toEqual([...RETRY_WAITS_MS]);
    expect(limits).toEqual([503]);
    const busy = phone(Array.from({ length: 9 }, () => failed(503, "upstream_busy")));
    const r = await writeChapters("2026-11-02", null, busy.deps);
    expect(r.stopped?.text).toMatch(/overloaded.*after 4 tries/);
    expect(busy.requests).toHaveLength(4);
  });

  it.each([
    ["a timeout", new NoAnswer("timeout"), /too long/],
    ["a broken connection", new NoAnswer("network"), /reached/],
    ["a safety block", failed(502, "safety_block"), /safety/],
    ["a wrong token", { status: 401, body: '{"error":"unauthorized"}' }, /401/],
  ] as [string, Reply, RegExp][])("stops at %s without trying again", async (_, reply, text) => {
    const p = phone([reply]);
    const r = await writeChapters("2026-11-02", null, p.deps);
    expect(r.stopped?.text).toMatch(text);
    expect(p.requests).toHaveLength(1);
    expect(p.written()).toEqual([]);
    expect(shelvedChapters(p.files)).toEqual([]);
  });

  it("keeps the finished chapters when a later one fails, and goes on from there", async () => {
    const p = phone(["good", failed(502, "other")]);
    expect(await writeChapters("2026-11-16", null, p.deps)).toMatchObject({ written: ["2026-11-02"], stopped: { week: "2026-11-09" } });
    expect((await writeChapters("2026-11-16", null, p.deps)).written).toEqual(["2026-11-09", "2026-11-16"]);
    expect(p.written()).toEqual(WEEKS);
  });

  it("asks once more when the phone refuses the answer, then says why", async () => {
    const once = phone(["bad"]);
    expect((await writeChapters("2026-11-02", null, once.deps)).stopped).toBeNull();
    const twice = phone(["bad", "bad"]);
    expect((await writeChapters("2026-11-02", null, twice.deps)).stopped?.text).toMatch(/refused two versions.*no_record/);
    expect(twice.requests).toHaveLength(2);
    expect(shelvedChapters(twice.files)).toEqual([]);
  });

  it("never rolls a tone twice", async () => {
    let u = 0;
    const p = phone([failed(502, "other")], { random: () => (u += 0.4) % 1 });
    await writeChapters("2026-11-02", null, p.deps);
    await writeChapters("2026-11-02", null, p.deps);
    expect(p.requests.map((r) => r.tone)).toEqual(["heroic", "heroic"] satisfies ChapterTone[]);
  });

  it("logs a chapter that was saved before the app died, without asking again", async () => {
    const p = phone([], { log: async () => "the app died" });
    expect((await writeChapters("2026-11-02", null, p.deps)).stopped?.text).toMatch(/saved, but/);
    const logged: string[] = [];
    expect(await writeChapters("2026-11-02", null, { ...p.deps, log: async (e) => (logged.push(e.week), null) })).toEqual({ written: ["2026-11-02"], stopped: null });
    expect(logged).toEqual(["2026-11-02"]);
    expect(p.requests).toHaveLength(1);
  });

  it("sends nothing to the wrong server, and stops when asked to", async () => {
    const real = phone([], { source: "real" });
    expect((await writeChapters("2026-11-02", null, real.deps)).stopped?.text).toMatch(/real log; nothing was sent/);
    const scenario = phone([], { accepts: "real" });
    expect((await writeChapters("2026-11-02", null, scenario.deps)).stopped?.text).toMatch(/scenario; nothing was sent/);
    expect([...real.requests, ...scenario.requests]).toEqual([]);
    let calls = 0;
    const p = phone([], { cancelled: () => calls++ > 0 });
    expect((await writeChapters("2026-11-16", null, p.deps)).written).toEqual(["2026-11-02"]);
  });
});
