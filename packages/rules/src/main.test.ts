import { describe, expect, it } from "vitest";
import { OATH_TEXT, type Difficulty, type Effort, type GameEvent, type Period, CLOSED_DOOR_OATH } from "@cultivation/schema";
import {
  DAY,
  RULES_V1 as RULES,
  RuleViolation,
  advanceTo as advanceToWith,
  applyEvent as applyEventWith,
  cultivationStreak,
  descriptionCorrectionsLeft,
  deviationStatus,
  goldForPoints,
  mainQuestStatus,
  mainTaskStatus,
  pendingQuestRolls,
  periodProgress,
  pushAlertPlan,
  weekdayReached,
  quietMovedMinutes,
  qiForPoints,
  questBonusCap,
  questDeadlineAlerts,
  questDropChance,
  questDropOutcome,
  staleTasks,
  taxForecast,
  workDays,
  workPoints,
  type CultivatorState,
  type RulesConfig,
} from "./index.js";
import { noWear, strictReplay as replayFromStart } from "./test-support.js";

// These tests measure Main and tribulation rules, not gear wear (rulings 147, 154).
const RULES_V1 = noWear(RULES);
const advanceTo = (state: CultivatorState, to: number, rules: RulesConfig = RULES_V1) => advanceToWith(state, to, rules);
const applyEvent = (state: CultivatorState, e: GameEvent, rules: RulesConfig = RULES_V1) => applyEventWith(state, e, rules);


// Day 0 = Monday 2026-11-02 00:00 in Buenos Aires (UTC-3), so local days line up with ISO weeks.

/**
 * These tests measure Main payouts, which Qi Condensation withholds (ruling
 * 134): every cultivator here enters Foundation by override right at creation.
 */
function replay(events: readonly GameEvent[], rules: RulesConfig = RULES_V1, until?: number): CultivatorState {
  const i = events.findIndex((e) => e.type === "CultivatorCreated");
  if (i < 0) return replayFromStart(events, rules, until);
  const at = events[i]!.at;
  const toFoundation = Array.from({ length: 4 }, (_, k) => ({ id: `fe${k}-${at}`, userId: "u1", at, type: "RealmOverride" }) as GameEvent);
  return replayFromStart([...events.slice(0, i + 1), ...toFoundation, ...events.slice(i + 1)], rules, until);
}
const ruleFlags = (s: CultivatorState) => s.main.flags.filter((f) => f.code !== "realm_override");
const T0 = Date.UTC(2026, 10, 2, 3);
const H = 60 * 60 * 1000;
let seq = 0;
const ev = <T extends GameEvent["type"]>(type: T, at: number, rest: Omit<Extract<GameEvent, { type: T }>, "id" | "userId" | "at" | "type">) =>
  ({ id: `m${++seq}`, userId: "u1", at, type, ...rest }) as unknown as GameEvent;

const created = ev("CultivatorCreated", T0, { name: "Ricardo", tzOffsetMinutes: -180, oath: OATH_TEXT });
const interview = (at = T0) => ev("InterviewAnswered", at, { interests: { main: "Mathematics", body: "BJJ", soul: "" } });
const once = (taskId: string, at: number, deadline: number, difficulty: Difficulty = "mid", effort: Effort = "session", name = taskId) =>
  ev("MainTaskDefined", at, { taskId, name, difficulty, effort, schedule: { kind: "once", deadline } });
const recurring = (taskId: string, at: number, count: number, per: Period, opts: { difficulty?: Difficulty; effort?: Effort; endsAt?: number; name?: string } = {}) =>
  ev("MainTaskDefined", at, {
    taskId,
    name: opts.name ?? taskId,
    difficulty: opts.difficulty ?? "mid",
    effort: opts.effort ?? "session",
    schedule: { kind: "recurring", count, per, ...(opts.endsAt === undefined ? {} : { endsAt: opts.endsAt }) },
  });
const complete = (taskId: string, at: number) => ev("MainTaskCompleted", at, { taskId });
const quest = (questId: string, at: number, deadline: number, tasks: [string, Difficulty, Effort][]) =>
  ev("MainQuestDefined", at, {
    questId,
    name: questId,
    deadline,
    tasks: tasks.map(([taskId, difficulty, effort]) => ({ taskId, name: taskId, difficulty, effort })),
  });

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof RuleViolation) return e.code;
    throw e;
  }
  return undefined;
}

/** Apply events in order to a state. */
const apply = (s: CultivatorState, ...events: GameEvent[]) => events.reduce((acc, e) => applyEvent(acc, e), s);
const withGold = (s: CultivatorState, gold: number): CultivatorState => ({ ...s, gold });
const withRules = (patch: Partial<RulesConfig["main"]>): RulesConfig => ({ ...RULES_V1, main: { ...RULES_V1.main, ...patch } });

describe("payouts", () => {
  it("prices work as difficulty points x effort weight on a convex Qi curve", () => {
    expect(workPoints("mid", "session")).toBe(4);
    expect(workPoints("hard", "day")).toBe(32);
    expect([1, 2, 4, 8, 16].map((w) => qiForPoints(w))).toEqual([1, 3, 8, 20, 50]);
    expect(qiForPoints(0.25)).toBe(0.25);
    expect(qiForPoints(6)).toBe(14);
    expect(qiForPoints(32)).toBe(110); // the last slope (3.75 per point) continues
    expect(goldForPoints(4)).toBe(5);
  });

  it("pays a mid session 8 Qi and 5 gold, with the tier's gold bonus", () => {
    const s = replay([created, once("a", T0, T0 + DAY), complete("a", T0 + H)]);
    expect(s.qi).toBeCloseTo(8, 9);
    expect(s.gold).toBeCloseTo(5 * 1.01, 9); // Turtle +1% gold on Main gold (ruling 35)
  });

  it("applies the tier's core Qi and gold bonuses to Main, and keeps the tier gold bonus off the roulette", () => {
    let s = replay([created, once("a", T0, T0 + DAY)]);
    s = { ...s, companion: { ...s.companion, tier: "horse", food: 800 }, goldenTickets: 1 };
    s = apply(s, complete("a", T0 + H));
    expect(s.qi).toBeCloseTo(8 * 1.1, 9); // Horse +10% Qi on core tasks
    expect(s.gold).toBeCloseTo(5 * 1.2, 9); // Horse +20% gold
    const spun = apply(s, ev("RouletteSpun", T0 + 2 * H, { prize: "gold" }));
    expect(spun.gold - s.gold).toBeCloseTo(RULES_V1.roulette.goldPrize, 9); // no tier bonus outside Body and Main
  });

  it("applies the pose Qi bonus to every Qi gain", () => {
    let s = replay([
      created,
      ev("SkillDefined", T0, { skillId: "bjj", name: "BJJ", ranks: ["white"] }),
      ev("SkillRankAchieved", T0, { skillId: "bjj", rankIndex: 0 }),
      once("a", T0, T0 + DAY),
      complete("a", T0 + H),
    ]);
    expect(s.qi).toBeCloseTo(8 * 1.01, 9); // Heroic pose +1%
    s = apply({ ...s, goldenTickets: 1 }, ev("RouletteSpun", T0 + 2 * H, { prize: "qi" }));
    expect(s.qi).toBeCloseTo(8 * 1.01 + 50 * 1.01, 9);
  });

  it("tapers simple tasks above the first two realms, Qi only", () => {
    let s = replay([created, once("easy", T0, T0 + DAY, "easy"), once("mid", T0, T0 + DAY, "mid")]);
    s = { ...s, main: { ...s.main, realm: "core_formation" } };
    s = apply(s, complete("easy", T0 + H));
    expect(s.qi).toBeCloseTo(3 * 0.5, 9);
    expect(s.gold).toBeCloseTo(2.5 * 1.01, 9);
    s = apply(s, complete("mid", T0 + 2 * H));
    expect(s.qi).toBeCloseTo(1.5 + 8, 9);
  });
});

describe("splitting never pays more (ruling 27)", () => {
  const grid = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];
  const cuts = [0.1, 0.25, 0.3, 0.5, 0.7, 0.9];

  it("pays one task at least as much as any split into pieces", () => {
    for (const w of grid) {
      for (const a of cuts) {
        for (const b of cuts) {
          // Three pieces: w*a, (w - w*a)*b and the rest.
          const p1 = w * a;
          const p2 = (w - p1) * b;
          const p3 = w - p1 - p2;
          expect(qiForPoints(p1) + qiForPoints(p2) + qiForPoints(p3)).toBeLessThanOrEqual(qiForPoints(w) + 1e-9);
          expect(goldForPoints(p1) + goldForPoints(p2) + goldForPoints(p3)).toBeCloseTo(goldForPoints(w), 9);
        }
      }
    }
  });

  it("never raises a quest's total by splitting a member into pieces with the same effort", () => {
    // The bonus is the cap for the members' days of work times their own Qi (ruling 54); splitting lowers their own Qi.
    for (const days of [0.5, 1, 7, 40, 365]) {
      const total = (members: number[]) => members.reduce((sum, w) => sum + qiForPoints(w), 0) * (1 + questBonusCap(days));
      for (const x of grid) {
        for (const y of grid) {
          for (const c of cuts) {
            expect(total([x * c, x - x * c, y])).toBeLessThanOrEqual(total([x, y]) + 1e-9);
          }
        }
      }
    }
  });

  it("lets a quest of big pieces pay more than one task of the combined work (ruling 54)", () => {
    const project = replay([created, once("p", T0, T0 + 5 * DAY, "hard", "project"), complete("p", T0 + H)]).qi;
    const ids = ["d1", "d2", "d3", "d4"];
    const asQuest = replay([
      created,
      quest("q", T0, T0 + 5 * DAY, ids.map((id) => [id, "hard", "day"] as [string, Difficulty, Effort])),
      ...ids.map((id, i) => complete(id, T0 + (i + 1) * H)),
    ]).qi;
    expect(project).toBe(470);
    expect(asQuest).toBeCloseTo(440 * (1 + questBonusCap(4)), 9); // 480.7: about 2% more than the single project
  });

  it("closes the count-bonus exploit: splitting a quest's small member gains nothing", () => {
    const pay = (tasks: [string, Difficulty, Effort][]) =>
      replay([created, quest("q", T0, T0 + DAY, tasks), ...tasks.map(([id], i) => complete(id, T0 + (i + 1) * H))]).qi;
    const whole = pay([
      ["deadly", "deadly", "session"],
      ["easy", "easy", "session"],
    ]);
    const split = pay([
      ["deadly", "deadly", "session"],
      ["t1", "trivial", "session"],
      ["t2", "trivial", "session"],
    ]);
    expect(whole).toBeCloseTo(53 * (1 + 0.035 / 2), 9); // half a day of work: +1.75%
    expect(split).toBeLessThanOrEqual(whole + 1e-9);
  });

  it("pays a long task more than the same work logged as sessions", () => {
    const day = replay([created, once("a", T0, T0 + 2 * DAY, "hard", "day"), complete("a", T0 + H)]).qi;
    const ids = ["s1", "s2", "s3", "s4"];
    const sessions = replay([
      created,
      ...ids.map((id) => once(id, T0, T0 + 2 * DAY, "hard", "session")),
      ...ids.map((id, i) => complete(id, T0 + (i + 1) * H)),
    ]).qi;
    expect(day).toBe(110);
    expect(sessions).toBe(80);
  });

  it("pays a same-day quest of two mids a small bonus, below one hard task", () => {
    const hard = replay([created, once("h", T0, T0 + DAY, "hard"), complete("h", T0 + H)]).qi;
    const asQuest = replay([
      created,
      quest("q", T0, T0 + DAY, [
        ["a", "mid", "session"],
        ["b", "mid", "session"],
      ]),
      complete("a", T0 + H),
      complete("b", T0 + 2 * H),
    ]).qi;
    expect(hard).toBe(20);
    expect(asQuest).toBeCloseTo(16 * 1.0175, 9); // 2 sessions = half a day: cap 1.75%
  });
});

