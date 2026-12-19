import { describe, expect, it } from "vitest";
import { OATH_TEXT, CLOSED_DOOR_OATH, GameEvent } from "@cultivation/schema";
import { DAY, RuleViolation, applyEvent, chapterOfTribulation, chapterToneOutcome, periodKey, unwrittenWeeks, weekBounds, weekFromMonday, weekMonday } from "./index.js";
import { strictReplay as replay } from "./test-support.js";

// Monday 2026-11-02 00:00 in Buenos Aires (UTC-3).
const T0 = Date.UTC(2026, 10, 2, 3);
let seq = 0;
const ev = <T extends GameEvent["type"]>(type: T, at: number, rest: Omit<Extract<GameEvent, { type: T }>, "id" | "userId" | "at" | "type">) =>
  GameEvent.parse({ id: `n${++seq}`, userId: "u1", at, type, ...rest });
const created = ev("CultivatorCreated", T0 + DAY, { name: "Ricardo", tzOffsetMinutes: -180, oath: OATH_TEXT });
const chapter = (week: string, at: number, tribulationIds: string[] = []) =>
  ev("ChapterWritten", at, { week, tone: "heroic", toneFrom: "rolled", eventIds: [], tribulationIds, bibleHash: "a".repeat(64), provider: "fake", model: "fake" });
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof RuleViolation) return e.code;
    throw e;
  }
  return undefined;
};

describe("the storyteller's inputs (rulings 261-266, 275)", () => {
  it("names local weeks by their Monday", () => {
    const key = periodKey("week", T0, -180);
    expect(weekMonday(key)).toBe("2026-11-02");
    expect(periodKey("week", T0 - 1, -180)).toBe(key - 1);
    expect(weekFromMonday("2026-11-02")).toBe(key);
    expect(weekFromMonday("2026-11-03")).toBeNull();
    expect(weekFromMonday("2026-13-40")).toBeNull();
    expect(weekBounds(key, -180)).toEqual({ start: T0, end: T0 + 7 * DAY });
  });

  it("shares Main only until the cultivator turns Body or Soul on, and pays nothing for any of it", () => {
    const s = replay([created]);
    expect(s.narrative).toMatchObject({ sharing: { body: false, soul: false }, daoName: null, avatar: null });
    const after = replay([
      created,
      ev("StorytellerSharingSet", T0 + DAY, { body: true, soul: false }),
      ev("DaoNameSet", T0 + DAY, { name: " Silent Crane " }),
      ev("AvatarPicked", T0 + DAY, { avatar: "female" }),
    ]);
    expect(after.narrative).toMatchObject({ sharing: { body: true, soul: false }, daoName: "Silent Crane", avatar: "female" });
    expect({ ...after, narrative: null }).toEqual({ ...s, narrative: null });
    expect(applyEvent(after, ev("DaoNameSet", T0 + DAY, { name: null })).narrative.daoName).toBeNull();
  });

  it("writes one chapter a week, from the Monday after it, never again", () => {
    const s = replay([created]);
    expect(code(() => applyEvent(s, chapter("2026-11-02", T0 + 7 * DAY - 1)))).toBe("week_not_over");
    const told = applyEvent(s, chapter("2026-11-02", T0 + 7 * DAY));
    expect(told.narrative.chapters["2026-11-02"]?.tone).toBe("heroic");
    expect(code(() => applyEvent(told, chapter("2026-11-02", T0 + 8 * DAY)))).toBe("chapter_exists");
    expect(code(() => applyEvent(s, chapter("2026-10-26", T0 + 7 * DAY)))).toBe("week_before_journey");
    expect(code(() => applyEvent(s, chapter("2026-11-03", T0 + 9 * DAY)))).toBe("not_a_week");
    expect(code(() => applyEvent(s, chapter("2026-11-02", T0 + 7 * DAY, ["ghost"])))).toBe("unknown_tribulation");
  });

  it("writes chapters in week order, however late (ruling 286)", () => {
    const s = replay([created]);
    const at = T0 + 22 * DAY;
    expect(unwrittenWeeks(s, T0 + 2 * DAY)).toEqual([]);
    expect(unwrittenWeeks(s, at)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(code(() => applyEvent(s, chapter("2026-11-16", at)))).toBe("earlier_week_unwritten");
    const one = applyEvent(s, chapter("2026-11-02", at));
    expect(code(() => applyEvent(one, chapter("2026-11-16", at)))).toBe("earlier_week_unwritten");
    const all = applyEvent(applyEvent(one, chapter("2026-11-09", at)), chapter("2026-11-16", at));
    expect(unwrittenWeeks(all, at)).toEqual([]);
  });

  it("rolls each tone alike, and finds the chapter that tells a tribulation", () => {
    expect([0, 0.33, 0.34, 0.66, 0.67, 0.99].map(chapterToneOutcome)).toEqual(["pep_talk", "pep_talk", "heroic", "heroic", "mocking", "mocking"]);
    const s = replay([created]);
    const told = (chapters: Record<string, string[]>, completedAt: number | null) => ({
      ...s,
      narrative: { ...s.narrative, chapters: Object.fromEntries(Object.entries(chapters).map(([w, t]) => [w, { at: 0, tone: "heroic" as const, tribulations: t }])) },
      tribulations: { ...s.tribulations, items: { t: { completedAt } as never } },
    });
    const weeks = { "2026-11-02": ["t"], "2026-11-09": ["t"], "2026-11-16": [] };
    expect(chapterOfTribulation(told(weeks, T0 + 2 * DAY), "t")).toBe("2026-11-02");
    expect(chapterOfTribulation(told(weeks, T0 + 15 * DAY), "t")).toBe("2026-11-09");
    expect(chapterOfTribulation(told({}, T0), "t")).toBeNull();
  });

  it("only a vacation has a destination", () => {
    const s = { ...replay([created]), gold: 1000 };
    const at = T0 + DAY;
    expect(applyEvent(s, ev("RestStarted", at, { kind: "vacation", until: at + 3 * DAY, destination: "temple_of_the_silent_bell" })).rest?.kind).toBe("vacation");
    expect(code(() => applyEvent(s, ev("RestStarted", at, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: at + 3 * DAY, destination: "temple_of_the_silent_bell" })))).toBe("destination_not_vacation");
  });
});
