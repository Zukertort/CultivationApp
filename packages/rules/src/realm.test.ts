import { describe, expect, it } from "vitest";
import { OATH_TEXT, REPENT_OATH, TRIBULATION_OATH, type GameEvent, CLOSED_DOOR_OATH } from "@cultivation/schema";
import {
  DAY,
  REALM_TRIBULATION_PURPOSE,
  RuleViolation,
  advanceTo,
  applyEvent,
  awaitingCompletion,
  breakthroughRollOutcome,
  stepAhead,
  hallOfFame,
  classBonus,
  classDropChance,
  conqueredTribulations,
  failureQiLoss,
  foundationPasses,
  pendingBreakthroughRolls,
  pendingTribulationRolls,
  nextStep,
  realmStatus,
  tribulationAddPrice,
  tribulationDeletePrice,
  tribulationEditPrice,
  type CultivatorState,
  legendaryItems,
} from "./index.js";
import { strictReplay as replay, OVERRIDE_DISCIPLINES } from "./test-support.js";

// Day 0 = Monday 2026-11-02 00:00 in Buenos Aires (UTC-3).
const T0 = Date.UTC(2026, 10, 2, 3);
const H = 60 * 60 * 1000;
let seq = 0;
const ev = <T extends GameEvent["type"]>(type: T, at: number, rest: Omit<Extract<GameEvent, { type: T }>, "id" | "userId" | "at" | "type">) =>
  ({ id: `r${++seq}`, userId: "u1", at, type, ...rest }) as unknown as GameEvent;

const created = ev("CultivatorCreated", T0, { name: "Ricardo", tzOffsetMinutes: -180, oath: OATH_TEXT });
const interview = ev("InterviewAnswered", T0, { interests: { main: "Mathematics", body: "BJJ", soul: "Calm" } });
const decide = (path: "main" | "body" | "soul", choice: string, at = T0 + H) => ev("AreaDecided", at, { path, choice });
/** Overrides from Qi Condensation early: 4 reach Foundation, 8 Core Formation, 12 Nascent Soul, 13 Spirit Realm. */
const overrides = (n: number) => Array.from({ length: n }, (_, i) => ev("RealmOverride", T0 + i + 1, { class: "monk", ...OVERRIDE_DISCIPLINES }));
/** A neutral event that lets progression catch up after the test changes balances. */
const poke = (at: number) => ev("BodyActivityDefined", at, { activityId: `poke${++seq}`, name: `Poke ${seq}`, kind: "exercise" });
const declare = (id: string, at: number, days = 30) => ev("TribulationDeclared", at, { tribulationId: id, title: id, criteria: `Pass ${id}`, deadline: at + days * DAY });
const claim = (id: string, at: number, evidence = false, drop?: "gain_potion") =>
  ev("TribulationClaimed", at, {
    tribulationId: id,
    oath: TRIBULATION_OATH,
    llmReview: "skipped",
    ...(evidence ? { evidence: [{ kind: "link", ref: "https://example.com/proof" }] } : {}),
    ...(drop ? { drop } : {}),
  });
const complete = (id: string, at: number) => ev("TribulationCompleted", at, { tribulationId: id });
/** Claimed and completed (ruling 169): what counts toward levels, the Core Formation share and the transcendence. */
const pass = (id: string, at: number): GameEvent[] => [claim(id, at), complete(id, at)];
const del = (id: string, at: number) => ev("TribulationDeleted", at, { tribulationId: id });
const formCore = (at: number, choice = "Mathematics") => ev("CoreFormed", at, { choice, class: "monk" });
const lock = (at: number) => ev("NascentSoulLocked", at, {});
const repent = (at: number, faked: string[]) => ev("Repented", at, { oath: REPENT_OATH, faked });
const reschedule = (id: string, at: number, days = 100) => ev("TribulationRescheduled", at, { tribulationId: id, deadline: at + days * DAY });

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof RuleViolation) return e.code;
    throw e;
  }
  return undefined;
}

const apply = (s: CultivatorState, ...events: GameEvent[]) => events.reduce((acc, e) => applyEvent(acc, e), s);
/** Sets the Qi balance (and enough gold for any deletion). */
const withQi = (s: CultivatorState, qi: number): CultivatorState => ({ ...s, qi, gold: Math.max(s.gold, 1000) });
const where = (s: CultivatorState) => [s.main.realm, s.progress.level];
const flags = (s: CultivatorState, code: string) => s.main.flags.filter((f) => f.code === code);

describe("Qi Condensation (rulings 75, 87, 88)", () => {
  it("raises a level per area decided, then breaks through for no Qi once the cultivator locks all three (ruling 133)", () => {
    expect(code(() => replay([created, decide("main", "Mathematics")]))).toBe("interview_first");
    let s = replay([created, interview, decide("main", "Mathematics")]);
    expect(where(s)).toEqual(["qi_condensation", "mid"]);
    expect(code(() => applyEvent(s, ev("AreasLocked", T0 + 2 * H, {})))).toBe("areas_undecided");
    s = apply(s, decide("body", "BJJ"), decide("soul", "Meditation"));
    expect(where(s)).toEqual(["qi_condensation", "great_circle"]); // "decide later" stays here until the lock
    expect(realmStatus(s).next).toMatchObject({ kind: "breakthrough", ready: false, missing: "lock_areas" });
    s = apply(s, ev("AreasLocked", T0 + 2 * H, {}));
    expect(where(s)).toEqual(["foundation_establishment", "early"]);
    expect(s.qi).toBe(0);
    expect(s.progress.steps.map((x) => x.kind)).toEqual(["level", "level", "level", "breakthrough"]);
    expect(code(() => applyEvent(s, ev("AreasLocked", T0 + 3 * H, {})))).toBe("not_qi_condensation");
  });

  it("pays Main gold but no Qi in Qi Condensation; other Qi sources still pay (ruling 134)", () => {
    const task = (id: string, at: number) =>
      ev("MainTaskDefined", at, { taskId: id, name: id, difficulty: "mid", effort: "session", schedule: { kind: "once", deadline: at + 5 * DAY } });
    const done = (id: string, at: number) => ev("MainTaskCompleted", at, { taskId: id });
    const qc = replay([created, interview, task("a", T0 + H), done("a", T0 + 2 * H)]);
    expect(qc.qi).toBe(0);
    expect(qc.gold).toBeGreaterThan(0);
    expect(qc.main.tasks.a!.paidBaseQi).toBe(0); // so a quest straddling the breakthrough pays no bonus on it later
    const fe = apply(foundation(), task("b", T0 + 3 * H), done("b", T0 + 4 * H));
    expect(fe.qi).toBeGreaterThan(0);
    // Lion petting still pays Qi in Qi Condensation.
    const lion = { ...qc, companion: { ...qc.companion, tier: "lion" as const, food: 4000 } };
    expect(apply(lion, ev("CompanionPetted", T0 + 3 * H, {})).qi).toBeGreaterThan(0);
  });

  it("changes areas for free until the breakthrough, and rejects a change that changes nothing", () => {
    const s = replay([created, interview, decide("body", "BJJ"), decide("body", "Judo", T0 + 2 * H), decide("main", "Mathematics", T0 + 2 * H), decide("main", "Physics", T0 + 3 * H)]);
    expect(s.qi).toBe(0);
    expect(s.progress.areas).toEqual({ main: "Physics", body: "Judo", soul: null });
    expect(where(s)).toEqual(["qi_condensation", "late"]); // a change isn't a new decision
    expect(code(() => applyEvent(s, decide("body", "Judo", T0 + 4 * H)))).toBe("area_unchanged");
  });

  it("has no tribulations: declaring one is rejected, and each realm states its tribulations' purpose with examples", () => {
    expect(code(() => replay([created, interview, declare("a", T0 + H)]))).toBe("no_tribulations_here");
    expect(REALM_TRIBULATION_PURPOSE.qi_condensation.purpose).toMatch(/choosing the three areas|choosing your three areas/);
    expect(REALM_TRIBULATION_PURPOSE.core_formation.good).toContain("Earning a credential");
    expect(REALM_TRIBULATION_PURPOSE.nascent_soul.bad[0]).toMatch(/Core Formation/);
  });
});