describe("quest bonus and item drops by effort (rulings 51-52, 54, 58)", () => {
  it("scales the bonus cap with the members' days of work, not the deadline", () => {
    expect(workDays(["session", "session"])).toBe(0.5);
    expect(workDays(["project", "project"])).toBe(8);
    expect(questBonusCap(1)).toBeCloseTo(0.035, 9);
    expect(questBonusCap(7)).toBeCloseTo(0.15, 9);
    expect(questBonusCap(365)).toBeCloseTo(0.4, 9);
    expect(questBonusCap(4)).toBeCloseTo(0.035 + (3 / 6) * 0.115, 9);
    expect(questBonusCap(1000)).toBeCloseTo(0.4, 9);
    // The same two tasks pay the same bonus with a near or a far deadline.
    const pay = (deadline: number) =>
      replay([
        created,
        quest("q", T0, deadline, [
          ["a", "mid", "day"],
          ["b", "mid", "day"],
        ]),
        complete("a", T0 + H),
        complete("b", T0 + 2 * H),
      ]).main.quests.q!.bonusQi;
    expect(pay(T0 + 2 * DAY)).toBeCloseTo(pay(T0 + 300 * DAY), 9);
    expect(pay(T0 + 2 * DAY)).toBeCloseTo(100 * (0.035 + (1 / 6) * 0.115), 9); // 2 days of work
  });

  it("caps a daily bundle of unrelated sessions at a few percent", () => {
    const tasks: [string, Difficulty, Effort][] = [
      ["read", "mid", "session"],
      ["write", "mid", "session"],
      ["solve", "mid", "session"],
    ];
    const s = replay([created, quest("q", T0, T0 + DAY, tasks), ...tasks.map(([id], i) => complete(id, T0 + (i + 1) * H))]);
    expect(s.qi).toBeCloseTo(24 * (1 + 0.035 * 0.75), 9);
  });

  it("maps the server's roll to an item at the effort band's chance", () => {
    expect(questDropChance(0.5)).toBeCloseTo(0.01, 9);
    expect(questDropChance(7)).toBeCloseTo(0.08, 9);
    expect(questDropOutcome(0.08, 0)).toBe("gain_potion");
    expect(questDropOutcome(0.08, 0.0399)).toBe("gain_potion");
    expect(questDropOutcome(0.08, 0.04)).toBe("legendary_potion"); // 50/50 inside the item chance
    expect(questDropOutcome(0.08, 0.079)).toBe("legendary_potion");
    expect(questDropOutcome(0.08, 0.08)).toBe("none");
    expect(() => questDropOutcome(0.08, 1)).toThrow(RangeError);
  });

  const q2 = (id: string, at: number): GameEvent[] => [
    quest(id, at, at + DAY, [
      [`${id}a`, "mid", "session"],
      [`${id}b`, "easy", "session"],
    ]),
    complete(`${id}a`, at + H),
  ];

  it("applies a stored drop as a potion, and leaves an offline completion pending until the server rolls it", () => {
    const s = replay([created, ...q2("q", T0)]);
    const online = apply(s, ev("MainTaskCompleted", T0 + 2 * H, { taskId: "qb", questDrop: "legendary_potion" }));
    expect(online.inventory.legendaryPotions).toBe(1);
    expect(pendingQuestRolls(online)).toEqual([]);
    const offline = apply(s, ev("MainTaskCompleted", T0 + 2 * H, { taskId: "qb" }));
    const [pending] = pendingQuestRolls(offline);
    expect(pending).toMatchObject({ questId: "q", chance: questDropChance(0.5) });
    const rolled = apply(offline, ev("MainQuestDropRolled", T0 + 3 * H, { eventId: pending!.eventId, drop: "gain_potion" }));
    expect(rolled.inventory.gainPotions).toBe(1);
    expect(pendingQuestRolls(rolled)).toEqual([]);
    // A second roll for the same event is flagged, never applied.
    const dup = apply(rolled, ev("MainQuestDropRolled", T0 + 4 * H, { eventId: pending!.eventId, drop: "gain_potion" }));
    expect(dup.inventory.gainPotions).toBe(1);
    expect(dup.anomalies.map((a) => a.code)).toEqual(["orphan_quest_drop_roll"]);
  });

  it("rolls at most 2 quests a day, and never a forfeited quest", () => {
    const evs: GameEvent[] = [created];
    for (const [id, h] of [["x", 2], ["y", 5], ["z", 8]] as const) {
      evs.push(...q2(id, T0 + h * H), ev("MainTaskCompleted", T0 + (h + 2) * H, { taskId: `${id}b`, questDrop: "gain_potion" }));
    }
    const s = replay(evs);
    expect(s.inventory.gainPotions).toBe(2);
    expect(s.main.drops).toEqual({ none: 0, gain_potion: 2, legendary_potion: 0 });
    const forfeited = replay([created, ...q2("f", T0), ev("MainTaskCancelled", T0 + 2 * H, { taskId: "fb" })]);
    expect(pendingQuestRolls(forfeited)).toEqual([]);
  });
});

describe("repetition decay (rulings 18-19, 37)", () => {
  /** Payout of a 1-a-day "study" task completed every day at 10:00, with optional extra events. */
  function dailyPayouts(days: number, extra: GameEvent[] = []): number[] {
    let s = replay([created, recurring("study", T0, 1, "day")]);
    const events = [...extra];
    const out: number[] = [];
    for (let d = 0; d < days; d++) {
      const at = T0 + d * DAY + 10 * H;
      while (events.length && events[0]!.at <= at) s = apply(s, events.shift()!);
      if (mainTaskStatus(s, "study") !== "open") {
        out.push(NaN);
        continue;
      }
      const before = s.qi;
      s = apply(s, complete("study", at));
      out.push(s.qi - before);
    }
    return out;
  }

  it("pays full value for 4 weeks however often it is done, then -15% a week", () => {
    const p = dailyPayouts(36);
    expect(p.slice(0, 28).every((q) => q === 8)).toBe(true);
    expect(p[28]).toBeCloseTo(6.8, 9);
    expect(p[35]).toBeCloseTo(5.6, 9);
  });

  it("pauses the age during rest", () => {
    const p = dailyPayouts(29, [ev("RestStarted", T0 + 10 * DAY + 12 * H, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: T0 + 24 * DAY + 12 * H })]);
    expect(p[28]).toBe(8); // 28 days since the first completion, 14 of them resting
  });

  it("pauses the age while archived and resumes it on restore", () => {
    const schedule = { kind: "recurring" as const, count: 1, per: "day" as const };
    const p = dailyPayouts(39, [
      ev("MainTaskArchived", T0 + 10 * DAY + 12 * H, { taskId: "study" }),
      ev("MainTaskRestored", T0 + 20 * DAY + 12 * H, { taskId: "study", schedule }),
    ]);
    expect(p[28]).toBe(8);
    expect(p[38]).toBeCloseTo(6.8, 9);
  });

  it("tracks repetition by name across one-time tasks, ignoring case and punctuation", () => {
    let s = replay([created, once("a", T0, T0 + DAY, "mid", "session", "Math exercise"), complete("a", T0 + H)]);
    s = apply(s, once("b", T0 + 29 * DAY, T0 + 30 * DAY, "mid", "session", "math  EXERCISE."));
    const before = s.qi;
    s = apply(s, complete("b", T0 + 29 * DAY + H));
    expect(s.qi - before).toBeCloseTo(6.8, 9);
    // A new version is a new name and starts fresh (accepted, ruling 22).
    s = apply(s, once("c", T0 + 29 * DAY + H, T0 + 30 * DAY, "mid", "session", "Math exercise II"));
    const v2 = s.qi;
    s = apply(s, complete("c", T0 + 29 * DAY + 2 * H));
    expect(s.qi - v2).toBe(8);
  });

  it("pauses Body decay age during rest too", () => {
    const evs = [
      created,
      ev("BodyActivityDefined", T0, { activityId: "bjj", name: "BJJ", kind: "routine" }),
      ev("BodyActivityLogged", T0 + H, { activityId: "bjj" }),
      ev("RestStarted", T0 + 5 * DAY, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: T0 + 19 * DAY }),
    ];
    const s = replay(evs, RULES_V1, T0 + 30 * DAY + H);
    expect(s.companion.ageMs.bjj).toBe(16 * DAY);
  });
});

