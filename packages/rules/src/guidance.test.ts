import { describe, expect, it } from "vitest";
import { OATH_TEXT, type GameEvent } from "@cultivation/schema";
import { RULES_V1 as RULES, advanceTo, guidanceSituations, type CultivatorState } from "./index.js";
import { noWear, strictReplay } from "./test-support.js";

const RULES_V1 = noWear(RULES);
const T0 = Date.UTC(2026, 10, 2, 3);
const H = 60 * 60 * 1000;
let seq = 0;
const ev = <T extends GameEvent["type"]>(type: T, at: number, rest: Omit<Extract<GameEvent, { type: T }>, "id" | "userId" | "at" | "type">) =>
  ({ id: `g${++seq}`, userId: "u1", at, type, ...rest }) as unknown as GameEvent;

const created = ev("CultivatorCreated", T0, { name: "Test", tzOffsetMinutes: -180, oath: OATH_TEXT });
const toFoundation = Array.from({ length: 4 }, (_, k) => ev("RealmOverride", T0 + k + 1, {}));
const demon = (at: number) => ev("HeartDemonCreated", at, { demonId: "d1", name: "Doomscrolling", positiveTasks: [{ taskId: "p1", name: "Journal" }], negativeTasks: [] });
const kinds = (s: CultivatorState) => guidanceSituations(s, RULES_V1).map((g) => g.kind);
const at = (events: GameEvent[], to: number) => advanceTo(strictReplay(events, RULES_V1), to, RULES_V1);

describe("Cultivator Guidance (ruling 229)", () => {
  it("a new cultivator: no demon, no tasks, paths undecided, in that order", () => {
    expect(kinds(at([created], T0 + H))).toEqual(["no_demon", "no_tasks", "paths_undecided"]);
  });

  it("from Foundation, no tribulations asks for the next ones; a near one comes first", () => {
    const base = [created, ...toFoundation, demon(T0 + 10)];
    expect(kinds(at(base, T0 + H))).toEqual(["no_tribulations", "no_tasks"]);
    const declared = [...base, ev("TribulationDeclared", T0 + 20, { tribulationId: "t1", title: "Pass the exam", criteria: "80 or more", deadline: T0 + 5 * 24 * H })];
    // Its completion would raise Foundation to mid (ruling 240).
    expect(kinds(at(declared, T0 + H))).toEqual(["step_ahead", "no_tasks"]);
    const near = guidanceSituations(at(declared, T0 + 3 * 24 * H), RULES_V1);
    expect(near[0]).toMatchObject({ kind: "tribulation_near", title: "Pass the exam" });
  });

  it("a demon near the 70% line is named", () => {
    // Nothing logged for weeks: the demon grows past 65 HP (1 HP a day after 3 days of grace).
    const s = at([created, ...toFoundation, demon(T0 + 10)], T0 + 20 * 24 * H);
    const g = guidanceSituations(s, RULES_V1).find((x) => x.kind === "demon_rising");
    expect(g).toMatchObject({ name: "Doomscrolling", defeated: false });
  });

  it("a timed task today is listed, earliest first, and nothing for tomorrow's", () => {
    const deadline = T0 + 21 * H; // 18:00 local on day 0
    const events = [
      created,
      ...toFoundation,
      demon(T0 + 10),
      ev("MainTaskDefined", T0 + 20, { taskId: "a", name: "Call the bank", difficulty: "mid", effort: "quick", schedule: { kind: "once", deadline }, time: { minutes: 17 * 60 } }),
      ev("MainTaskDefined", T0 + 21, { taskId: "b", name: "Email", difficulty: "mid", effort: "quick", schedule: { kind: "once", deadline: deadline + 24 * H }, time: { minutes: 9 * 60 } }),
    ];
    const g = guidanceSituations(at(events, T0 + H), RULES_V1);
    expect(g.filter((x) => x.kind === "timed_task").map((x) => (x.kind === "timed_task" ? x.name : ""))).toEqual(["Call the bank"]);
    expect(g.map((x) => x.kind)).not.toContain("no_tasks");
  });

  it("a realm's missing disciplines come before anything else (rulings 241, 242)", () => {
    const climb = Array.from({ length: 13 }, (_, k) => ev("RealmOverride", T0 + k + 1, { class: "monk", studied: ["Biology"] }));
    const spirit = at([created, ...climb, demon(T0 + 20)], T0 + H);
    expect(spirit.main.realm).toBe("spirit_realm");
    expect(kinds(spirit)).not.toContain("discipline_missing");
    // A log from before ruling 242 entered Spirit Realm by override with nothing named.
    const legacy = structuredClone(spirit);
    legacy.progress.studied = [];
    expect(guidanceSituations(legacy, RULES_V1)[0]).toEqual({ kind: "discipline_missing", which: "studied" });
  });
});