/** In early Foundation with the three areas decided, 0 Qi left. */
function foundation(): CultivatorState {
  const s = replay([created, interview, decide("main", "Mathematics"), decide("body", "BJJ"), decide("soul", "Calm")]);
  return apply(withQi(s, 0), ev("AreasLocked", T0 + 2 * H, {}));
}

describe("after Qi Condensation, area changes cost Qi (ruling 88)", () => {
  it("charges 30 Qi to change Body or Soul, and rejects a change it can't afford", () => {
    const s = withQi(foundation(), 40);
    expect(apply(s, decide("body", "Judo", T0 + 3 * H)).qi).toBe(10);
    expect(code(() => applyEvent(withQi(s, 29), decide("soul", "Stoicism", T0 + 3 * H)))).toBe("insufficient_qi");
  });
});

describe("Foundation Establishment (rulings 74, 76, 90, 98)", () => {
  it("counts Foundation tribulations in completion order; a claim waits until completed for 350 Qi from the balance (ruling 169)", () => {
    let s = apply(foundation(), declare("a", T0 + 3 * H), declare("b", T0 + 3 * H), declare("c", T0 + 3 * H), claim("b", T0 + DAY));
    expect(where(s)).toEqual(["foundation_establishment", "early"]);
    expect(realmStatus(s)).toMatchObject({ next: { kind: "level", ready: false }, tribulations: { passed: 0, total: 3, awaiting: 1 } });
    expect(awaitingCompletion(s)).toMatchObject([{ tribulationId: "b", cost: 350, ready: false }]);
    expect(code(() => applyEvent(s, complete("b", T0 + DAY + H)))).toBe("insufficient_qi");
    // Debt can't pay: only the balance does.
    const owing = { ...s, main: { ...s.main, debt: { qi: 40, gold: 0 } } };
    expect(code(() => applyEvent(owing, complete("b", T0 + DAY + H)))).toBe("insufficient_qi");
    // Awaiting, it is never a failure and can't be edited.
    expect(advanceTo(s, T0 + 40 * DAY).tribulations.items.b!.status).toBe("passed");
    expect(code(() => applyEvent(s, ev("TribulationEdited", T0 + DAY + H, { tribulationId: "b", criteria: "Easier" })))).toBe("tribulation_passed");
    // The order of completion is the order that counts.
    s = apply(withQi(s, 800), claim("a", T0 + 2 * DAY), complete("a", T0 + 2 * DAY + H), complete("b", T0 + 2 * DAY + 2 * H));
    expect(where(s)).toEqual(["foundation_establishment", "late"]);
    expect(s.qi).toBe(100);
    expect(foundationPasses(s).map((t) => t.title)).toEqual(["a", "b"]);
    expect(code(() => applyEvent(s, complete("a", T0 + 3 * DAY)))).toBe("already_completed");
    s = apply(withQi(s, 350), ...pass("c", T0 + 3 * DAY));
    expect(where(s)).toEqual(["foundation_establishment", "great_circle"]);
    expect(realmStatus(s).next).toMatchObject({ kind: "breakthrough", ready: false, missing: "choice" });
  });

  it("blocks completing while dead: it is a purchase (ruling 164)", () => {
    let s = apply(withQi(foundation(), 1000), declare("a", T0 + 3 * H), claim("a", T0 + DAY));
    s = { ...s, progress: { ...s.progress, diedAt: T0 + DAY } };
    expect(awaitingCompletion(s)[0]!.ready).toBe(false);
    expect(code(() => applyEvent(s, complete("a", T0 + DAY + H)))).toBe("dead");
  });

  it("has no cap: a fourth tribulation can be declared and passed, and earns its item roll", () => {
    let s = foundation();
    for (const id of ["a", "b", "c", "d", "e"]) s = apply(s, declare(id, T0 + 3 * H));
    s = withQi(apply(s, del("e", T0 + 4 * H)), 2000);
    expect(realmStatus(s).tribulations).toEqual({ passed: 0, total: 3, awaiting: 0 }); // a deleted one never counts
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + 8 * DAY), ...pass("c", T0 + 15 * DAY));
    expect(where(s)).toEqual(["foundation_establishment", "great_circle"]);
    expect(s.tribulations.items.d!.status).toBe("open"); // not closed at the third pass
    s = apply(s, declare("f", T0 + 16 * DAY), ...pass("d", T0 + 22 * DAY));
    expect(pendingTribulationRolls(s).map((r) => r.tribulationId)).toEqual(["a", "b", "c", "d"]);
    // Leaving Foundation closes what is still open, at no cost and in the integrity log.
    s = apply(s, formCore(T0 + 23 * DAY));
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(s.tribulations.items.f).toMatchObject({ status: "closed", closedAt: T0 + 23 * DAY });
    expect(flags(s, "tribulation_closed")).toEqual([{ at: T0 + 23 * DAY, code: "tribulation_closed", id: "f", detail: "breakthrough" }]);
    expect(s.progress.steps.at(-1)!.tribulations).toEqual(["a", "b", "c", "d"]); // every pass goes to the hall of fame
  });

  it("lets the evidence pay a Foundation claim's completion at once, exactly, for every Foundation tribulation, and logs it (rulings 76, 169)", () => {
    let s = foundation();
    for (const id of ["a", "b", "c", "d"]) s = apply(s, declare(id, T0 + 3 * H));
    s = apply(s, claim("a", T0 + 4 * H, true), claim("b", T0 + 5 * H, true), claim("c", T0 + 6 * H, true));
    expect(where(s)).toEqual(["foundation_establishment", "great_circle"]);
    expect(flags(s, "fast_track_claim").map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(s.tribulations.items.a).toMatchObject({ completedBy: "evidence", completedAt: T0 + 4 * H });
    // Beyond the first three too; no Qi is taken, and none is added.
    s = apply(s, claim("d", T0 + 7 * H, true));
    expect(s.tribulations.items.d).toMatchObject({ completedBy: "evidence" });
    s = apply(s, formCore(T0 + 8 * H));
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(s.qi).toBe(0);
  });

  it("forms a core only at the end of Foundation, picking the core discipline for free, and breaks through at once: no threshold (ruling 169)", () => {
    let s = foundation();
    for (const id of ["a", "b", "c"]) s = apply(s, declare(id, T0 + 3 * H));
    expect(code(() => applyEvent(s, formCore(T0 + 4 * H)))).toBe("not_end_of_foundation");
    s = apply(withQi(s, 3 * 350), ...pass("a", T0 + DAY), ...pass("b", T0 + DAY + H), ...pass("c", T0 + DAY + 2 * H));
    expect(s.qi).toBe(0); // 3 x 350 for the completions; the pick is free
    s = apply(s, formCore(T0 + 2 * DAY, "Physics"));
    expect(s.progress.areas.main).toBe("Physics");
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(code(() => applyEvent(s, formCore(T0 + 2 * DAY + H)))).toBe("not_end_of_foundation");
  });

  it("charges 125 Qi for a Main change mid-Foundation, with no restart and no tribulation removed", () => {
    let s = foundation();
    for (const id of ["a", "b", "c"]) s = apply(s, declare(id, T0 + 3 * H));
    s = apply(s, claim("a", T0 + DAY, true));
    expect(code(() => applyEvent(s, decide("main", "Physics", T0 + 2 * DAY)))).toBe("insufficient_qi");
    s = apply(withQi(s, 125), decide("main", "Physics", T0 + 2 * DAY));
    expect(s.qi).toBe(0);
    expect(where(s)).toEqual(["foundation_establishment", "mid"]);
    s = apply(s, claim("b", T0 + 3 * DAY, true));
    expect(realmStatus(s).tribulations).toEqual({ passed: 2, total: 3, awaiting: 0 }); // Foundation spans fields
  });
});