describe("task model", () => {
  it("needs a new named version to change difficulty", () => {
    const s = replay([created, once("a", T0, T0 + DAY, "mid", "session", "Math"), complete("a", T0 + H)]);
    expect(code(() => applyEvent(s, once("b", T0 + 2 * H, T0 + DAY, "hard", "session", "Math")))).toBe("difficulty_needs_new_version");
    expect(code(() => applyEvent(s, once("b", T0 + 2 * H, T0 + DAY, "hard", "session", "Math II")))).toBeUndefined();
    // Effort belongs to each task, so "Do again" can change it.
    expect(code(() => applyEvent(s, once("b", T0 + 2 * H, T0 + DAY, "mid", "day", "Math")))).toBeUndefined();
  });

  it("allows one open task per name; a completed one-time task can be done again", () => {
    const s = replay([created, once("a", T0, T0 + DAY, "mid", "session", "Math")]);
    expect(code(() => applyEvent(s, once("b", T0 + H, T0 + DAY, "mid", "session", "math.")))).toBe("name_in_use");
    const done = apply(s, complete("a", T0 + H));
    expect(code(() => applyEvent(done, once("b", T0 + 2 * H, T0 + DAY, "mid", "session", "Math")))).toBeUndefined();
  });

  it("makes an archived task's name restore-only, so delete-and-recreate never resets decay", () => {
    const s = replay([created, recurring("r", T0, 1, "day", { name: "Study" }), ev("MainTaskArchived", T0 + H, { taskId: "r" })]);
    expect(code(() => applyEvent(s, recurring("r2", T0 + 2 * H, 1, "day", { name: "study" })))).toBe("task_archived");
    expect(code(() => applyEvent(s, once("o", T0 + 2 * H, T0 + DAY, "mid", "session", "Study")))).toBe("task_archived");
    expect(code(() => applyEvent(s, complete("r", T0 + 2 * H)))).toBe("task_archived");
    const restored = apply(s, ev("MainTaskRestored", T0 + 2 * H, { taskId: "r", schedule: { kind: "recurring", count: 2, per: "week" } }));
    expect(mainTaskStatus(restored, "r")).toBe("open");
    expect(periodProgress(restored, "r")).toMatchObject({ count: 2, per: "week", done: 0 });
  });

  it("treats a recurring task past its end date as archived", () => {
    const s = replay([created, recurring("r", T0, 1, "day", { endsAt: T0 + 3 * DAY })], RULES_V1, T0 + 4 * DAY);
    expect(mainTaskStatus(s, "r")).toBe("ended");
    expect(code(() => applyEvent(s, complete("r", T0 + 4 * DAY)))).toBe("task_ended");
    expect(code(() => applyEvent(s, recurring("x", T0 + 4 * DAY, 1, "day", { name: "r" })))).toBe("task_archived");
  });

  it("validates deadlines and end dates", () => {
    const s = replay([created]);
    expect(code(() => applyEvent(s, once("a", T0 + H, T0 + H)))).toBe("deadline_in_past");
    expect(code(() => applyEvent(s, once("a", T0, T0 + 366 * DAY)))).toBe("deadline_too_far");
    expect(code(() => applyEvent(s, recurring("r", T0 + H, 1, "day", { endsAt: T0 })))).toBe("ends_in_past");
  });

  it("cancels one-time tasks and archives recurring ones, never the other way round", () => {
    const s = replay([created, once("a", T0, T0 + DAY), recurring("r", T0, 1, "day")]);
    expect(code(() => applyEvent(s, ev("MainTaskCancelled", T0 + H, { taskId: "r" })))).toBe("archive_recurring");
    expect(code(() => applyEvent(s, ev("MainTaskArchived", T0 + H, { taskId: "a" })))).toBe("cancel_one_time");
    const cancelled = apply(s, ev("MainTaskCancelled", T0 + H, { taskId: "a" }));
    expect(code(() => applyEvent(cancelled, complete("a", T0 + 2 * H)))).toBe("task_cancelled");
    expect(cancelled.qi).toBe(0);
  });
});

describe("payout caps (rulings 21, 39)", () => {
  it("pays a recurring task at most its frequency per period", () => {
    const s = replay([created, recurring("r", T0, 1, "day"), complete("r", T0 + H), complete("r", T0 + 2 * H)]);
    expect(s.qi).toBe(8);
    expect(s.main.tasks.r!.completions).toBe(2);
  });

  it("caps a weekly task at its count and at 2 a day", () => {
    const s = replay([
      created,
      recurring("r", T0, 3, "week"),
      complete("r", T0 + H),
      complete("r", T0 + 2 * H),
      complete("r", T0 + 3 * H), // third on Monday: over 2 a day
      complete("r", T0 + DAY + H), // Tuesday: third of the week
      complete("r", T0 + 2 * DAY + H), // Wednesday: over 3 a week
    ]);
    expect(s.qi).toBe(24);
  });

  it("pays a name at most twice a day, so creating the same one-time task over and over doesn't pay", () => {
    let s = replay([created]);
    for (let i = 0; i < 4; i++) s = apply(s, once(`t${i}`, T0 + i * H, T0 + DAY, "mid", "session", "Flashcards"), complete(`t${i}`, T0 + i * H + 1));
    expect(s.qi).toBe(16);
  });
});

describe("expiry and the paid extension (ruling 29)", () => {
  const base = () => withGold(replay([created, once("a", T0, T0 + 2 * DAY)]), 100);

  it("rejects completing after the deadline", () => {
    expect(code(() => applyEvent(base(), complete("a", T0 + 2 * DAY + 1)))).toBe("task_expired");
  });

  it("sells one extension after the deadline, within 3 days, no longer than the original duration", () => {
    const s = base();
    const extend = (at: number, until: number) => ev("MainItemExtended", at, { item: "task", itemId: "a", until });
    expect(code(() => applyEvent(s, extend(T0 + DAY, T0 + 3 * DAY)))).toBe("not_expired");
    expect(code(() => applyEvent(s, extend(T0 + 5 * DAY + 1, T0 + 6 * DAY)))).toBe("extension_window_closed");
    expect(code(() => applyEvent(s, extend(T0 + 2 * DAY + H, T0 + 4 * DAY + 1)))).toBe("extension_too_long");
    expect(code(() => applyEvent(withGold(s, 4), extend(T0 + 2 * DAY + H, T0 + 4 * DAY)))).toBe("insufficient_gold");
    const extended = apply(s, extend(T0 + 2 * DAY + H, T0 + 4 * DAY));
    expect(extended.gold).toBe(95);
    expect(mainTaskStatus(extended, "a")).toBe("open");
    const late = advanceTo(extended, T0 + 4 * DAY + H);
    expect(mainTaskStatus(late, "a")).toBe("gone");
    expect(code(() => applyEvent(late, extend(T0 + 4 * DAY + H, T0 + 5 * DAY)))).toBe("extension_used");
    expect(apply(extended, complete("a", T0 + 3 * DAY)).qi).toBe(8);
  });

  it("lets an unpaid item disappear, freeing its name", () => {
    const s = advanceTo(base(), T0 + 5 * DAY + 1);
    expect(mainTaskStatus(s, "a")).toBe("gone");
    expect(code(() => applyEvent(s, once("b", T0 + 5 * DAY + 1, T0 + 6 * DAY, "mid", "session", "a")))).toBeUndefined();
  });

  it("extends a quest with its unfinished tasks, and never a member alone or a recurring task", () => {
    let s = withGold(
      replay([
        created,
        recurring("r", T0, 1, "day"),
        quest("q", T0, T0 + DAY, [
          ["a", "mid", "session"],
          ["b", "easy", "session"],
        ]),
        complete("a", T0 + H),
      ]),
      100,
    );
    const at = T0 + DAY + H;
    expect(code(() => applyEvent(s, ev("MainItemExtended", at, { item: "task", itemId: "b", until: T0 + 2 * DAY })))).toBe("extend_the_quest");
    expect(code(() => applyEvent(s, ev("MainItemExtended", at, { item: "task", itemId: "r", until: T0 + 2 * DAY })))).toBe("no_extension_for_recurring");
    s = apply(s, ev("MainItemExtended", at, { item: "quest", itemId: "q", until: T0 + 2 * DAY }));
    expect(s.gold).toBe(95); // the unfinished easy task's base gold is 2.5, so the minimum price
    s = apply(s, complete("b", T0 + DAY + 2 * H));
    expect(mainQuestStatus(s, "q")).toBe("completed");
  });
});

describe("rest and deadlines (ruling 30)", () => {
  it("keeps deadlines during a vacation", () => {
    const s = apply(withGold(replay([created, once("a", T0, T0 + 2 * DAY)]), 1000), ev("RestStarted", T0 + DAY, { kind: "vacation", until: T0 + 5 * DAY }));
    expect(code(() => applyEvent(s, complete("a", T0 + 3 * DAY)))).toBe("task_expired");
  });

  it("extends deadlines by the days spent in closed-door cultivation", () => {
    const s = replay([created, once("a", T0, T0 + 2 * DAY), ev("RestStarted", T0 + DAY, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: T0 + 4 * DAY })]);
    expect(code(() => applyEvent(s, complete("a", T0 + 3 * DAY)))).toBeUndefined(); // during the rest
    const after = advanceTo(s, T0 + 4 * DAY);
    expect(after.main.tasks.a!.due!.deadline).toBe(T0 + 5 * DAY);
    expect(code(() => applyEvent(after, complete("a", T0 + 4 * DAY + 12 * H)))).toBeUndefined();
    // Ended early: only the days actually spent inside count.
    const early = apply(s, ev("RestEnded", T0 + 2 * DAY, {}));
    expect(early.main.tasks.a!.due!.deadline).toBe(T0 + 3 * DAY);
  });
});

describe("quests (rulings 26, 45)", () => {
  const twoTasks: [string, Difficulty, Effort][] = [
    ["a", "mid", "session"],
    ["b", "easy", "session"],
  ];

  it("pays the complexity bonus when the last task is completed", () => {
    const s = replay([created, quest("q", T0, T0 + DAY, twoTasks), complete("a", T0 + H)]);
    // Stage one (ruling 60): a quarter day of work done pays 0.875% on its 8 Qi at once.
    expect(s.qi).toBeCloseTo(8 * (1 + questBonusCap(0.25)), 9);
    const done = apply(s, complete("b", T0 + 2 * H));
    // Once both are done, the total is the cap for half a day of work: 1.75%.
    expect(done.qi).toBeCloseTo(11 * 1.0175, 9);
    expect(done.main.quests.q!.bonusQi).toBeCloseTo(11 * 0.0175, 9);
  });

  it("keeps the stages already paid when a member is cancelled, but earns no item roll", () => {
    const s = replay([
      created,
      quest("q", T0, T0 + DAY, twoTasks),
      complete("a", T0 + H),
      ev("MainTaskCancelled", T0 + 2 * H, { taskId: "b" }),
    ]);
    expect(mainQuestStatus(s, "q")).toBe("completed");
    expect(s.qi).toBeCloseTo(8 * (1 + questBonusCap(0.25)), 9);
    expect(pendingQuestRolls(s)).toEqual([]);
  });

  it("shares the quest's deadline and rejects duplicate names inside a quest", () => {
    const s = replay([created, quest("q", T0, T0 + DAY, twoTasks)]);
    expect(code(() => applyEvent(s, complete("a", T0 + DAY + 1)))).toBe("task_expired");
    expect(
      code(() =>
        applyEvent(
          replay([created]),
          quest("q2", T0, T0 + DAY, [
            ["x", "mid", "session"],
            ["X.", "mid", "session"],
          ]),
        ),
      ),
    ).toBe("name_in_use");
  });
});

describe("procrastination tax (rulings 31-33, 40-44)", () => {
  it("charges nothing before the interview", () => {
    const s = replay([created], RULES_V1, T0 + 30 * DAY);
    expect(s.main.debt).toEqual({ qi: 0, gold: 0 });
  });

  it("charges Main after 3 idle days and Body and Soul at 1/5 after 7, as debt when balances are empty", () => {
    const at = (d: number) => replay([created, interview()], RULES_V1, T0 + d * DAY);
    expect(at(3).main.debt.qi).toBe(0);
    expect(at(4).main.debt.qi).toBe(5);
    const s = at(10);
    expect(s.main.taxPaid.main.idleDays).toBe(7);
    expect(s.main.taxPaid.body.idleDays).toBe(3);
    expect(s.main.debt.qi).toBeCloseTo(35 + 3 + 3, 9);
    expect(s.qi).toBe(0);
  });

  it("starts all three clocks once, at the first interview", () => {
    const s = replay([created, interview(), interview(T0 + 2 * DAY)], RULES_V1, T0 + 4 * DAY);
    expect(s.main.debt.qi).toBe(5);
  });

  it("deducts from balances first and repays debt from gains first", () => {
    let s = withGold(replay([created, interview()]), 3);
    s = advanceTo(s, T0 + 4 * DAY);
    expect(s.gold).toBe(0);
    expect(s.main.debt.gold).toBe(2);
    expect(s.main.debt.qi).toBe(5);
    s = apply(s, once("a", T0 + 4 * DAY, T0 + 5 * DAY), complete("a", T0 + 4 * DAY + H));
    expect(s.main.debt.qi).toBe(0);
    expect(s.qi).toBe(3);
  });

  it("counts Body logging (even over the routine cap) and positive soul tasks as activity, not relapses", () => {
    const evs = [
      created,
      interview(),
      ev("BodyActivityDefined", T0, { activityId: "bjj", name: "BJJ", kind: "routine" }),
      ev("HeartDemonCreated", T0, {
        demonId: "d",
        name: "Doomscrolling",
        positiveTasks: [{ taskId: "pos", name: "Journal" }],
        negativeTasks: [{ taskId: "neg", name: "Phone in bed" }],
      }),
      ev("BodyActivityLogged", T0 + 6 * DAY, { activityId: "bjj" }),
      ev("SoulTaskLogged", T0 + 6 * DAY, { taskId: "neg" }),
    ];
    const s = replay(evs, RULES_V1, T0 + 10 * DAY);
    expect(s.main.taxPaid.body.idleDays).toBe(0);
    expect(s.main.taxPaid.soul.idleDays).toBe(3);
  });

  it("charges each missed occurrence of a recurring task instead of the idle rule", () => {
    const s = replay([created, interview(), recurring("r", T0, 1, "day")], RULES_V1, T0 + 3 * DAY);
    expect(s.main.taxPaid.main.ticks).toBe(3);
    expect(s.main.taxPaid.main.idleDays).toBe(0);
    expect(s.main.debt.qi).toBe(15);
  });

  it("sizes a tick so missing a whole schedule costs about one idle day per day", () => {
    const s = replay([created, interview(), recurring("r", T0, 3, "week"), complete("r", T0 + DAY + H)], RULES_V1, T0 + 7 * DAY);
    expect(s.main.taxPaid.main.ticks).toBe(2);
    expect(s.main.taxPaid.main.qi).toBeCloseTo(2 * 5 * (7 / 3), 9);
    expect(s.qi).toBe(0); // the 8 Qi earned on Tuesday paid part of the tax
    expect(s.main.debt.qi).toBeCloseTo(2 * 5 * (7 / 3) - 8, 9);
  });

  it("doesn't let a one-time task shield Main from the idle rule", () => {
    const s = replay([created, interview(), once("far", T0, T0 + 300 * DAY)], RULES_V1, T0 + 4 * DAY);
    expect(s.main.taxPaid.main.idleDays).toBe(1);
  });

  it("prorates partial periods exactly (ruling 48), or rounding down under the old floor setting", () => {
    const evs = [created, interview(), recurring("r", T0 + 3 * DAY, 3, "week")];
    expect(replay(evs, RULES_V1, T0 + 7 * DAY).main.taxPaid.main.ticks).toBeCloseTo(3 * (4 / 7), 9);
    const floor = withRules({ tax: { ...RULES_V1.main.tax, partialPeriods: "floor" } });
    expect(replay(evs, floor, T0 + 7 * DAY).main.taxPaid.main.ticks).toBe(1);
  });

  it("still charges what was owed when a task is archived before its period ends", () => {
    const s = replay(
      [created, interview(), recurring("r", T0, 3, "week"), ev("MainTaskArchived", T0 + 6 * DAY + 12 * H, { taskId: "r" })],
      RULES_V1,
      T0 + 7 * DAY,
    );
    expect(s.main.taxPaid.main.ticks).toBeCloseTo(3 * (6.5 / 7), 9);
  });

  it("charges nightly archive-and-restore its exact share, and flags the churn in the integrity log (ruling 48)", () => {
    const schedule = { kind: "recurring" as const, count: 1, per: "day" as const };
    const evs: GameEvent[] = [created, interview(), recurring("r", T0, 1, "day")];
    for (let d = 0; d < 5; d++) {
      evs.push(ev("MainTaskArchived", T0 + d * DAY + 23 * H, { taskId: "r" }));
      evs.push(ev("MainTaskRestored", T0 + (d + 1) * DAY + H, { taskId: "r", schedule }));
    }
    const s = replay(evs, RULES_V1, T0 + 6 * DAY);
    expect(s.main.taxPaid.main.ticks).toBeCloseTo(2 * (23 / 24) + 4 * (22 / 24), 9);
    // The third restore within 30 days and each one after it are flagged; archiving itself costs nothing extra.
    expect(ruleFlags(s).map((f) => [f.code, f.id, f.at])).toEqual([3, 4, 5].map((d) => ["archive_churn", "r", T0 + d * DAY + H]));
    const floor = replay(evs, withRules({ tax: { ...RULES_V1.main.tax, partialPeriods: "floor" } }), T0 + 6 * DAY);
    expect(floor.main.taxPaid.main.ticks).toBe(0); // the gap the old setting left open
  });

  it("never taxes a rest day and doesn't count rest toward the grace", () => {
    const s = replay(
      [created, interview(), recurring("r", T0, 1, "day"), ev("RestStarted", T0 + 2 * DAY, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: T0 + 9 * DAY })],
      RULES_V1,
      T0 + 10 * DAY,
    );
    expect(s.main.taxPaid.main.ticks).toBe(3); // Monday, Tuesday and the day after the rest
    expect(s.main.taxPaid.body.idleDays).toBe(0); // 3 active days so far
  });
});

describe("Qi deviation and the comeback quest (ruling 34)", () => {
  const deviated = () => replay([created, interview()], RULES_V1, T0 + 12 * DAY);

  it("starts when debt reaches its cap", () => {
    expect(replay([created, interview()], RULES_V1, T0 + 11 * DAY).main.deviation).toBeNull();
    const s = deviated();
    expect(s.main.debt.qi).toBe(50);
    expect(s.main.deviation?.since).toBe(T0 + 12 * DAY);
  });

  it("clears the state and the debt after 3 tasks rated easy or harder within 3 days", () => {
    const at = T0 + 12 * DAY;
    let s = apply(
      deviated(),
      once("t", at, at + DAY, "trivial"),
      once("a", at, at + 3 * DAY, "easy"),
      once("b", at, at + 3 * DAY, "mid"),
      once("c", at, at + 3 * DAY, "hard"),
      complete("t", at + H),
      complete("a", at + 2 * H),
      complete("b", at + DAY),
    );
    expect(deviationStatus(s)).toMatchObject({ done: 2, needed: 3 }); // the trivial task doesn't count
    s = apply(s, complete("c", at + 2 * DAY + 12 * H));
    expect(s.main.deviation).toBeNull();
    expect(s.main.debt).toEqual({ qi: 0, gold: 0 });
    expect(s.main.comebacks).toBe(1);
  });

  it("starts a new window when one passes", () => {
    const at = T0 + 12 * DAY;
    const s = apply(
      deviated(),
      once("a", at, at + 5 * DAY, "easy"),
      once("b", at, at + 5 * DAY, "easy"),
      once("c", at, at + 5 * DAY, "easy"),
      complete("a", at + H),
      complete("b", at + 2 * H),
      complete("c", at + 3 * DAY + H),
    );
    expect(s.main.deviation).not.toBeNull();
    expect(deviationStatus(s)).toMatchObject({ done: 1, windowEndsAt: at + 6 * DAY });
  });
});

describe("projections", () => {
  it("forecasts the next tax charges", () => {
    const idle = taxForecast(replay([created, interview()]));
    expect(idle.map((c) => [c.path, c.at])).toEqual([
      ["main", T0 + 4 * DAY],
      ["body", T0 + 8 * DAY],
      ["soul", T0 + 8 * DAY],
    ]);
    const withTask = taxForecast(replay([created, interview(), recurring("r", T0, 1, "day")]));
    expect(withTask[0]).toMatchObject({ path: "main", kind: "missed", at: T0 + DAY, qi: 5 });
    expect(withTask.some((c) => c.path === "main" && c.kind === "idle")).toBe(false);
  });

  it("lists stale tasks for the repetition warning", () => {
    const s = replay([created, recurring("r", T0, 1, "day", { name: "Study" }), complete("r", T0 + H)], RULES_V1, T0 + 30 * DAY);
    expect(staleTasks(s)).toEqual([{ taskId: "r", name: "Study", multiplier: 0.85 }]);
  });

  it("pushes quest deadlines at 72, 48, 24 and 1 hour, before every other alert", () => {
    const s = replay([created, quest("q", T0, T0 + 4 * DAY, [["a", "mid", "session"], ["b", "mid", "session"]])]);
    expect(questDeadlineAlerts(s).map((a) => a.hoursLeft)).toEqual([72, 48, 24, 1]);
    const plan = pushAlertPlan(s, T0);
    expect(plan.filter((a) => a.kind === "quest_deadline").map((a) => a.at)).toEqual([T0 + DAY, T0 + 2 * DAY, T0 + 3 * DAY, T0 + 4 * DAY - H]);
  });
});

describe("work on a task today (ruling 49)", () => {
  const work = (taskId: string, at: number) => ev("MainTaskWorkedOn", at, { taskId });
  /** A quick completion, so work-on counts for the next 14 days (ruling 56). */
  const warmUp = (id: string, at: number): GameEvent[] => [once(id, at, at + DAY, "trivial", "quick"), complete(id, at + 1)];

  it("counts as Main activity without paying, so a multi-day project isn't taxed while worked on", () => {
    const evs: GameEvent[] = [created, interview(), once("p", T0, T0 + 20 * DAY, "hard", "project"), ...warmUp("w", T0)];
    const idle = replay(evs, RULES_V1, T0 + 10 * DAY);
    expect(idle.main.taxPaid.main.idleDays).toBe(7);
    const worked = replay([...evs, work("p", T0 + 3 * DAY), work("p", T0 + 6 * DAY), work("p", T0 + 9 * DAY)], RULES_V1, T0 + 10 * DAY);
    expect(worked.main.taxPaid.main.idleDays).toBe(0);
    expect(worked.qi).toBe(idle.qi); // only the warm-up paid
    expect(worked.gold).toBe(idle.gold);
  });

  it("allows it once per task per local day, and only for day or project effort or recurring tasks per week or longer", () => {
    const s = replay([
      created,
      once("d", T0, T0 + 5 * DAY, "mid", "day"),
      once("s", T0, T0 + 5 * DAY, "mid", "session"),
      recurring("daily", T0, 1, "day"),
      recurring("weekly", T0, 1, "week", { effort: "quick" }),
      recurring("yearly", T0, 4, "year"),
    ]);
    const once1 = apply(s, work("d", T0 + H));
    expect(code(() => applyEvent(once1, work("d", T0 + 20 * H)))).toBe("already_worked_today");
    expect(code(() => applyEvent(once1, work("d", T0 + DAY + H)))).toBeUndefined();
    expect(code(() => applyEvent(s, work("s", T0 + H)))).toBe("work_on_not_allowed");
    expect(code(() => applyEvent(s, work("daily", T0 + H)))).toBe("work_on_not_allowed");
    expect(code(() => applyEvent(s, work("weekly", T0 + H)))).toBeUndefined();
    expect(code(() => applyEvent(s, work("yearly", T0 + H)))).toBeUndefined();
  });

  it("caps total uses by effort (day 3, project 30); after that, complete or split", () => {
    let s = replay([created, once("d", T0, T0 + 30 * DAY, "mid", "day"), ...warmUp("w", T0)]);
    for (let d = 0; d < 3; d++) s = apply(s, work("d", T0 + d * DAY + H));
    expect(code(() => applyEvent(s, work("d", T0 + 3 * DAY + H)))).toBe("work_on_cap");
    expect(code(() => applyEvent(s, complete("d", T0 + 3 * DAY + H)))).toBeUndefined();
    let p = replay([created, once("p", T0, T0 + 60 * DAY, "mid", "project")]);
    for (let d = 0; d < 30; d++) {
      if (d % 10 === 0) p = apply(p, ...warmUp(`w${d}`, T0 + d * DAY));
      p = apply(p, work("p", T0 + d * DAY + H));
    }
    expect(code(() => applyEvent(p, work("p", T0 + 30 * DAY + H)))).toBe("work_on_cap");
  });

  it("rejects an expired, completed or archived task", () => {
    const s = replay([created, once("d", T0, T0 + DAY, "mid", "day"), recurring("w", T0, 1, "week"), ev("MainTaskArchived", T0 + H, { taskId: "w" })]);
    expect(code(() => applyEvent(s, work("d", T0 + 2 * DAY)))).toBe("task_expired");
    expect(code(() => applyEvent(s, work("w", T0 + 2 * H)))).toBe("task_archived");
    expect(code(() => applyEvent(apply(s, complete("d", T0 + 2 * H)), work("d", T0 + 3 * H)))).toBe("task_completed");
  });
});