describe("Core Formation (rulings 78, 85, 91)", () => {
  const core = () => withQi(replay([created, interview, ...overrides(8)]), 5000);

  it("counts the completed share once the set holds 5, levels at 30/60/90%, 100% breaks through; each completion 700 Qi (ruling 169)", () => {
    let s = core();
    for (const id of ["a", "b", "c", "d"]) s = apply(s, declare(id, T0 + H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + DAY + H));
    expect(where(s)).toEqual(["core_formation", "early"]); // 2 of 4, but the set is below 5
    s = apply(s, declare("e", T0 + 2 * DAY));
    expect(where(s)).toEqual(["core_formation", "mid"]); // 2 of 5 = 40%
    s = apply(s, claim("c", T0 + 3 * DAY));
    expect(where(s)).toEqual(["core_formation", "mid"]); // claimed, not completed: still 40%
    s = apply(s, complete("c", T0 + 3 * DAY + H));
    expect(where(s)).toEqual(["core_formation", "late"]); // 60%
    s = apply(s, ...pass("d", T0 + 4 * DAY));
    expect(where(s)).toEqual(["core_formation", "late"]); // 80%
    s = apply(s, ...pass("e", T0 + 5 * DAY));
    expect(where(s)).toEqual(["nascent_soul", null]); // 100%: great circle, then the breakthrough
    expect(s.qi).toBe(5000 - 5 * 700);
  });

  it("never demotes when a tribulation is added, and drops deleted ones from the set", () => {
    let s = core();
    for (const id of ["a", "b", "c", "d", "e"]) s = apply(s, declare(id, T0 + H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + DAY + H));
    expect(where(s)).toEqual(["core_formation", "mid"]);
    for (const id of ["f", "g", "h", "i", "j"]) s = apply(s, declare(id, T0 + 2 * DAY));
    expect(where(s)).toEqual(["core_formation", "mid"]); // 2 of 10 = 20%, still mid
    s = apply(s, ...["f", "g", "h", "i", "j"].map((id, k) => del(id, T0 + 3 * DAY + k)));
    expect(realmStatus(s).tribulations).toEqual({ passed: 2, total: 5, awaiting: 0 });
  });

  it("charges 550 Qi (275 times the factor 2) to change the core discipline, closing the old tribulations at no cost and no refund, back to early Core Formation", () => {
    let s = apply(core(), decide("main", "Mathematics", T0 + H));
    for (const id of ["a", "b", "c", "d", "e"]) s = apply(s, declare(id, T0 + 2 * H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + DAY + H));
    expect(where(s)).toEqual(["core_formation", "mid"]);
    const qi = s.qi;
    s = apply(s, decide("main", "Physics", T0 + 2 * DAY));
    expect(s.qi).toBe(qi - 550);
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(realmStatus(s).tribulations).toEqual({ passed: 0, total: 0, awaiting: 0 });
    expect(s.tribulations.items.a).toMatchObject({ status: "passed", closedAt: T0 + 2 * DAY }); // in the record
    expect(s.tribulations.items.c).toMatchObject({ status: "closed", closedAt: T0 + 2 * DAY });
    expect(flags(s, "tribulation_closed").map((f) => [f.id, f.detail])).toEqual(["a", "b", "c", "d", "e"].map((id) => [id, "discipline_change"]));
    expect(code(() => applyEvent(s, claim("c", T0 + 3 * DAY)))).toBe("tribulation_closed");
  });

  it("closes a realm's open tribulations when it is left, even by an override", () => {
    const s = apply(foundation(), declare("a", T0 + 3 * H), ...Array.from({ length: 4 }, (_, i) => ev("RealmOverride", T0 + 4 * H + i, { class: "monk" })));
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(s.tribulations.items.a).toMatchObject({ status: "closed" });
  });
});

describe("Nascent Soul (rulings 79, 95)", () => {
  const nascent = () => withQi(replay([created, interview, ...overrides(12)]), 5000);

  it("defines the set freely until the lock, rejects claims before it, accepts additions after it, then transcends when all are completed (1,400 Qi each)", () => {
    let s = nascent();
    expect(code(() => applyEvent(s, lock(T0 + H)))).toBe("empty_set");
    s = apply(s, declare("a", T0 + H, 200), declare("b", T0 + H, 200), declare("c", T0 + H, 200));
    expect(code(() => applyEvent(s, claim("a", T0 + 2 * H)))).toBe("not_locked");
    // Before the lock, edits and deletions are free, and still logged.
    expect(tribulationEditPrice(s, "a", T0 + 5 * H)).toMatchObject({ qi: 0, kind: "unlocked" });
    s = apply(s, ev("TribulationEdited", T0 + 5 * H, { tribulationId: "a", criteria: "Better criteria" }), del("c", T0 + 6 * H));
    expect([s.qi, s.gold]).toEqual([5000, 1000]);
    expect(flags(s, "tribulation_deleted")).toEqual([{ at: T0 + 6 * H, code: "tribulation_deleted", id: "c", detail: "unlocked" }]);
    s = apply(s, lock(T0 + DAY));
    expect(s.progress.lockedAt).toBe(T0 + DAY);
    expect(code(() => applyEvent(s, lock(T0 + DAY + H)))).toBe("already_locked");
    expect(tribulationEditPrice(s, "a", T0 + 2 * DAY).kind).toBe("early"); // normal fees after the lock
    s = apply(s, declare("late", T0 + 2 * DAY, 200), ...pass("a", T0 + 3 * DAY), ...pass("b", T0 + 4 * DAY));
    expect(realmStatus(s).tribulations).toEqual({ passed: 2, total: 3, awaiting: 0 }); // an addition after the lock joins the set
    s = apply(s, ...pass("late", T0 + 5 * DAY));
    expect(where(s)).toEqual(["spirit_realm", null]);
    expect(s.qi).toBe(5000 - 3 * 1400);
    // Spirit Realm's tribulations wait for a studied discipline (ruling 201).
    expect(code(() => applyEvent(s, declare("x", T0 + 6 * DAY)))).toBe("name_disciplines_first");
  });

  it("closes the explicit lock after 90 days and locks what is declared at the next midnight", () => {
    const s = apply(nascent(), declare("a", T0 + H, 300));
    const entered = s.progress.enteredAt;
    expect(code(() => applyEvent(s, lock(entered + 90 * DAY + H)))).toBe("lock_window_closed");
    expect(advanceTo(s, T0 + 91 * DAY).progress.lockedAt).toBe(T0 + 91 * DAY);
    // With nothing declared at the window's end, the window starts again.
    const empty = advanceTo(nascent(), T0 + 91 * DAY);
    expect(empty.progress.lockedAt).toBeNull();
    expect(empty.progress.enteredAt).toBe(T0 + 91 * DAY);
  });

  it("deletes from the locked set at the failure loss plus 2%, and never transcends with no completed tribulation", () => {
    let s = apply(nascent(), declare("a", T0 + H, 200), declare("hard", T0 + H, 200), lock(T0 + DAY), claim("a", T0 + 2 * DAY));
    // Loss: the 3,950 above 75% of 1,400 (Nascent Soul's cost; rulings 80, 170), plus 2%; gold: 45 plus 2%.
    expect(tribulationDeletePrice(s, "hard", T0 + 3 * DAY)).toEqual({ qi: 3950 * 1.02, gold: 45 * 1.02, kind: "open" });
    s = apply(s, del("hard", T0 + 3 * DAY));
    expect(s.qi).toBeCloseTo(5000 - 3950 * 1.02, 9);
    // "a" is claimed but not completed, so the set isn't done; it is ready to complete once the balance covers 1,400.
    expect(realmStatus(s)).toMatchObject({ next: { ready: false }, tribulations: { passed: 0, total: 1, awaiting: 1 } });
    expect(awaitingCompletion(withQi(s, 1400))[0]).toMatchObject({ tribulationId: "a", cost: 1400, ready: true });
    const emptied = apply(nascent(), declare("x", T0 + H, 200), declare("y", T0 + H, 200), lock(T0 + DAY), del("x", T0 + 2 * DAY), del("y", T0 + 2 * DAY + H));
    expect(emptied.qi).toBeGreaterThanOrEqual(0); // floored like a failure, never rejected
    expect(realmStatus(emptied)).toMatchObject({ realm: "nascent_soul", next: { ready: false }, tribulations: { passed: 0, total: 0, awaiting: 0 } });
  });

  it("closes the set on a discipline change, back to early Core Formation", () => {
    let s = withQi(replay([created, interview, decide("main", "Mathematics", T0), ...overrides(11)]), 5000);
    expect(where(s)).toEqual(["nascent_soul", null]);
    s = apply(s, declare("a", T0 + H, 200), lock(T0 + DAY), decide("main", "Physics", T0 + 2 * DAY));
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(s.progress.lockedAt).toBeNull();
    expect(s.tribulations.items.a!.status).toBe("closed");
  });
});