describe("milestones and the year period (ruling 50)", () => {
  const milestones = (deadlines: (number | undefined)[]) =>
    ev("MainQuestDefined", T0, {
      questId: "q",
      name: "Thesis",
      deadline: T0 + 90 * DAY,
      tasks: deadlines.map((deadline, i) => ({ taskId: `m${i}`, name: `Milestone ${i}`, difficulty: "hard" as const, effort: "project" as const, ...(deadline === undefined ? {} : { deadline }) })),
    });

  it("gives a member its own deadline, on or before the quest's", () => {
    const s = replay([created, milestones([T0 + 30 * DAY, T0 + 60 * DAY, undefined])]);
    expect(code(() => applyEvent(s, complete("m0", T0 + 31 * DAY)))).toBe("task_expired");
    expect(code(() => applyEvent(s, complete("m1", T0 + 31 * DAY)))).toBeUndefined();
    expect(code(() => applyEvent(s, complete("m2", T0 + 89 * DAY)))).toBeUndefined();
    expect(code(() => applyEvent(replay([created]), milestones([T0 + 91 * DAY, undefined])))).toBe("milestone_after_quest");
    expect(code(() => applyEvent(replay([created]), milestones([T0, undefined])))).toBe("deadline_in_past");
  });

  it("extends an expired milestone on its own, but not past the quest's deadline", () => {
    const s = withGold(advanceTo(replay([created, milestones([T0 + 30 * DAY, undefined])]), T0 + 31 * DAY), 500);
    const extend = (until: number) => ev("MainItemExtended", T0 + 31 * DAY, { item: "task", itemId: "m0", until });
    expect(code(() => applyEvent(s, extend(T0 + 50 * DAY)))).toBeUndefined();
    const short = withGold(advanceTo(replay([created, ev("MainQuestDefined", T0, { questId: "q", name: "Q", deadline: T0 + 40 * DAY, tasks: [
      { taskId: "m0", name: "A", difficulty: "hard", effort: "project", deadline: T0 + 30 * DAY },
      { taskId: "m1", name: "B", difficulty: "hard", effort: "project" },
    ] })]), T0 + 31 * DAY), 500);
    expect(code(() => applyEvent(short, extend(T0 + 41 * DAY)))).toBe("milestone_after_quest");
    expect(code(() => applyEvent(s, ev("MainItemExtended", T0 + 31 * DAY, { item: "task", itemId: "m1", until: T0 + 100 * DAY })))).toBe("extend_the_quest");
  });

  it("shifts a milestone's deadline with closed-door rest, like any one-time deadline", () => {
    const s = replay([created, milestones([T0 + 30 * DAY, undefined]), ev("RestStarted", T0 + DAY, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: T0 + 4 * DAY })], RULES_V1, T0 + 5 * DAY);
    expect(s.main.tasks.m0!.due!.deadline).toBe(T0 + 33 * DAY);
    expect(s.main.quests.q!.due.deadline).toBe(T0 + 93 * DAY);
  });

  it("runs a yearly recurring task on the calendar year, ticking what was missed", () => {
    // Defined on 2 Nov 2026: 60 of 365 days remain, so 12 per year owes 12 x 60/365 by New Year.
    const s = replay([created, interview(), recurring("y", T0, 12, "year"), complete("y", T0 + DAY)], RULES_V1, Date.UTC(2027, 0, 1, 3) + H);
    expect(s.main.taxPaid.main.ticks).toBeCloseTo(12 * (60 / 365) - 1, 9);
    expect(periodProgress(s, "y")).toMatchObject({ done: 0, count: 12, per: "year", endsAt: Date.UTC(2028, 0, 1, 3) });
  });

  it("never flags restoring a task that reached its end date", () => {
    const schedule = { kind: "recurring" as const, count: 1, per: "week" as const, endsAt: T0 + 7 * DAY };
    const evs: GameEvent[] = [created, recurring("r", T0, 1, "week", { endsAt: T0 + DAY })];
    for (let d = 1; d <= 4; d++) evs.push(ev("MainTaskRestored", T0 + d * DAY + H, { taskId: "r", schedule: { ...schedule, endsAt: T0 + (d + 1) * DAY } }));
    expect(ruleFlags(replay(evs))).toEqual([]);
  });
});

describe("52-member quests (ruling 54)", () => {
  it("accepts weekly milestones for a year and pays the year band", () => {
    const start = T0;
    const tasks = Array.from({ length: 52 }, (_, i) => ({
      taskId: `w${i}`,
      name: `Week ${i}`,
      difficulty: "hard" as const,
      effort: "project" as const,
      deadline: start + (i + 1) * 7 * DAY,
    }));
    let s = replay([created, ev("MainQuestDefined", start, { questId: "y", name: "Year", deadline: start + 364 * DAY, tasks })]);
    for (let i = 0; i < 52; i++) s = apply(s, complete(`w${i}`, start + i * 7 * DAY + H));
    const days = workDays(tasks.map((t) => t.effort));
    expect(days).toBe(208);
    expect(s.main.quests.y!.bonusQi).toBeCloseTo(52 * 470 * questBonusCap(208), 6);
    expect(questBonusCap(208)).toBeCloseTo(0.15 + (201 / 358) * 0.25, 9); // about 29%
  });
});

describe("a new version takes over the old one's count (ruling 55)", () => {
  const v2 = (taskId: string, at: number, replaces: string, per: Period = "day", count = 1) =>
    ev("MainTaskDefined", at, { taskId, name: taskId, difficulty: "mid", effort: "session", schedule: { kind: "recurring", count, per }, replaces });

  it("charges no tick on level-up day, whether the old version is archived first or replaced while open", () => {
    const archivedFirst = replay(
      [created, interview(), recurring("v1", T0, 1, "day"), complete("v1", T0 + 19 * H), ev("MainTaskArchived", T0 + DAY + 6 * H, { taskId: "v1" }), v2("v2", T0 + DAY + 7 * H, "v1"), complete("v2", T0 + DAY + 19 * H)],
      RULES_V1,
      T0 + 2 * DAY,
    );
    expect(archivedFirst.main.taxPaid.main.ticks).toBe(0);
    const whileOpen = replay(
      [created, interview(), recurring("v1", T0, 1, "day"), complete("v1", T0 + 19 * H), v2("v2", T0 + DAY + 7 * H, "v1"), complete("v2", T0 + DAY + 19 * H)],
      RULES_V1,
      T0 + 2 * DAY,
    );
    expect(whileOpen.main.taxPaid.main.ticks).toBe(0);
    expect(mainTaskStatus(whileOpen, "v1")).toBe("archived");
    // Without the link, the old version's 6 hours are owed (a quarter tick).
    const unlinked = replay(
      [created, interview(), recurring("v1", T0, 1, "day"), complete("v1", T0 + 19 * H), ev("MainTaskArchived", T0 + DAY + 6 * H, { taskId: "v1" }), recurring("v2", T0 + DAY + 7 * H, 1, "day"), complete("v2", T0 + DAY + 19 * H)],
      RULES_V1,
      T0 + 2 * DAY,
    );
    expect(unlinked.main.taxPaid.main.ticks).toBeCloseTo(0.25, 9);
  });

  it("carries this period's completions, so the cap can't be reset by leveling up", () => {
    const s = replay([created, recurring("v1", T0, 2, "week"), complete("v1", T0 + H), complete("v1", T0 + DAY + H), v2("v2", T0 + 2 * DAY, "v1", "week", 2)]);
    expect(periodProgress(s, "v2")).toMatchObject({ done: 2, count: 2 });
    const before = s.qi;
    expect(apply(s, complete("v2", T0 + 2 * DAY + H)).qi).toBe(before);
  });

  it("rejects replacing a one-time task, or a task archived on an earlier day", () => {
    const s = replay([created, once("o", T0, T0 + DAY), recurring("r", T0, 1, "day"), ev("MainTaskArchived", T0 + H, { taskId: "r" })]);
    expect(code(() => applyEvent(s, v2("x", T0 + 2 * H, "o")))).toBe("replace_recurring_only");
    expect(code(() => applyEvent(s, v2("x", T0 + DAY + H, "r")))).toBe("replace_too_late");
    expect(code(() => applyEvent(s, v2("x", T0 + 2 * H, "r")))).toBeUndefined();
  });
});

describe("postponed tax (ruling 59)", () => {
  const work = (taskId: string, at: number) => ev("MainTaskWorkedOn", at, { taskId });
  // A project worked on every 3 days and never anything else: from day 4 every day is idle but for work-on.
  const worked: GameEvent[] = [
    created,
    interview(),
    once("p", T0, T0 + 20 * DAY, "hard", "project"),
    work("p", T0 + 3 * DAY + H),
    work("p", T0 + 6 * DAY + H),
    work("p", T0 + 9 * DAY + H),
  ];

  it("postpones the idle tax onto the task worked on, and completing the task cancels it", () => {
    const s = replay(worked, RULES_V1, T0 + 10 * DAY);
    expect(s.main.taxPaid.main.idleDays).toBe(0);
    expect(s.main.tasks.p!.postponed).toEqual({ qi: 35, gold: 35, days: 7 }); // midnights of days 4 to 10
    expect(s.main.taxPaid.main.qi).toBe(0); // (the debt holds only Body and Soul idle tax: this test never trains them)
    const done = apply(s, complete("p", T0 + 10 * DAY + H));
    expect(done.main.postponed.cancelled.days).toBe(7);
    expect(done.main.tasks.p!.postponed.days).toBe(0);
    expect(done.main.taxPaid.main.qi).toBe(0); // nothing charged
  });

  it("shows each task's pending postponed tax in the forecast, charged the midnight after its extension window", () => {
    const s = replay(worked, RULES_V1, T0 + 10 * DAY);
    const at = T0 + (20 + RULES_V1.main.extension.windowDays + 1) * DAY;
    expect(taxForecast(s).filter((c) => c.kind === "postponed")).toEqual([{ path: "main", kind: "postponed", at, qi: 35, gold: 35, taskId: "p" }]);
  });

  it("charges all of it when the task is cancelled", () => {
    const s = replay([...worked, ev("MainTaskCancelled", T0 + 10 * DAY + H, { taskId: "p" })]);
    expect(s.main.postponed.charged).toEqual({ qi: 35, gold: 35, days: 7 });
    expect(s.main.taxPaid.main.qi).toBe(35);
    expect(s.main.debtPostponed).toEqual({ qi: 35, gold: 35 });
  });

  it("charges all of it when the task fails after its extension window", () => {
    const evs = [...worked, ...[12, 15, 18].map((d) => work("p", T0 + d * DAY + H))];
    const before = replay(evs, RULES_V1, T0 + 23 * DAY);
    expect(before.main.postponed.charged.days).toBe(0);
    const after = replay(evs, RULES_V1, T0 + 24 * DAY); // the window closes at the end of day 23
    expect(after.main.tasks.p!.failedAt).toBe(T0 + 24 * DAY);
    expect(after.main.postponed.charged.days).toBe(before.main.tasks.p!.postponed.days);
    expect(after.main.postponed.charged.days).toBeGreaterThan(0);
  });

  it("never postpones on a day with an active recurring task, which already replaces the idle rule", () => {
    const s = replay([...worked, recurring("r", T0 + 9 * DAY + 2 * H, 1, "week")], RULES_V1, T0 + 10 * DAY);
    expect(s.main.tasks.p!.postponed.days).toBe(6); // the day the weekly task was active isn't postponed
  });

  it("lets the comeback forgive idle and missed-occurrence debt but not postponed debt", () => {
    // Cancelling charges 7 postponed days; the idle days after it push the debt to the cap.
    let s = replay([...worked, ev("MainTaskCancelled", T0 + 10 * DAY + H, { taskId: "p" })], RULES_V1, T0 + 16 * DAY);
    expect(s.main.deviation).not.toBeNull();
    expect(s.main.debt.qi).toBe(50);
    const postponedDebt = s.main.debtPostponed.qi;
    expect(postponedDebt).toBeGreaterThan(35);
    expect(postponedDebt).toBeLessThan(50);
    for (const [i, id] of ["c1", "c2", "c3"].entries()) {
      s = apply(s, once(id, T0 + 16 * DAY + i * H, T0 + 18 * DAY, "easy"), complete(id, T0 + 16 * DAY + i * H + 1));
    }
    expect(s.main.deviation).toBeNull();
    // Gains repay the postponed part first: 3 easy tasks paid 9 Qi of it; the rest stays.
    expect(s.main.debt.qi).toBeCloseTo(postponedDebt - 9, 9);
    expect(s.main.debtPostponed.qi).toBeCloseTo(postponedDebt - 9, 9);
  });
});

describe("staged quest bonus and failed milestones (rulings 60-61)", () => {
  const milestones = (deadlines: number[]) =>
    ev("MainQuestDefined", T0, {
      questId: "q",
      name: "Thesis",
      deadline: T0 + 60 * DAY,
      tasks: deadlines.map((deadline, i) => ({ taskId: `m${i}`, name: `Milestone ${i}`, difficulty: "hard" as const, effort: "project" as const, deadline })),
    });

  it("pays each milestone's share at once, on the effort completed so far", () => {
    let s = replay([created, milestones([T0 + 20 * DAY, T0 + 40 * DAY, T0 + 60 * DAY])]);
    const paid: number[] = [];
    for (let i = 0; i < 3; i++) {
      s = apply(s, complete(`m${i}`, T0 + (i * 20 + 10) * DAY));
      paid.push(s.main.quests.q!.bonusQi);
    }
    expect(paid[0]).toBeCloseTo(470 * questBonusCap(4), 9);
    expect(paid[1]).toBeCloseTo(940 * questBonusCap(8), 9);
    expect(paid[2]).toBeCloseTo(1410 * questBonusCap(12), 9);
    expect(s.qi).toBeCloseTo(1410 * (1 + questBonusCap(12)), 6);
    expect(pendingQuestRolls(s)).toHaveLength(1);
  });

  it("fails a milestone past its extension window; the quest completes without it and earns no item roll", () => {
    const s = replay([created, milestones([T0 + 10 * DAY, T0 + 40 * DAY, T0 + 60 * DAY]), complete("m1", T0 + 30 * DAY), complete("m2", T0 + 50 * DAY)]);
    expect(s.main.tasks.m0!.failedAt).toBe(T0 + 14 * DAY);
    expect(mainQuestStatus(s, "q")).toBe("completed");
    expect(s.main.quests.q!.bonusQi).toBeCloseTo(940 * questBonusCap(8), 9);
    expect(pendingQuestRolls(s)).toEqual([]);
  });

  it("completes the quest at the failure itself when everything else was already done", () => {
    const s = replay([created, milestones([T0 + 10 * DAY, T0 + 40 * DAY]), complete("m1", T0 + 5 * DAY)], RULES_V1, T0 + 15 * DAY);
    expect(s.main.quests.q!.completedAt).toBe(T0 + 14 * DAY);
    expect(pendingQuestRolls(s)).toEqual([]);
    const allFailed = replay([created, milestones([T0 + 10 * DAY, T0 + 40 * DAY])], RULES_V1, T0 + 64 * DAY);
    expect(mainQuestStatus(allFailed, "q")).toBe("gone");
  });
});

describe("the cultivation streak (ruling 57)", () => {

  it("counts days without Main idle, pauses on rest, and breaks when the idle tax condition is met", () => {
    const daily = recurring("r", T0, 1, "day");
    const done = Array.from({ length: 5 }, (_, d) => complete("r", T0 + d * DAY + 10 * H));
    let s = replay([created, interview(), daily, ...done], RULES_V1, T0 + 5 * DAY);
    expect(cultivationStreak(s)).toEqual({ current: 5, best: 5 });
    s = apply(s, ev("RestStarted", T0 + 5 * DAY + H, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: T0 + 8 * DAY }));
    s = advanceTo(s, T0 + 8 * DAY);
    expect(cultivationStreak(s).current).toBe(5);
    // After the rest: no activity for 3 more days. The recurring task replaces the idle tax with ticks, but the streak still breaks.
    s = advanceTo(s, T0 + 12 * DAY);
    expect(s.main.taxPaid.main.idleDays).toBe(0);
    expect(cultivationStreak(s)).toEqual({ current: 0, best: 7 });
  });
});

describe("potions (ruling 58)", () => {
  const withPotions = (s: CultivatorState, gain: number, legendary = 0): CultivatorState => ({
    ...s,
    inventory: { ...s.inventory, gainPotions: gain, legendaryPotions: legendary },
  });
  const drink = (at: number) => ev("PotionUsed", at, { potion: "gain" });

  it("adds 10% to gold and Qi for 24 hours, one active at a time", () => {
    let s = withPotions(replay([created, once("a", T0, T0 + 5 * DAY, "hard"), once("b", T0, T0 + 5 * DAY, "hard", "session", "b")]), 2);
    expect(code(() => applyEvent(withPotions(s, 0), drink(T0 + H)))).toBe("no_potion");
    s = apply(s, drink(T0 + H));
    expect(s.inventory.gainPotions).toBe(1);
    expect(code(() => applyEvent(s, drink(T0 + 2 * H)))).toBe("potion_active");
    const boosted = apply(s, complete("a", T0 + 2 * H));
    expect(boosted.qi).toBeCloseTo(22, 9);
    expect(boosted.gold).toBeCloseTo(10 * (1 + RULES_V1.tiers.turtle.goldBonus + 0.1), 9);
    const later = apply(s, complete("b", T0 + 25 * H + 1));
    expect(later.qi).toBe(20);
    expect(code(() => applyEvent(s, drink(T0 + 25 * H)))).toBeUndefined(); // the first one has worn off
  });

  it("joins the additive pool rather than multiplying it", () => {
    // Body gold with the Turtle's tier bonus: (1 + tier bonus + 0.1), not (1 + tier bonus) x 1.1.
    const base = replay([created, ev("BodyActivityDefined", T0, { activityId: "bjj", name: "BJJ", kind: "routine" })]);
    const plain = apply(base, ev("BodyActivityLogged", T0 + H, { activityId: "bjj" })).gold;
    const boosted = apply(withPotions(base, 1), drink(T0 + H), ev("BodyActivityLogged", T0 + 2 * H, { activityId: "bjj" })).gold;
    const tier = RULES_V1.tiers.turtle.goldBonus;
    expect(boosted).toBeCloseTo((plain / (1 + tier)) * (1 + tier + 0.1), 9);
  });

  it("only stores legendary potions for now", () => {
    const s = withPotions(replay([created]), 0, 2);
    expect(code(() => applyEvent(s, drink(T0 + H)))).toBe("no_potion");
    expect(s.inventory.legendaryPotions).toBe(2);
  });
});

describe("quests preparing a tribulation (ruling 132)", () => {
  const declare = ev("TribulationDeclared", T0 + H, { tribulationId: "exam", title: "Exam", criteria: "Pass the exam", deadline: T0 + 30 * DAY });
  const prep = (tribulationId?: string) =>
    ev("MainQuestDefined", T0 + 2 * H, {
      questId: "q",
      name: "Exam prep",
      deadline: T0 + 20 * DAY,
      tasks: [
        { taskId: "q1", name: "Chapter 1", difficulty: "mid", effort: "session" },
        { taskId: "q2", name: "Chapter 2", difficulty: "mid", effort: "session" },
      ],
      ...(tribulationId ? { tribulationId } : {}),
    });

  it("records the link for display, rejects an unknown tribulation, and changes no reward", () => {
    const base = [created, interview(), declare]; // replay() enters Foundation at creation
    const linked = replay([...base, prep("exam"), complete("q1", T0 + DAY), complete("q2", T0 + 2 * DAY)]);
    const plain = replay([...base, prep(), complete("q1", T0 + DAY), complete("q2", T0 + 2 * DAY)]);
    expect(linked.main.quests.q!.preparesFor).toBe("exam");
    expect([linked.qi, linked.gold]).toEqual([plain.qi, plain.gold]);
    expect(code(() => replay([...base, prep("nope")]))).toBe("unknown_tribulation");
  });
});