/** Core Formation by override, a set of five passed and completed for real (5 x 700 Qi): Nascent Soul with Qi to spare. */
function honestNascent(qi = 5000): CultivatorState {
  let s = withQi(replay([created, interview, ...overrides(8)]), qi);
  const set = ["a", "b", "c", "d", "e"];
  for (const id of set) s = apply(s, declare(id, T0 + H, 300));
  return apply(s, ...set.flatMap((id, k) => pass(id, T0 + (1 + k) * DAY)));
}

describe("repent (rulings 101-107)", () => {
  it("is available only from Nascent Soul upward, for passed tribulations of the previous realm", () => {
    const core = withQi(replay([created, interview, ...overrides(8)]), 0);
    expect(code(() => applyEvent(core, repent(T0 + H, [])))).toBe("repent_not_available");
    const s = honestNascent();
    expect(code(() => applyEvent(s, repent(T0 + 6 * DAY, [])))).toBe("repent_needs_tribulations"); // entered by a breakthrough
    expect(code(() => applyEvent(s, repent(T0 + 6 * DAY, ["zzz"])))).toBe("not_repentable");
  });

  it("fails the faked ones at no cost, drops to the level the rest reach, closes the realm left, and undoes the breakthrough's rolls", () => {
    let s = honestNascent();
    expect(where(s)).toEqual(["nascent_soul", null]);
    const nsStep = s.progress.steps.at(-1)!.step;
    s = apply(s, ev("BreakthroughRolled", T0 + 5 * DAY + H, { step: nsStep, item: "legendary" }));
    expect(legendaryItems(s).length).toBe(1);
    s = apply(s, declare("n1", T0 + 6 * DAY, 200));
    const qi = s.qi;
    s = apply(s, repent(T0 + 7 * DAY, ["c"]));
    expect(where(s)).toEqual(["core_formation", "late"]); // 4 of 5 = 80%
    expect(s.qi).toBe(qi); // no refund of the completion, and the first repent costs nothing else
    expect(s.tribulations.items.c).toMatchObject({ status: "failed", failedAt: T0 + 7 * DAY, due: null, completedAt: null });
    expect(s.tribulations.items.n1).toMatchObject({ status: "closed" });
    expect(s.progress.lockedAt).toBeNull();
    expect(legendaryItems(s).length).toBe(0); // the undone breakthrough's legendary item
    expect(conqueredTribulations(s)).toEqual([]); // the repented breakthrough leaves the hall of fame
    expect(s.main.flags.slice(-3).map((f) => [f.code, f.id, f.detail])).toEqual([
      ["tribulation_faked", "c", undefined],
      ["tribulation_closed", "n1", "repent"],
      ["repented", "nascent_soul", "1"],
    ]);
    expect(s.progress.noRoll).toEqual(["core_formation:great_circle", "nascent_soul:-"]);
    // Passed again for real: the same milestones are reached with no new legendary roll.
    const before = pendingBreakthroughRolls(s).length;
    // Passing again means completing again: 700 more (ruling 170).
    const paid = s.tribulations.completionQi;
    s = apply(s, reschedule("c", T0 + 8 * DAY), ...pass("c", T0 + 9 * DAY));
    expect(s.tribulations.completionQi).toBe(paid + 700);
    expect(where(s)).toEqual(["nascent_soul", null]);
    expect(pendingBreakthroughRolls(s)).toHaveLength(before);
    expect(conqueredTribulations(s).map((t) => t.tribulationId)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("returns from Spirit Realm to Nascent Soul with the lock kept", () => {
    let s = withQi(replay([created, interview, ...overrides(12)]), 5000);
    s = apply(s, declare("n1", T0 + H, 200), declare("n2", T0 + H, 200), lock(T0 + DAY), ...pass("n1", T0 + 2 * DAY), ...pass("n2", T0 + 3 * DAY));
    expect(where(s)).toEqual(["spirit_realm", null]);
    s = apply(s, repent(T0 + 4 * DAY, ["n2"]));
    expect(where(s)).toEqual(["nascent_soul", null]);
    expect(s.progress.lockedAt).toBe(T0 + DAY);
    expect(realmStatus(s).tribulations).toEqual({ passed: 1, total: 2, awaiting: 0 });
    s = apply(s, reschedule("n2", T0 + 5 * DAY), ...pass("n2", T0 + 6 * DAY));
    expect(where(s)).toEqual(["spirit_realm", null]);
    expect(s.progress.repents).toEqual({ spirit_realm: 1 });
  });

  it("repents an override with no tribulations to mark, recalculating the level from what is passed", () => {
    const s = apply(withQi(replay([created, interview, ...overrides(12)]), 0), repent(T0 + H, []));
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(s.progress.noRoll).toEqual([]); // overrides never rolled, so an honest climb still does
  });

  it("escalates per realm: an item, then two and a quarter of the gold, then everything but a third of Qi, then death", () => {
    let s = honestNascent(100_000);
    s = { ...s, inventory: { ...s.inventory, gainPotions: 3, legendaryPotions: 1, scales: 1 } };
    const items = () => s.inventory.gainPotions + s.inventory.legendaryPotions + s.inventory.scales + legendaryItems(s).length;
    /** Repent at Nascent Soul, then pass the faked one again and break back through; returns the balances just before and after the repent. */
    const cycle = (k: number) => {
      const at = T0 + (10 + 2 * k) * DAY;
      s = advanceTo(s, at);
      const before = { qi: s.qi, gold: s.gold, items: items() };
      s = apply(s, repent(at, ["e"]));
      const after = { qi: s.qi, gold: s.gold, items: items() };
      // Dead after the fifth: nothing can be bought, a completion included (ruling 164).
      s = apply(s, reschedule("e", at + H), ...(s.progress.diedAt === null ? pass("e", at + 2 * H) : [claim("e", at + 2 * H)]));
      return { before, after };
    };
    const first = cycle(1);
    expect(first.after).toEqual(first.before);
    expect(cycle(2).after.items).toBe(4); // a gain potion first: least valuable first
    const third = cycle(3);
    expect(third.after.items).toBe(2);
    expect(third.after.gold).toBeCloseTo(third.before.gold * 0.75, 6);
    const fourth = cycle(4);
    expect(fourth.after.items).toBe(0);
    expect(fourth.after.gold).toBeCloseTo(fourth.before.gold * 0.5, 6);
    expect(fourth.after.qi).toBeCloseTo(fourth.before.qi * 0.7, 6);
    expect(flags(s, "repent_cycling").map((f) => f.detail)).toEqual(["4"]);
    expect(cycle(5).after).toEqual({ qi: 0, gold: 0, items: 0 });
    expect(realmStatus(s).dead).toBe(true);
    expect(flags(s, "died")).toHaveLength(1);
  });
});

describe("death and revival (ruling 106)", () => {
  const task = (id: string, at: number) =>
    ev("MainTaskDefined", at, { taskId: id, name: id, difficulty: "mid", effort: "session", schedule: { kind: "once", deadline: at + 5 * DAY } });
  const done = (id: string, at: number) => ev("MainTaskCompleted", at, { taskId: id });
  const quest = (id: string, at: number, effort: "session" | "project") =>
    ev("MainQuestDefined", at, {
      questId: id,
      name: id,
      deadline: at + 60 * DAY,
      tasks: [
        { taskId: `${id}1`, name: `${id}1`, difficulty: "mid", effort },
        { taskId: `${id}2`, name: `${id}2`, difficulty: "mid", effort },
      ],
    });

  it("logs everything but pays nothing until a quest of at least a week of work, defined after death, is completed", () => {
    const alive = replay([created, interview, task("t1", T0 + H)]);
    expect(apply(alive, done("t1", T0 + 2 * H)).gold).toBeGreaterThan(0); // Qi Condensation pays Main gold only (ruling 134)
    const dead: CultivatorState = { ...alive, progress: { ...alive.progress, diedAt: T0 + H } };
    let s = apply(dead, done("t1", T0 + 2 * H));
    expect([s.qi, s.gold]).toEqual([0, 0]);
    expect(s.main.tasks.t1!.status).toBe("completed"); // still logged
    s = apply(s, quest("small", T0 + 3 * H, "session"), done("small1", T0 + 4 * H), done("small2", T0 + 5 * H));
    expect(realmStatus(s).dead).toBe(true); // half a day of work
    s = apply(s, quest("rev", T0 + 6 * H, "project"), done("rev1", T0 + DAY), done("rev2", T0 + 2 * DAY));
    expect(realmStatus(s).dead).toBe(false); // two projects: 8 days of work
    expect([s.qi, s.gold]).toEqual([0, 0]); // the revival quest itself paid nothing
    expect(flags(s, "revived")).toEqual([{ at: T0 + 2 * DAY, code: "revived", id: "rev" }]);
    s = apply(s, task("t2", T0 + 2 * DAY + H), done("t2", T0 + 2 * DAY + 2 * H));
    expect(s.gold).toBeGreaterThan(0);
  });
});

describe("the hall of fame (ruling 96)", () => {
  it("records the tribulations each breakthrough consumed, for the app and the Spirit Realm spirit", () => {
    let s = withQi(foundation(), 100_000);
    for (const id of ["a", "b", "c"]) s = apply(s, declare(id, T0 + 3 * H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + 2 * DAY), ...pass("c", T0 + 3 * DAY), formCore(T0 + 4 * DAY));
    const core = ["c1", "c2", "c3", "c4", "c5"];
    for (const id of core) s = apply(s, declare(id, T0 + 5 * DAY));
    s = apply(s, ...core.flatMap((id, k) => pass(id, T0 + (6 + k) * DAY)));
    // Evidence pays only in Foundation; in Nascent Soul the claim is completed with Qi.
    s = apply(s, declare("n1", T0 + 11 * DAY, 200), lock(T0 + 12 * DAY), claim("n1", T0 + 13 * DAY, true), complete("n1", T0 + 13 * DAY));
    expect(where(s)).toEqual(["spirit_realm", null]);
    expect(s.progress.steps.filter((x) => x.kind === "breakthrough").map((x) => x.tribulations)).toEqual([[], ["a", "b", "c"], core, ["n1"]]);
    expect(conqueredTribulations(s).map((t) => t.tribulationId)).toEqual(["a", "b", "c", ...core, "n1"]);
    expect(conqueredTribulations(s, "nascent_soul")).toEqual([
      { tribulationId: "n1", title: "n1", criteria: "Pass n1", realm: "nascent_soul", passedAt: T0 + 13 * DAY, evidence: 1, step: s.progress.steps.length, brokeThroughAt: T0 + 13 * DAY },
    ]);
  });
});

describe("legendary rolls (rulings 83, 94, 111)", () => {
  it("rolls realm breakthroughs at 5, 10, 20 and 30% by the realm entered, and level-ups at 2%", () => {
    let s = withQi(foundation(), 100_000);
    for (const id of ["a", "b", "c"]) s = apply(s, declare(id, T0 + 3 * H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + 2 * DAY), ...pass("c", T0 + 3 * DAY), formCore(T0 + 4 * DAY));
    const core = ["c1", "c2", "c3", "c4", "c5"];
    for (const id of core) s = apply(s, declare(id, T0 + 5 * DAY));
    s = apply(s, ...core.flatMap((id, k) => pass(id, T0 + (6 + k) * DAY)), declare("n1", T0 + 11 * DAY, 200), lock(T0 + 12 * DAY), ...pass("n1", T0 + 13 * DAY));
    const chances = pendingBreakthroughRolls(s).map((r) => [s.progress.steps[r.step - 1]!.kind, s.progress.steps[r.step - 1]!.realm, r.chance]);
    expect(chances.filter(([kind]) => kind === "breakthrough")).toEqual([
      ["breakthrough", "foundation_establishment", 0.05],
      ["breakthrough", "core_formation", 0.1],
      ["breakthrough", "nascent_soul", 0.2],
      ["breakthrough", "spirit_realm", 0.3],
    ]);
    expect(new Set(chances.filter(([kind]) => kind === "level").map(([, , c]) => c))).toEqual(new Set([0.02]));
  });

  it("rolls the levels again after a core discipline change", () => {
    let s = withQi(replay([created, interview, decide("main", "Mathematics", T0), ...overrides(7)]), 100_000);
    const climb = (prefix: string, at: number) => {
      for (const id of [1, 2, 3, 4, 5]) s = apply(s, declare(`${prefix}${id}`, at));
      s = apply(s, ...[1, 2, 3].flatMap((id) => pass(`${prefix}${id}`, at + id * H)));
    };
    climb("a", T0 + DAY);
    expect(where(s)).toEqual(["core_formation", "late"]);
    const rolled = pendingBreakthroughRolls(s).length;
    s = apply(s, decide("main", "Physics", T0 + 2 * DAY));
    climb("b", T0 + 3 * DAY);
    expect(where(s)).toEqual(["core_formation", "late"]);
    expect(pendingBreakthroughRolls(s)).toHaveLength(rolled + 2);
  });

  it("rolls every level-up at a 2% base, adding the Lion's 2% and one halo ticket, used up", () => {
    const s = replay([created, interview]);
    expect(pendingBreakthroughRolls(apply(s, decide("main", "Mathematics")))).toEqual([{ step: 1, at: T0 + H, chance: 0.02 }]);
    const lion = { ...s, companion: { ...s.companion, tier: "lion" as const }, haloTickets: [{ grantedAt: T0, expiresAt: T0 + 90 * DAY }] };
    const after = apply(lion, decide("main", "Mathematics"), decide("body", "BJJ", T0 + 2 * H));
    const rolls = pendingBreakthroughRolls(after);
    expect(rolls.map((r) => r.step)).toEqual([1, 2]);
    expect(rolls[0]!.chance).toBeCloseTo(0.14, 9);
    expect(rolls[1]!.chance).toBeCloseTo(0.04, 9);
    expect(after.haloTickets).toEqual([]);
  });

  it("stores a legendary item in the inventory and flags an orphan roll", () => {
    const s = apply(replay([created, interview]), decide("main", "Mathematics"));
    const rolled = apply(s, ev("BreakthroughRolled", T0 + 2 * H, { step: 1, item: "legendary" }));
    expect(legendaryItems(rolled).length).toBe(1);
    expect(rolled.progress.legendaryRolls).toEqual({ none: 0, legendary: 1 });
    expect(apply(rolled, ev("BreakthroughRolled", T0 + 3 * H, { step: 1, item: "legendary" })).anomalies.map((a) => a.code)).toEqual(["orphan_breakthrough_roll"]);
    expect(breakthroughRollOutcome(0.02, 0.0199)).toBe("legendary");
    expect(breakthroughRollOutcome(0.02, 0.02)).toBe("none");
  });
});

describe("failures by realm (rulings 80, 92)", () => {
  it("takes 25% of the realm's cost (350 times the factor), and down to 75% of it when the balance is above that (ruling 170)", () => {
    expect(failureQiLoss(withQi(replay([created, ...overrides(4)]), 0))).toBe(87.5);
    const core = replay([created, ...overrides(8)]);
    expect(failureQiLoss(withQi(core, 300))).toBeCloseTo(175, 9);
    expect(failureQiLoss(withQi(core, 1000))).toBeCloseTo(1000 - 525, 9);
    expect(failureQiLoss(withQi(replay([created, ...overrides(12)]), 0))).toBe(350);
  });
});

describe("overrides, levels and closed-door flags (rulings 84-86)", () => {
  it("advances one step for free, logs it, and earns no legendary roll", () => {
    const lion = { ...replay([created]), companion: { ...replay([created]).companion, tier: "lion" as const } };
    const s = apply(lion, ...overrides(2));
    expect(where(s)).toEqual(["qi_condensation", "late"]);
    expect(s.main.flags.map((f) => f.code)).toEqual(["realm_override", "realm_override"]);
    expect(pendingBreakthroughRolls(s)).toEqual([]);
  });

  it("never lowers a level for tax or a failure", () => {
    let s = withQi(replay([created, interview, ...overrides(9)]), 0);
    s = apply(s, declare("a", T0 + H, 2));
    s = advanceTo(s, T0 + 40 * DAY);
    expect(s.tribulations.items.a!.status).toBe("failed");
    expect(s.main.taxPaid.main.idleDays).toBeGreaterThan(0);
    expect(where(s)).toEqual(["core_formation", "mid"]);
  });

  it("logs closed-door rest started within 72 hours of an open tribulation's deadline, never vacation", () => {
    const s = withQi(replay([created, ...overrides(8), declare("near", T0 + H, 5), declare("far", T0 + H, 20)]), 0);
    const closed = apply(s, ev("RestStarted", T0 + H + 3 * DAY, { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: T0 + 6 * DAY }));
    expect(flags(closed, "rest_near_tribulation").map((f) => f.id)).toEqual(["near"]);
    const vacation = apply({ ...s, gold: 1000 }, ev("RestStarted", T0 + H + 3 * DAY, { kind: "vacation", until: T0 + 6 * DAY }));
    expect(flags(vacation, "rest_near_tribulation")).toEqual([]);
  });
});

describe("faked passes of the current realm (ruling 126)", () => {
  it("in Foundation: the level stays, and a later pass takes the deleted one's place among the three", () => {
    let s = withQi(foundation(), 10_000);
    for (const id of ["a", "b", "c", "d"]) s = apply(s, declare(id, T0 + 3 * H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + 2 * DAY), ...pass("c", T0 + 3 * DAY));
    expect(where(s)).toEqual(["foundation_establishment", "great_circle"]);
    const price = tribulationDeletePrice(s, "b", T0 + 4 * DAY);
    expect(price).toEqual({ qi: failureQiLoss(s) * 1.02, gold: 45 * 1.02, kind: "faked" });
    const qi = s.qi;
    s = apply(s, del("b", T0 + 4 * DAY));
    expect(s.qi).toBeCloseTo(qi - price.qi, 9);
    expect(where(s)).toEqual(["foundation_establishment", "great_circle"]); // levels never drop (ruling 85)
    expect(realmStatus(s).tribulations).toEqual({ passed: 2, total: 3, awaiting: 0 });
    expect(s.main.flags.slice(-2).map((f) => [f.code, f.id, f.detail])).toEqual([
      ["tribulation_deleted", "b", "faked"],
      ["tribulation_faked", "b", undefined],
    ]);
    expect(code(() => applyEvent(s, formCore(T0 + 5 * DAY)))).toBe("not_end_of_foundation");
    s = apply(withQi(s, 350), ...pass("d", T0 + 5 * DAY), formCore(T0 + 6 * DAY));
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(s.progress.steps.filter((x) => x.kind === "breakthrough").at(-1)!.tribulations).toEqual(["a", "c", "d"]);
  });

  it("in Core Formation: the percentage drops until the pass is replaced, and the level stays", () => {
    let s = withQi(replay([created, interview, ...overrides(8)]), 5000);
    for (const id of ["a", "b", "c", "d", "e"]) s = apply(s, declare(id, T0 + H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + DAY + H), ...pass("c", T0 + DAY + 2 * H));
    expect(where(s)).toEqual(["core_formation", "late"]); // 60%
    s = withQi(apply(s, del("c", T0 + 2 * DAY)), 5000);
    expect(realmStatus(s).tribulations).toEqual({ passed: 2, total: 4, awaiting: 0 });
    expect(where(s)).toEqual(["core_formation", "late"]);
    s = apply(s, declare("f", T0 + 3 * DAY), ...pass("d", T0 + 4 * DAY), ...pass("e", T0 + 5 * DAY));
    expect(where(s)).toEqual(["core_formation", "late"]); // 4 of 5 = 80%
    s = apply(s, ...pass("f", T0 + 6 * DAY));
    expect(where(s)).toEqual(["nascent_soul", null]);
  });

  it("rejects deleting a pass of an earlier realm: that is a repent", () => {
    expect(code(() => applyEvent(honestNascent(), del("a", T0 + 6 * DAY)))).toBe("tribulation_passed");
  });
});

describe("Step 2+ realms (rulings 199-205)", () => {
  const lockSet = (at: number) => ev("TribulationSetLocked", at, {});
  const study = (at: number, ...disciplines: string[]) => ev("DisciplinesStudied", at, { disciplines });
  const own = (at: number, name: string, description?: string) => ev("OwnDisciplineNamed", at, { name, ...(description ? { description } : {}) });
  const describe_ = (at: number, description: string) => ev("OwnDisciplineDescribed", at, { description });
  /** n climbs from Qi Condensation: 12 reach Nascent Soul, 13 Spirit Realm, 14 Void God, 18 Immortal (deciding Main is the first level-up). */
  const at = (n: number, qi = 10_000_000) => withQi(replay([created, interview, decide("main", "Mathematics", T0), ...overrides(n - 1)]), qi);

  it("names a studied discipline from Nascent Soul on (in advance), other than the core; more can be added (ruling 241)", () => {
    expect(code(() => applyEvent(at(11), study(T0 + H, "Biology")))).toBe("not_step_two");
    let s = at(12);
    expect(where(s)).toEqual(["nascent_soul", null]);
    expect(code(() => applyEvent(s, study(T0 + H, "mathematics")))).toBe("core_discipline");
    s = apply(s, study(T0 + H, "Biology"));
    expect(code(() => applyEvent(s, study(T0 + 2 * H, "biology")))).toBe("nothing_new");
    s = apply(s, study(T0 + 2 * H, "Biology", "Music"));
    expect(s.progress.studied).toEqual(["Biology", "Music"]);
  });

  it("runs Spirit Realm like Nascent Soul: free before the lock, 20 Qi x 8 to add after it, 2,800 Qi per completion, then Void God", () => {
    let s = apply(at(13, 100_000), own(T0 + H, "Biomath", "Mathematical models of living systems"), declare("a", T0 + H, 200), declare("b", T0 + H, 200));
    expect(code(() => applyEvent(s, claim("a", T0 + 2 * H)))).toBe("not_locked");
    expect(tribulationEditPrice(s, "a", T0 + 3 * H)).toMatchObject({ qi: 0, kind: "unlocked" });
    expect(tribulationAddPrice(s)).toBe(0);
    s = apply(s, lockSet(T0 + DAY));
    expect(tribulationAddPrice(s)).toBe(160);
    // Editing and deleting cost Step 1's prices times the factor (ruling 200): 20 x 8 early.
    expect(tribulationEditPrice(s, "a", T0 + 2 * DAY)).toMatchObject({ qi: 160, kind: "early" });
    s = apply(s, declare("c", T0 + 2 * DAY, 200));
    expect(s.qi).toBe(100_000 - 160);
    expect(s.tribulations.spent.additions).toMatchObject({ qi: 160, count: 1 });
    s = apply(s, ...pass("a", T0 + 3 * DAY), ...pass("b", T0 + 4 * DAY), ...pass("c", T0 + 5 * DAY));
    expect(where(s)).toEqual(["void_god", null]);
    expect(s.qi).toBe(100_000 - 160 - 3 * 2800);
    // Void God's breakthrough roll base is 40% (ruling 204).
    expect(pendingBreakthroughRolls(s).at(-1)?.chance).toBeCloseTo(0.4, 9);
    expect(conqueredTribulations(s, "spirit_realm").map((x) => x.tribulationId)).toEqual(["a", "b", "c"]);
  });

  it("names and describes the own discipline from Spirit Realm on; the breakthrough waits for it; renames and redefinitions are free and logged (ruling 241)", () => {
    expect(code(() => applyEvent(at(12), own(T0 + H, "Biomath", "Models")))).toBe("not_step_three");
    let s = apply(at(13, 100_000), declare("a", T0 + H, 200), lockSet(T0 + DAY), ...pass("a", T0 + 2 * DAY));
    expect(where(s)).toEqual(["spirit_realm", null]);
    expect(nextStep(s)).toMatchObject({ kind: "breakthrough", ready: false, missing: "discipline" });
    // Named without a description (as older logs did): still waiting.
    s = apply(s, own(T0 + 3 * DAY, "Biomath"));
    expect(where(s)).toEqual(["spirit_realm", null]);
    expect(code(() => applyEvent(s, describe_(T0 + 3 * DAY, "   ")))).toBe("empty_description");
    s = apply(s, describe_(T0 + 3 * DAY, "Mathematical models of living systems"));
    expect(where(s)).toEqual(["void_god", null]);
    expect(flags(s, "own_discipline_redefined")).toHaveLength(0);
    s = apply(s, own(T0 + 4 * DAY, "Mathematical biology"), describe_(T0 + 4 * DAY, "Models of living systems, from cells to ecosystems"), declare("x", T0 + 4 * DAY));
    expect([s.progress.ownDiscipline, s.progress.ownDescription]).toEqual(["Mathematical biology", "Models of living systems, from cells to ecosystems"]);
    expect(flags(s, "own_discipline_renamed")).toHaveLength(1);
    expect(flags(s, "own_discipline_redefined")).toHaveLength(1);
    expect(code(() => applyEvent(s, describe_(T0 + 5 * DAY, "Models of living systems, from cells to ecosystems")))).toBe("discipline_unchanged");
    expect(s.tribulations.items.x?.realm).toBe("void_god");
  });

  it("an override into Spirit Realm or above carries a studied discipline, into Void God or above the own one with its description (ruling 242)", () => {
    const bare = replay([created, interview, decide("main", "Mathematics", T0), ...Array.from({ length: 11 }, (_, i) => ev("RealmOverride", T0 + i + 1, { class: "monk" }))]);
    expect(where(bare)).toEqual(["nascent_soul", null]);
    expect(code(() => applyEvent(bare, ev("RealmOverride", T0 + H, {})))).toBe("disciplines_required");
    expect(code(() => applyEvent(bare, ev("RealmOverride", T0 + H, { studied: ["mathematics"] })))).toBe("core_discipline");
    let s = apply(bare, ev("RealmOverride", T0 + H, { studied: ["Biology"] }));
    expect([where(s), s.progress.studied]).toEqual([["spirit_realm", null], ["Biology"]]);
    expect(code(() => applyEvent(s, ev("RealmOverride", T0 + 2 * H, {})))).toBe("own_discipline_required");
    s = apply(s, ev("RealmOverride", T0 + 2 * H, { ownDiscipline: { name: "Biomath", description: "Models of living systems" } }));
    expect(where(s)).toEqual(["void_god", null]);
    expect([s.progress.ownDiscipline, s.progress.ownDescription]).toEqual(["Biomath", "Models of living systems"]);
    // Already set: later overrides need nothing.
    s = apply(s, ev("RealmOverride", T0 + 3 * H, {}));
    expect(where(s)).toEqual(["golden_god", null]);
  });

  it("climbs by override to Immortal, which never breaks through: no lock, and each completed tribulation adds to the tally and the hall of fame", () => {
    let s = at(18, 1_000_000);
    expect(where(s)).toEqual(["immortal", null]);
    expect(nextStep(s)).toBeNull();
    expect(code(() => applyEvent(s, ev("RealmOverride", T0 + H, {})))).toBe("final_realm");
    expect(code(() => applyEvent(s, lockSet(T0 + H)))).toBe("not_set_realm");
    s = apply(s, declare("i1", T0 + H, 100), declare("i2", T0 + H, 100));
    expect(tribulationAddPrice(s)).toBe(0);
    s = apply(s, ...pass("i1", T0 + 2 * DAY));
    // 256K per completion.
    expect(s.qi).toBe(1_000_000 - 350 * 256);
    expect(realmStatus(s)).toMatchObject({ realm: "immortal", tally: 1, tribulations: { passed: 1, total: 2, awaiting: 0 } });
    s = apply(s, ...pass("i2", T0 + 3 * DAY), declare("i3", T0 + 3 * DAY, 100));
    expect(where(s)).toEqual(["immortal", null]);
    expect(realmStatus(s).tally).toBe(2);
    expect(conqueredTribulations(s, "immortal").map((x) => x.tribulationId)).toEqual(["i1", "i2"]);
  });

  it("changes the core discipline from Spirit Realm on like ruling 91: back to early Core Formation, which unlocks the class", () => {
    let s = apply(at(13), declare("a", T0 + H, 200));
    expect(code(() => applyEvent(s, ev("ClassChosen", T0 + H, { class: "bard" })))).toBe("class_locked");
    const qi = s.qi;
    s = apply(s, decide("main", "Physics", T0 + 2 * H));
    expect(where(s)).toEqual(["core_formation", "early"]);
    expect(qi - s.qi).toBe(275 * 8);
    expect(s.tribulations.items.a?.status).toBe("closed");
    expect([s.progress.studied, s.progress.ownDiscipline, s.progress.ownDescription]).toEqual([[], null, null]);
    s = apply(s, ev("ClassChosen", T0 + 3 * H, { class: "bard" }));
    expect(s.class.id).toBe("bard");
  });

  it("multiplies the class bonuses, the drop bonus and the Unique chance by the step (ruling 204)", () => {
    expect(classBonus(at(12))).toEqual({ gold: 0.15, qi: 0.05 });
    expect(classBonus(at(13)).gold).toBeCloseTo(0.3, 9);
    expect(classBonus(at(18)).qi).toBeCloseTo(0.35, 9);
    expect(classDropChance(at(13))?.chance).toBeCloseTo(0.12, 9);
    expect(classDropChance(at(18))?.chance).toBeCloseTo(0.42, 9);
  });

  it("restores the set realm's lock when a repent returns there", () => {
    let s = apply(at(13, 100_000), own(T0 + H, "Biomath", "Models"), declare("a", T0 + H, 200), lockSet(T0 + DAY), ...pass("a", T0 + 2 * DAY));
    expect(where(s)).toEqual(["void_god", null]);
    expect(s.progress.lockedAt).toBeNull();
    s = apply(s, repent(T0 + 3 * DAY, ["a"]));
    expect(where(s)).toEqual(["spirit_realm", null]);
    expect(s.progress.lockedAt).toBe(T0 + DAY);
    expect(s.tribulations.items.a?.status).toBe("failed");
  });

  it("keeps every realm's purpose, with a self-check from Spirit Realm on (ruling 205)", () => {
    for (const r of ["spirit_realm", "void_god", "golden_god", "true_god", "sovereign", "immortal"] as const) {
      expect(REALM_TRIBULATION_PURPOSE[r].good.length).toBeGreaterThan(0);
      expect(REALM_TRIBULATION_PURPOSE[r].selfCheck).toMatch(/\?$/);
    }
  });
});

describe("the breakthrough heads-up (ruling 240)", () => {
  it("Foundation: the next of three, then the core choice, listing what the breakthrough closes", () => {
    let s = apply(withQi(foundation(), 10_000), declare("a", T0 + 3 * H), declare("b", T0 + 3 * H), declare("c", T0 + 3 * H), declare("d", T0 + 3 * H));
    expect(stepAhead(s)).toMatchObject({ kind: "level", realm: "foundation_establishment", level: "mid", completionsLeft: 1, missing: [], closes: [] });
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + 2 * DAY));
    expect(stepAhead(s)).toMatchObject({ kind: "level", level: "great_circle", completionsLeft: 1 });
    s = apply(s, ...pass("c", T0 + 3 * DAY));
    expect(stepAhead(s)).toEqual({ kind: "breakthrough", realm: "core_formation", level: "early", completionsLeft: 0, missing: [{ kind: "choice" }], closes: [{ tribulationId: "d", title: "d", status: "open" }] });
    // In Core Formation with nothing declared, no completion is coming.
    const core = apply(s, formCore(T0 + 4 * DAY));
    expect([where(core), stepAhead(core)]).toEqual([["core_formation", "early"], null]);
  });

  it("Core Formation counts from the minimum set of 5", () => {
    let s = withQi(replay([created, interview, ...overrides(8)]), 100_000);
    expect(where(s)).toEqual(["core_formation", "early"]);
    s = apply(s, declare("a", T0 + H, 300), declare("b", T0 + H, 300), declare("c", T0 + H, 300));
    // 30% of 5 is 1.5: two completions, and the set needs two more.
    expect(stepAhead(s)).toMatchObject({ kind: "level", level: "mid", completionsLeft: 2, missing: [{ kind: "core_min_set", declared: 3, min: 5 }] });
    s = apply(s, declare("d", T0 + H, 300), declare("e", T0 + H, 300), ...pass("a", T0 + DAY));
    expect(stepAhead(s)).toMatchObject({ kind: "level", level: "mid", completionsLeft: 1, missing: [] });
  });

  it("a set realm: the last of the set breaks through, after the lock; Spirit Realm also waits for the own discipline", () => {
    let s = withQi(replay([created, interview, decide("main", "Mathematics", T0), ...overrides(12)]), 100_000);
    expect(where(s)).toEqual(["spirit_realm", null]);
    expect(stepAhead(s)).toBeNull();
    s = apply(s, declare("a", T0 + H, 200), declare("b", T0 + H, 200));
    expect(stepAhead(s)).toMatchObject({ kind: "breakthrough", realm: "void_god", level: null, completionsLeft: 2, missing: [{ kind: "lock" }, { kind: "discipline" }] });
    s = apply(s, ev("TribulationSetLocked", T0 + DAY, {}), ...pass("a", T0 + 2 * DAY), ev("OwnDisciplineNamed", T0 + 2 * DAY, { name: "Biomath", description: "Models" }));
    expect(stepAhead(s)).toEqual({ kind: "breakthrough", realm: "void_god", level: null, completionsLeft: 1, missing: [], closes: [] });
    s = apply(s, ...pass("b", T0 + 3 * DAY));
    expect([where(s), stepAhead(s)]).toEqual([["void_god", null], null]);
  });
});

describe("the Hall of Fame (rulings 96, 203, 237)", () => {
  const addEvidence = (id: string, at: number, n = 1) =>
    ev("TribulationEvidenceAdded", at, { tribulationId: id, evidence: Array.from({ length: n }, (_, k) => ({ kind: "link" as const, ref: `https://example.com/${id}/${k}` })) });

  it("lists completed tribulations newest first with the breakthrough each counted toward", () => {
    let s = apply(withQi(foundation(), 10_000), declare("a", T0 + 3 * H), declare("b", T0 + 3 * H), declare("c", T0 + 3 * H), declare("d", T0 + 3 * H));
    s = apply(s, ...pass("a", T0 + DAY), ...pass("b", T0 + 2 * DAY), ...pass("c", T0 + 3 * DAY), formCore(T0 + 4 * DAY));
    s = apply(s, declare("e", T0 + 5 * DAY, 300), ...pass("e", T0 + 6 * DAY));
    const hall = hallOfFame(s);
    expect(hall.entries.map((x) => x.tribulationId)).toEqual(["e", "c", "b", "a"]);
    expect(hall.entries[0]!.counted).toEqual({ kind: "pending", toward: "nascent_soul" });
    expect(hall.entries[1]!.counted).toMatchObject({ kind: "step", tally: false, entered: "core_formation", at: T0 + 4 * DAY });
    expect(hall.entries[3]).toMatchObject({ realm: "foundation_establishment", declaredAt: T0 + 3 * H, passedAt: T0 + DAY, completedAt: T0 + DAY });
    expect(hall.immortalTally).toBe(0);
  });

  it("evidence added later is a record only: no completion, no fast track, no reward", () => {
    let s = apply(foundation(), declare("a", T0 + 3 * H), claim("a", T0 + DAY));
    expect(code(() => applyEvent(apply(s, declare("o", T0 + DAY)), addEvidence("o", T0 + 2 * DAY)))).toBe("not_passed");
    const before = s;
    s = apply(s, addEvidence("a", T0 + 2 * DAY));
    const t = s.tribulations.items.a!;
    expect([t.completedAt, t.evidence, t.evidenceRefs.map((x) => x.later)]).toEqual([null, 0, [true]]);
    expect([s.qi, s.gold, flags(s, "fast_track_claim").length, s.progress.level]).toEqual([before.qi, before.gold, 0, before.progress.level]);
    expect(code(() => applyEvent(s, addEvidence("a", T0 + 3 * DAY, 10)))).toBeUndefined();
    s = apply(s, addEvidence("a", T0 + 3 * DAY, 10), addEvidence("a", T0 + 3 * DAY, 10), addEvidence("a", T0 + 3 * DAY, 9));
    expect(s.tribulations.items.a!.evidenceRefs).toHaveLength(30);
    expect(code(() => applyEvent(s, addEvidence("a", T0 + 4 * DAY)))).toBe("too_much_evidence");
  });

  it("keeps Immortal's tally steps and leaves out a pass a repent marked as faked (ruling 107)", () => {
    let s = withQi(replay([created, interview, decide("main", "Mathematics", T0), ...overrides(17)]), 1_000_000);
    s = apply(s, declare("i1", T0 + H, 100), ...pass("i1", T0 + 2 * DAY));
    expect(hallOfFame(s)).toMatchObject({ immortalTally: 1, entries: [{ tribulationId: "i1", counted: { kind: "step", tally: true, entered: "immortal" } }] });
    const ns = apply(honestNascent(), repent(T0 + 7 * DAY, ["a"]));
    expect(hallOfFame(ns).entries.map((x) => x.tribulationId)).not.toContain("a");
  });
});