describe("v1.x patch: date moves (ruling 221)", () => {
  const fee = (difficulty: Difficulty, effort: Effort) => goldForPoints(workPoints(difficulty, effort, RULES_V1), RULES_V1) * RULES_V1.main.dateMove.goldShare;
  const base = () => replay([created, interview(), once("t", T0, T0 + 5 * DAY)]);
  const move = (item: "task" | "quest", itemId: string, at: number, deadline: number) => ev("MainDateMoved", at, { item, itemId, deadline });

  it("is free within the first hour, then charges a share of the task's gold", () => {
    const s = { ...base(), gold: 10 };
    const free = applyEvent(s, move("task", "t", T0 + 30 * 60 * 1000, T0 + 6 * DAY));
    expect(free.gold).toBe(10);
    expect(free.main.tasks.t!.due!.deadline).toBe(T0 + 6 * DAY);
    const paid = applyEvent(free, move("task", "t", T0 + 2 * H, T0 + 7 * DAY));
    expect(paid.gold).toBeCloseTo(10 - fee("mid", "session"));
    expect(fee("mid", "session")).toBeGreaterThan(0);
    // Under the extension price and a small share of what the task pays.
    expect(fee("mid", "session")).toBeLessThan(Math.max(RULES_V1.main.extension.minPrice, goldForPoints(workPoints("mid", "session"))));
  });

  it("rejects past dates, dates over a year out, the same date, and moves without the gold", () => {
    const s = { ...base(), gold: 10 };
    expect(code(() => applyEvent(s, move("task", "t", T0 + 2 * H, T0 + H)))).toBe("deadline_in_past");
    expect(code(() => applyEvent(s, move("task", "t", T0 + 2 * H, T0 + 400 * DAY)))).toBe("deadline_too_far");
    expect(code(() => applyEvent(s, move("task", "t", T0 + 2 * H, T0 + 5 * DAY)))).toBe("same_date");
    expect(code(() => applyEvent({ ...s, gold: 0 }, move("task", "t", T0 + 2 * H, T0 + 6 * DAY)))).toBe("insufficient_gold");
  });

  it("keeps members within the quest's deadline, the quest after its members, and adds a member's own date", () => {
    let s = replay([created, interview(), quest("q", T0, T0 + 10 * DAY, [["a", "mid", "session"], ["b", "mid", "session"]])]);
    s = { ...s, gold: 50 };
    expect(code(() => applyEvent(s, move("task", "a", T0 + 2 * H, T0 + 11 * DAY)))).toBe("milestone_after_quest");
    s = applyEvent(s, move("task", "a", T0 + 2 * H, T0 + 4 * DAY));
    expect(s.main.tasks.a!.due!.deadline).toBe(T0 + 4 * DAY);
    expect(code(() => applyEvent(s, move("quest", "q", T0 + 3 * H, T0 + 3 * DAY)))).toBe("quest_before_milestone");
    const before = s.gold;
    s = applyEvent(s, move("quest", "q", T0 + 3 * H, T0 + 12 * DAY));
    expect(s.main.quests.q!.due.deadline).toBe(T0 + 12 * DAY);
    // The quest's fee is on its unfinished members' gold.
    expect(before - s.gold).toBeCloseTo(2 * fee("mid", "session"));
  });

  it("flags the third paid move of one item within 30 days, not free ones", () => {
    let s = { ...base(), gold: 50 };
    s = applyEvent(s, move("task", "t", T0 + 10 * 60 * 1000, T0 + 6 * DAY));
    for (let i = 0; i < 3; i++) s = applyEvent(s, move("task", "t", T0 + (2 + i) * H, T0 + (7 + i) * DAY));
    expect(ruleFlags(s).map((f) => f.code)).toEqual(["date_churn"]);
  });

  it("expired tasks take the extension, not a move; recurring tasks have no date", () => {
    const s = advanceTo({ ...base(), gold: 50 }, T0 + 5 * DAY + H);
    expect(code(() => applyEvent(s, move("task", "t", T0 + 5 * DAY + H, T0 + 8 * DAY)))).toBe("task_expired");
    const r = replay([created, interview(), recurring("r", T0, 1, "day")]);
    expect(code(() => applyEvent({ ...r, gold: 50 }, move("task", "r", T0 + 2 * H, T0 + 8 * DAY)))).toBe("date_move_recurring");
  });
});

describe("v1.x patch: calibration, quest cancel, descriptions, members, stressful (rulings 222-227)", () => {
  it("calibrates only after a completion; the payout stays and the next completion pays the new rating, decay continuing", () => {
    let s = replay([created, interview(), once("t", T0, T0 + 5 * DAY, "mid", "session", "Essay")]);
    expect(code(() => applyEvent(s, ev("MainDifficultyCalibrated", T0 + H, { taskId: "t", difficulty: "hard" })))).toBe("calibrate_after_completion");
    s = applyEvent(s, complete("t", T0 + H));
    const paid = s.gold;
    const midGold = s.main.earned.gold;
    s = applyEvent(s, ev("MainDifficultyCalibrated", T0 + 2 * H, { taskId: "t", difficulty: "hard" }));
    expect(s.gold).toBe(paid);
    expect(code(() => applyEvent(s, ev("MainDifficultyCalibrated", T0 + 3 * H, { taskId: "t", difficulty: "easy" })))).toBe("already_calibrated");
    // "Do again" at the old rating is a new version; at the corrected one it shares the name and its decay age.
    expect(code(() => applyEvent(s, once("t2", T0 + DAY, T0 + 5 * DAY, "mid", "session", "Essay")))).toBe("difficulty_needs_new_version");
    s = applyEvent(s, once("t2", T0 + DAY, T0 + 5 * DAY, "hard", "session", "Essay"));
    s = applyEvent(s, complete("t2", T0 + DAY + H));
    expect((s.main.earned.gold - midGold) / midGold).toBeCloseTo(workPoints("hard", "session") / workPoints("mid", "session"));
    expect(s.main.lineages.essay!.firstCompletedAt).toBe(T0 + H);
  });

  it("a recurring task's next occurrences pay the corrected rating", () => {
    let s = replay([created, interview(), recurring("r", T0, 1, "day", { difficulty: "easy" })]);
    s = applyEvent(s, complete("r", T0 + H));
    const first = s.main.earned.gold;
    s = applyEvent(s, ev("MainDifficultyCalibrated", T0 + 2 * H, { taskId: "r", difficulty: "hard" }));
    s = applyEvent(s, complete("r", T0 + DAY + H));
    expect((s.main.earned.gold - first) / first).toBeCloseTo(RULES_V1.main.difficultyPoints.hard / RULES_V1.main.difficultyPoints.easy);
  });

  it("cancels a whole quest: no roll, paid stages kept, members cancelled", () => {
    let s = replay([created, interview(), quest("q", T0, T0 + 10 * DAY, [["a", "hard", "day"], ["b", "hard", "day"], ["c", "hard", "day"]])]);
    s = applyEvent(s, complete("a", T0 + H));
    const bonus = s.main.quests.q!.bonusQi;
    const qi = s.qi;
    s = applyEvent(s, ev("MainQuestCancelled", T0 + 2 * H, { questId: "q" }));
    expect(mainQuestStatus(s, "q")).toBe("cancelled");
    expect(s.main.quests.q!.bonusQi).toBe(bonus);
    expect(s.qi).toBe(qi);
    expect(mainTaskStatus(s, "b")).toBe("cancelled");
    expect(pendingQuestRolls(s)).toEqual([]);
    expect(code(() => applyEvent(s, complete("b", T0 + 3 * H)))).toBe("task_cancelled");
    expect(code(() => applyEvent(s, ev("MainQuestCancelled", T0 + 3 * H, { questId: "q" })))).toBe("quest_cancelled");
  });

  it("adds a description once when created without one", () => {
    let s = replay([created, interview(), once("t", T0, T0 + 5 * DAY)]);
    s = applyEvent(s, ev("MainDescriptionAdded", T0 + H, { item: "task", itemId: "t", description: "Chapter 3 exercises" }));
    expect(s.main.tasks.t!.description).toBe("Chapter 3 exercises");
    expect(code(() => applyEvent(s, ev("MainDescriptionAdded", T0 + 2 * H, { item: "task", itemId: "t", description: "changed" })))).toBe("description_locked");
  });

  it("adds members to an open quest within its deadline, never a recurring one or a duplicate name", () => {
    let s = replay([created, interview(), quest("q", T0, T0 + 10 * DAY, [["a", "mid", "session"], ["b", "mid", "session"]])]);
    const member = (taskId: string, extra: object = {}) => ev("MainQuestMemberAdded", T0 + H, { questId: "q", task: { taskId, name: taskId, difficulty: "mid", effort: "session", ...extra } });
    s = applyEvent(s, member("c", { deadline: T0 + 3 * DAY }));
    expect(s.main.quests.q!.taskIds).toEqual(["a", "b", "c"]);
    expect(code(() => applyEvent(s, member("d", { deadline: T0 + 11 * DAY })))).toBe("milestone_after_quest");
    expect(code(() => applyEvent(s, member("a2", { name: "a" })))).toBe("name_in_use");
    expect(code(() => applyEvent(s, member("e", { time: { minutes: 600, weekday: 2 } })))).toBe("time_day_mismatch");
  });

  it("tallies stressful completions", () => {
    let s = replay([created, interview(), ev("MainTaskDefined", T0, { taskId: "s", name: "Call the bank", difficulty: "easy", effort: "quick", stressful: true, schedule: { kind: "once", deadline: T0 + DAY } })]);
    s = applyEvent(s, complete("s", T0 + H));
    expect(s.main.stressfulConquered).toBe(1);
  });
});

describe("v1.x patch: timed tasks (ruling 225)", () => {
  const timed = (taskId: string, schedule: object, time: object) =>
    ev("MainTaskDefined", T0, { taskId, name: taskId, difficulty: "mid", effort: "session", schedule, time } as never);

  it("pushes a one-time task on its date, outside the daily cap, moved out of quiet hours and muted during rest", () => {
    let s = replay([created, interview(), timed("meet", { kind: "once", deadline: T0 + 2 * DAY + 23 * H }, { minutes: 17 * 60 })]);
    const at = T0 + 2 * DAY + 17 * H;
    expect(pushAlertPlan(s, T0).filter((a) => a.kind === "task_time")).toEqual([{ kind: "task_time", at, taskId: "meet" }]);
    // Changing the time is free and needs no date move.
    s = applyEvent(s, ev("MainTaskTimeSet", T0 + H, { taskId: "meet", time: { minutes: 16 * 60 } }));
    expect(pushAlertPlan(s, T0 + H).find((a) => a.kind === "task_time")!.at).toBe(at - H);
    s = applyEvent(s, ev("QuietHoursSet", T0 + 2 * H, { quiet: { start: 15 * 60, end: 18 * 60 } }));
    expect(pushAlertPlan(s, T0 + 2 * H).find((a) => a.kind === "task_time")).toMatchObject({ at: T0 + 2 * DAY + 15 * H - 60_000, movedForQuiet: true });
    const resting = applyEvent(s, ev("RestStarted", T0 + 3 * H, { kind: "closed_door", until: T0 + 5 * DAY, oath: CLOSED_DOOR_OATH }));
    expect(pushAlertPlan(resting, T0 + 3 * H).some((a) => a.kind === "task_time")).toBe(false);
  });

  it("a task may opt out of quiet hours, at its exact time; others still move (ruling 243)", () => {
    let s = replay([
      created,
      interview(),
      timed("late", { kind: "once", deadline: T0 + 2 * DAY + 23 * H }, { minutes: 22 * 60 + 30, ignoreQuiet: true }),
      timed("other", { kind: "once", deadline: T0 + 2 * DAY + 23 * H }, { minutes: 22 * 60 + 30 }),
    ]);
    s = applyEvent(s, ev("QuietHoursSet", T0 + H, { quiet: { start: 22 * 60, end: 7 * 60 } }));
    const plan = pushAlertPlan(s, T0 + H).filter((a) => a.kind === "task_time");
    expect(plan.find((a) => a.taskId === "late")).toEqual({ kind: "task_time", at: T0 + 2 * DAY + 22.5 * H, taskId: "late" });
    expect(plan.find((a) => a.taskId === "other")).toMatchObject({ at: T0 + 2 * DAY + 22 * H - 60_000, movedForQuiet: true });
    // Clearing the exception puts it back under quiet hours.
    s = applyEvent(s, ev("MainTaskTimeSet", T0 + 2 * H, { taskId: "late", time: { minutes: 22 * 60 + 30 } }));
    expect(pushAlertPlan(s, T0 + 2 * H).find((a) => a.taskId === "late")).toMatchObject({ movedForQuiet: true });
  });

  it("tells the time field where quiet hours move a time", () => {
    expect(quietMovedMinutes(23 * 60, { start: 22 * 60, end: 7 * 60 })).toBe(22 * 60 - 1);
    expect(quietMovedMinutes(6 * 60, { start: 22 * 60, end: 7 * 60 })).toBe(22 * 60 - 1);
    expect(quietMovedMinutes(12 * 60, { start: 22 * 60, end: 7 * 60 })).toBeNull();
    expect(quietMovedMinutes(0, { start: 0, end: 60 })).toBe(24 * 60 - 1);
    expect(quietMovedMinutes(12 * 60, null)).toBeNull();
  });

  it("daily tasks push daily; weekly ones on their day, Monday by default; a done period skips", () => {
    let s = replay([created, interview(), timed("d", { kind: "recurring", count: 1, per: "day" }, { minutes: 8 * 60 }), timed("w", { kind: "recurring", count: 1, per: "week" }, { minutes: 9 * 60, weekday: 3 }), timed("w2", { kind: "recurring", count: 1, per: "week" }, { minutes: 9 * 60 })]);
    const plan = pushAlertPlan(s, T0).filter((a) => a.kind === "task_time");
    expect(plan.filter((a) => a.taskId === "d").length).toBe(RULES_V1.notifications.horizonDays);
    // Day 2 (Wednesday) and every 7 days after.
    expect(plan.filter((a) => a.taskId === "w").map((a) => (a.at - T0 - 9 * H) / DAY).slice(0, 2)).toEqual([2, 9]);
    expect(plan.filter((a) => a.taskId === "w2").map((a) => (a.at - T0 - 9 * H) / DAY).slice(0, 2)).toEqual([0, 7]);
    s = applyEvent(s, complete("d", T0 + 7 * H));
    expect(pushAlertPlan(s, T0 + 7 * H).filter((a) => a.taskId === "d")[0]!.at).toBe(T0 + DAY + 8 * H);
  });
});

describe("a weekly task's day (ruling 291)", () => {
  const weekly = (extra: object = {}, time?: { minutes: number; weekday: number }) => ev("MainTaskDefined", T0, { taskId: "w", name: "Clean", difficulty: "easy", effort: "session", ...(time ? { time } : {}), schedule: { kind: "recurring", count: 1, per: "week", ...extra } });
  const start = (e = weekly()) => replay([created, interview(), e]);
  const shows = (s: CultivatorState) => [0, 1, 2, 3, 4, 5, 6].filter((d) => weekdayReached(s, "w", T0 + d * DAY + H));

  it("is Monday by default, a picked day, or the notification's day in older logs", () => {
    expect(shows(start())).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(shows(start(weekly({ weekday: 3 })))).toEqual([2, 3, 4, 5, 6]);
    expect(shows(start(weekly({}, { minutes: 600, weekday: 7 })))).toEqual([6]);
  });

  it("is edited freely, and changes nothing but when the task shows", () => {
    const s = start();
    const moved = applyEvent(s, ev("MainTaskWeekdaySet", T0 + H, { taskId: "w", weekday: 5 }));
    expect(shows(moved)).toEqual([4, 5, 6]);
    expect(shows(applyEvent(moved, ev("MainTaskWeekdaySet", T0 + 2 * H, { taskId: "w", weekday: 1 })))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // The week, the pass and the miss stay Monday to Sunday: done on Tuesday counts, and a miss costs the same on the same day.
    const at = T0 + 15 * DAY;
    const [a, b] = [advanceTo(s, at), advanceTo(moved, at)];
    expect({ qi: b.qi, gold: b.gold }).toEqual({ qi: a.qi, gold: a.gold });
    expect(periodProgress(applyEvent(moved, complete("w", T0 + DAY)), "w")).toMatchObject({ done: 1, count: 1 });
    expect(periodProgress(moved, "w")!.endsAt).toBe(T0 + 7 * DAY);
  });

  it("survives archiving, unless the restore picks another", () => {
    const s = applyEvent(start(weekly({ weekday: 4 })), ev("MainTaskArchived", T0 + H, { taskId: "w" }));
    const back = (extra: object) => applyEvent(s, ev("MainTaskRestored", T0 + 2 * H, { taskId: "w", schedule: { kind: "recurring", count: 1, per: "week", ...extra } })).main.tasks.w!.recurring!.weekday;
    expect([back({}), back({ weekday: 2 })]).toEqual([4, 2]);
  });

  it("only a weekly task has one", () => {
    const daily = replay([created, interview(), ev("MainTaskDefined", T0, { taskId: "w", name: "Clean", difficulty: "easy", effort: "session", schedule: { kind: "recurring", count: 1, per: "day" } })]);
    expect(code(() => applyEvent(daily, ev("MainTaskWeekdaySet", T0 + H, { taskId: "w", weekday: 2 })))).toBe("not_weekly");
    expect(weekdayReached(daily, "w", T0 + H)).toBe(true);
  });
});

describe("Dec 12 notes: the stressful flag (ruling 247)", () => {
  const task = (stressful: boolean) => ev("MainTaskDefined", T0, { taskId: "s", name: "Call mom", difficulty: "easy", effort: "quick", stressful, schedule: { kind: "recurring", count: 1, per: "day" } });

  it("turns on and off on an open task, counting each completion as flagged at that moment", () => {
    let s = replay([created, interview(), task(false)]);
    s = applyEvent(s, complete("s", T0 + H));
    expect(s.main.stressfulConquered).toBe(0);
    s = applyEvent(s, ev("MainStressfulSet", T0 + 2 * H, { taskId: "s", stressful: true }));
    s = applyEvent(s, complete("s", T0 + DAY + H));
    s = applyEvent(s, complete("s", T0 + 2 * DAY + H));
    expect(s.main.stressfulConquered).toBe(2);
    expect(s.main.tasks.s!.stressfulCompletions).toBe(2);
    s = applyEvent(s, ev("MainStressfulSet", T0 + 2 * DAY + 2 * H, { taskId: "s", stressful: false }));
    s = applyEvent(s, complete("s", T0 + 3 * DAY + H));
    // Past completions never change; the unflagged one doesn't count.
    expect(s.main.stressfulConquered).toBe(2);
    expect(s.main.tasks.s!.stressfulChanges.map((c) => c.stressful)).toEqual([true, false]);
    expect(code(() => applyEvent(s, ev("MainStressfulSet", T0 + 4 * DAY, { taskId: "s", stressful: false })))).toBe("stressful_unchanged");
  });

  it("refuses a task that isn't open", () => {
    let s = replay([created, interview(), once("o", T0, T0 + DAY)]);
    s = applyEvent(s, complete("o", T0 + H));
    expect(code(() => applyEvent(s, ev("MainStressfulSet", T0 + 2 * H, { taskId: "o", stressful: true })))).toBe("task_not_open");
  });
});

describe("Dec 12 notes: descriptions (ruling 246)", () => {
  const MIN = 60_000;
  const withQuest = () => replay([created, interview(), quest("q", T0, T0 + 10 * DAY, [["a", "mid", "session"], ["b", "mid", "session"]])]);

  it("edits or clears a description added later within the hour, then locks it", () => {
    let s = withQuest();
    s = applyEvent(s, ev("MainDescriptionAdded", T0 + H, { item: "quest", itemId: "q", description: "wrong" }));
    s = applyEvent(s, ev("MainDescriptionEdited", T0 + H + 30 * MIN, { item: "quest", itemId: "q", description: "right" }));
    expect(s.main.quests.q!.description).toBe("right");
    expect(code(() => applyEvent(s, ev("MainDescriptionEdited", T0 + 2 * H + MIN, { item: "quest", itemId: "q", description: "late" })))).toBe("description_locked");
    // Cleared within the hour, it can be added again later, as if left empty.
    s = applyEvent(s, ev("MainDescriptionEdited", T0 + 2 * H, { item: "quest", itemId: "q", description: null }));
    expect(s.main.quests.q!.description).toBeNull();
    s = applyEvent(s, ev("MainDescriptionAdded", T0 + 3 * DAY, { item: "quest", itemId: "q", description: "again" }));
    expect(s.main.quests.q!.description).toBe("again");
  });

  it("never edits a description written at creation", () => {
    const s = replay([created, interview(), ev("MainTaskDefined", T0, { taskId: "t", name: "t", difficulty: "mid", effort: "session", description: "at creation", schedule: { kind: "once", deadline: T0 + DAY } })]);
    expect(code(() => applyEvent(s, ev("MainDescriptionEdited", T0 + MIN, { item: "task", itemId: "t", description: "x" })))).toBe("description_locked");
  });

  it("corrects one locked description per journey, in the integrity log", () => {
    let s = withQuest();
    s = applyEvent(s, ev("MainDescriptionAdded", T0 + H, { item: "quest", itemId: "q", description: "a member's text" }));
    expect(code(() => applyEvent(s, ev("MainDescriptionCorrected", T0 + DAY, { item: "task", itemId: "a", description: "x" })))).toBe("no_description");
    s = applyEvent(s, ev("MainDescriptionCorrected", T0 + DAY, { item: "quest", itemId: "q", description: "the quest's own text" }));
    expect(s.main.quests.q!.description).toBe("the quest's own text");
    expect(ruleFlags(s).map((f) => [f.code, f.id, f.detail])).toEqual([["description_corrected", "q", "quest"]]);
    expect(descriptionCorrectionsLeft(s, RULES_V1)).toBe(0);
    expect(code(() => applyEvent(s, ev("MainDescriptionCorrected", T0 + 2 * DAY, { item: "quest", itemId: "q", description: "y" })))).toBe("correction_used");
  });
});
