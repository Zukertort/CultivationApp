/**
 * Main path, part 1: tasks, quests, repetition decay, expiry and extensions,
 * the procrastination tax on all three paths, and Qi deviation.
 *
 * Settled rules live in docs/design.md, Rulings 18-63. The only random
 * outcome is a completed quest's item roll, which the server rolls and stores
 * in the event; expiry, ticks, idle tax, debt, deviation and quest bonuses are
 * all derived from time and the event log.
 */
import type { Difficulty, Effort, EventOf, MainQuestDrop, Period, TaskSchedule, TaskTime } from "@cultivation/schema";
import { RULES_V1, type MainPath, type Realm, type RepetitionRules, type RulesConfig } from "./config.js";
import type { CultivatorState } from "./engine.js";
import { addPotion, chargeTax, earnGold, earnQi, mainQiMultiplier, potionKind, trainingGoldMultiplier } from "./economy.js";
import { noPurchaseWhileDead } from "./shop.js";
import { checkCrossTags } from "./class.js";
import { violate } from "./errors.js";
import { DAY, MINUTE, localDay, nextLocalMidnight } from "./time.js";

export const DIFFICULTIES: readonly Difficulty[] = ["trivial", "easy", "mid", "hard", "deadly"];
export const MAIN_PATHS: readonly MainPath[] = ["main", "body", "soul"];
const HOUR = 60 * MINUTE;

// ---- State ------------------------------------------------------------------

/** A one-time deadline (a task outside a quest, or a quest). */
export interface Due {
  deadline: number;
  definedAt: number;
  /** Original duration, which caps the extension. */
  originalMs: number;
  extended: boolean;
}

export interface PeriodTally {
  key: number;
  done: number;
  /** Time in this period the task was active (not resting, not archived, inside its dates). */
  activeMs: number;
}

export interface MainTask {
  name: string;
  /** Normalized name: the repetition lineage. */
  key: string;
  difficulty: Difficulty;
  effort: Effort;
  definedAt: number;
  questId: string | null;
  status: "open" | "completed" | "cancelled" | "archived";
  /** One-time tasks outside a quest. Quest members use the quest's. */
  due: Due | null;
  /** Recurring tasks only. */
  recurring: {
    count: number;
    per: Period;
    endsAt: number | null;
    activeFrom: number;
    period: PeriodTally;
    /** A weekly task's day (ISO, 1 = Monday): when it starts to show, never when it is due (ruling 291). */
    weekday: number | null;
  } | null;
  completedAt: number | null;
  completions: number;
  /** Qi paid before multipliers (decay and taper included): the quest bonus input. */
  paidBaseQi: number;
  /** "Work on this task today" (ruling 49): the last local day used, and total uses. */
  workedOn: { day: number; uses: number };
  /** When this task was restored from archived, for the integrity flag (ruling 48). */
  restoredAt: number[];
  /** When the task was last archived (a same-day new version takes over its count; ruling 55). */
  archivedAt: number | null;
  /**
   * Idle tax postponed by working on this task (ruling 59): cancelled when the
   * task is completed, charged when it is cancelled or fails.
   */
  postponed: { qi: number; gold: number; days: number };
  /** When the task failed: a one-time task past its extension window (ruling 61). */
  failedAt: number | null;
  /** Cross-path tags (ruling 116): also a Body routine, and the demon it also damages. */
  crossBody: boolean;
  crossSoulDemonId: string | null;
  /** Optional, added once if empty at creation, then locked (ruling 224). */
  description: string | null;
  /** When a description was added later: editable until the edit window closes (ruling 246). */
  descriptionAddedAt: number | null;
  /** "This task is stressful" (ruling 226): no reward change; turned on or off by MainStressfulSet (ruling 247). */
  stressful: boolean;
  /** Completions made while the task was flagged stressful (ruling 247): past ones never change. */
  stressfulCompletions: number;
  /** When the flag was turned on or off after creation, for the narrative (ruling 247, Roadmap 8). */
  stressfulChanges: { at: number; stressful: boolean }[];
  /** The notification time (ruling 225), or null. */
  time: TaskTime | null;
  /** Completions when the difficulty was last calibrated: one calibration per completion (ruling 222). */
  calibratedAfter: number;
  /** Paid date moves, for the churn flag (ruling 221). */
  dateMoves: number[];
}

export interface MainQuest {
  name: string;
  due: Due;
  taskIds: string[];
  /** A member was cancelled or failed: the quest earns no item roll (rulings 52, 61). */
  forfeited: boolean;
  /** When every member was completed, cancelled or failed. */
  completedAt: number | null;
  /** Bonus Qi paid so far, before multipliers; paid in stages as members complete (ruling 60). */
  bonusQi: number;
  /** The tribulation this quest prepares for: display only (ruling 132). */
  preparesFor: string | null;
  description: string | null;
  /** When a description was added later: editable until the edit window closes (ruling 246). */
  descriptionAddedAt: number | null;
  /** When the whole quest was cancelled (ruling 223). */
  cancelledAt: number | null;
  /** Paid date moves, for the churn flag (ruling 221). */
  dateMoves: number[];
}

export interface Lineage {
  difficulty: Difficulty;
  firstCompletedAt: number | null;
  /** Decay age: active time since the first paying completion. */
  ageMs: number;
  paidDay: number;
  paidToday: number;
  /** The lineage's recurring task, if any; while it is archived or ended, the age pauses. */
  recurringTaskId: string | null;
}

/** A completed quest's item roll with no recorded outcome yet; the server rolls it on sync. */
export interface PendingQuestRoll {
  eventId: string;
  at: number;
  questId: string;
  /** Item chance from the quest's effort when it completed. */
  chance: number;
}

/**
 * Integrity log entries, shown to the cultivator and never penalized:
 * repeated archive-and-restore (ruling 48); tribulation edits, deletions and
 * self-reported claims (ruling 71); fast-track claims (ruling 76); closed-door
 * rest near a tribulation deadline (ruling 86); realm overrides (ruling 84);
 * closures, faked tribulations, repents, cycling, deaths and revivals
 * (rulings 101-108).
 */
export interface IntegrityFlag {
  at: number;
  code:
    | "archive_churn"
    | "tribulation_edited"
    | "tribulation_deleted"
    | "tribulation_claimed"
    | "fast_track_claim"
    | "rest_near_tribulation"
    | "closed_door_after_vacation"
    | "realm_override"
    | "tribulation_closed"
    | "tribulation_faked"
    | "description_corrected"
    | "quick_mastery"
    | "repented"
    | "repent_cycling"
    | "died"
    | "revived"
    | "demon_deleted"
    | "demon_renamed"
    | "own_discipline_renamed"
    | "own_discipline_redefined"
    | "date_churn";
  /** The task or tribulation; the progression step for an override; the realm left for a repent or death; the quest for a revival. */
  id: string;
  /** Edits and deletions: the price kind. Closures: why. Repents and deaths: the repent count in that realm. */
  detail?: string;
}

export interface PathClock {
  startedAt: number | null;
  /** Time without activity, rest excluded. */
  idleMs: number;
  lastActivityAt: number | null;
}

export interface MainState {
  realm: Realm;
  interview: { answeredAt: number; interests: { main: string; body: string; soul: string } } | null;
  tasks: Record<string, MainTask>;
  quests: Record<string, MainQuest>;
  lineages: Record<string, Lineage>;
  paths: Record<MainPath, PathClock>;
  /** The current local day: any rest in it, any active recurring task in it. */
  day: { rested: boolean; hadRecurring: boolean };
  debt: { qi: number; gold: number };
  /** The part of the debt from postponed tax charged at cancellation or failure: the comeback doesn't forgive it (ruling 59). */
  debtPostponed: { qi: number; gold: number };
  /**
   * Main idle time that "work on" doesn't reset, and the task last worked on
   * since the last real Main activity. A day this clock is past the grace
   * while the real one isn't, the day's idle tax is postponed onto that task.
   */
  workIdleMs: number;
  shieldTaskId: string | null;
  /** Postponed tax totals: still pending on tasks, cancelled by completions, charged. */
  postponed: Record<"cancelled" | "charged", { qi: number; gold: number; days: number }>;
  deviation: { since: number; windowStart: number; done: number } | null;
  /** Totals for the simulator and the integrity view. */
  taxPaid: Record<MainPath, { qi: number; gold: number; ticks: number; idleDays: number }>;
  deviationsEntered: number;
  comebacks: number;
  /** Cosmetic: local days in a row without Main idle, rest days paused (ruling 57). */
  streak: { current: number; best: number };
  flags: IntegrityFlag[];
  pendingRolls: Record<string, PendingQuestRoll>;
  /** Local day of the last earned quest roll, and quest rolls earned that day (daily cap). */
  rollDay: number;
  rollsToday: number;
  drops: Record<MainQuestDrop, number>;
  /** Main Qi and gold earned from tasks and quest bonuses, bonuses included, before any debt repayment. */
  earned: { qi: number; gold: number };
  /** Locked descriptions replaced by the one-time correction (ruling 246). */
  descriptionCorrections: number;
  /** Completions of tasks marked stressful (ruling 226): Home's tally. */
  stressfulConquered: number;
}

export function initialMain(): MainState {
  const clock = (): PathClock => ({ startedAt: null, idleMs: 0, lastActivityAt: null });
  const paid = () => ({ qi: 0, gold: 0, ticks: 0, idleDays: 0 });
  return {
    realm: "qi_condensation",
    interview: null,
    tasks: {},
    quests: {},
    lineages: {},
    paths: { main: clock(), body: clock(), soul: clock() },
    day: { rested: false, hadRecurring: false },
    debt: { qi: 0, gold: 0 },
    debtPostponed: { qi: 0, gold: 0 },
    workIdleMs: 0,
    shieldTaskId: null,
    postponed: { cancelled: { qi: 0, gold: 0, days: 0 }, charged: { qi: 0, gold: 0, days: 0 } },
    deviation: null,
    taxPaid: { main: paid(), body: paid(), soul: paid() },
    deviationsEntered: 0,
    comebacks: 0,
    streak: { current: 0, best: 0 },
    flags: [],
    pendingRolls: {},
    rollDay: -1,
    rollsToday: 0,
    drops: { none: 0, gain_potion: 0, legendary_potion: 0 },
    earned: { qi: 0, gold: 0 },
    stressfulConquered: 0,
    descriptionCorrections: 0,
  };
}

// ---- Math -------------------------------------------------------------------

/** Lowercase, punctuation and extra spaces removed: "Math  exercise." and "math exercise" are one lineage. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function workPoints(difficulty: Difficulty, effort: Effort, rules: RulesConfig = RULES_V1): number {
  return rules.main.difficultyPoints[difficulty] * rules.main.effortWeight[effort];
}

/** The convex Qi curve (ruling 38): piecewise linear through the anchors, extended with the last slope. */
export function qiForPoints(w: number, rules: RulesConfig = RULES_V1): number {
  const c = rules.main.qiCurve;
  if (w <= 0) return 0;
  for (let i = 1; i < c.length; i++) {
    const [x0, y0] = c[i - 1]!;
    const [x1, y1] = c[i]!;
    if (w <= x1) return y0 + ((w - x0) * (y1 - y0)) / (x1 - x0);
  }
  const [xa, ya] = c[c.length - 2]!;
  const [xb, yb] = c[c.length - 1]!;
  return yb + ((w - xb) * (yb - ya)) / (xb - xa);
}

export function goldForPoints(w: number, rules: RulesConfig = RULES_V1): number {
  return w * rules.main.goldPerPoint;
}

/** Age-based decay: full value for `fullValueWeeks` of active time, then a weekly step down to the floor. */
export function decayMultiplier(ageMs: number, r: RepetitionRules): number {
  const fullMs = r.fullValueWeeks * 7 * DAY;
  if (ageMs < fullMs) return 1;
  const steps = Math.floor((ageMs - fullMs) / (7 * DAY)) + 1;
  return Math.max(r.floor, 1 - r.weeklyLoss * steps);
}

/** Piecewise linear through [x, y] anchors, flat before the first and past the last. */
function interpolate(anchors: readonly (readonly [number, number])[], x: number): number {
  const first = anchors[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < anchors.length; i++) {
    const [x0, y0] = anchors[i - 1]!;
    const [x1, y1] = anchors[i]!;
    if (x <= x1) return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
  }
  return anchors[anchors.length - 1]![1];
}

/** Days of work in a set of tasks: the sum of their effort weights over one day's weight. */
export function workDays(efforts: readonly Effort[], rules: RulesConfig = RULES_V1): number {
  return efforts.reduce((sum, e) => sum + rules.main.effortWeight[e], 0) / rules.main.dayWeight;
}

/** The quest bonus cap for this much work (ruling 51). */
export function questBonusCap(days: number, rules: RulesConfig = RULES_V1): number {
  return interpolate(rules.main.questBonusCap, days);
}

/** A completed quest's item chance for this much work (ruling 52). */
export function questDropChance(days: number, rules: RulesConfig = RULES_V1): number {
  return interpolate(rules.main.questDrops.chance, days);
}

/**
 * Map a uniform number u in [0, 1) to a quest's item roll: an item below the
 * chance, its potion kind by where u landed (ruling 58). The server draws u
 * from a secure RNG and stores the outcome in the completing event (or in a
 * MainQuestDropRolled on sync).
 */
export function questDropOutcome(chance: number, u: number, rules: RulesConfig = RULES_V1): MainQuestDrop {
  if (!(u >= 0 && u < 1)) throw new RangeError("u must be in [0, 1)");
  if (u >= chance) return "none";
  return potionKind(u / chance, rules) === "gain" ? "gain_potion" : "legendary_potion";
}

// ---- Periods ----------------------------------------------------------------

/** Local day, ISO week (from Monday), calendar month or calendar year containing `at`. */
export function periodKey(per: Period, at: number, tz: number): number {
  const day = localDay(at, tz);
  if (per === "day") return day;
  if (per === "week") return Math.floor((day + 3) / 7); // day 0 (1970-01-01) was a Thursday
  const d = new Date(day * DAY);
  if (per === "year") return d.getUTCFullYear();
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

/** Length of a period in days. */
export function periodDays(per: Period, key: number): number {
  if (per === "day") return 1;
  if (per === "week") return 7;
  if (per === "year") return (Date.UTC(key + 1, 0, 1) - Date.UTC(key, 0, 1)) / DAY;
  const y = Math.floor(key / 12);
  const m = key % 12;
  return (Date.UTC(y, m + 1, 1) - Date.UTC(y, m, 1)) / DAY;
}

/** First instant of the period after `key`. */
function periodEnd(per: Period, key: number, tz: number): number {
  let startDay: number;
  if (per === "day") startDay = key + 1;
  else if (per === "week") startDay = (key + 1) * 7 - 3;
  else if (per === "year") startDay = Math.floor(Date.UTC(key + 1, 0, 1) / DAY);
  else startDay = Math.floor(Date.UTC(Math.floor((key + 1) / 12), (key + 1) % 12, 1) / DAY);
  return startDay * DAY - tz * MINUTE;
}

// ---- Status -----------------------------------------------------------------

export type ItemStatus = "open" | "expired" | "gone" | "completed" | "cancelled" | "archived" | "ended";

interface RestLike {
  kind: "vacation" | "closed_door";
  start: number;
  end: number;
}

/** A deadline, pushed back by an ongoing closed-door rest (vacation keeps deadlines; ruling 30). */
export function effectiveDeadline(due: Due, rest: RestLike | null, clock: number): number {
  if (rest?.kind === "closed_door" && due.deadline >= rest.start) {
    return due.deadline + Math.max(0, clock - Math.max(rest.start, due.definedAt));
  }
  return due.deadline;
}

function dueStatus(due: Due, rest: RestLike | null, at: number, rules: RulesConfig): "open" | "expired" | "gone" {
  const end = effectiveDeadline(due, rest, at);
  if (at <= end) return "open";
  if (!due.extended && at <= end + rules.main.extension.windowDays * DAY) return "expired";
  return "gone";
}

/** A milestone's own deadline, else the quest's for a quest member. */
function taskDue(m: MainState, t: MainTask): Due | null {
  if (t.due) return t.due;
  if (t.questId !== null) return m.quests[t.questId]?.due ?? null;
  return null;
}

function statusAt(s: CultivatorState, t: MainTask, at: number, rules: RulesConfig): ItemStatus {
  if (t.status !== "open") return t.status;
  if (t.recurring) return t.recurring.endsAt !== null && at >= t.recurring.endsAt ? "ended" : "open";
  const due = taskDue(s.main, t);
  return due ? dueStatus(due, s.rest, at, rules) : "open";
}

export function mainTaskStatus(state: CultivatorState, taskId: string, rules: RulesConfig = RULES_V1): ItemStatus | null {
  const t = state.main.tasks[taskId];
  return t ? statusAt(state, t, state.clock, rules) : null;
}

export function mainQuestStatus(state: CultivatorState, questId: string, rules: RulesConfig = RULES_V1): ItemStatus | null {
  const q = state.main.quests[questId];
  if (!q) return null;
  if (q.cancelledAt !== null) return "cancelled";
  // Completed when every member is done or failed; a quest whose members all failed or were cancelled is gone (ruling 61).
  if (q.completedAt !== null) return q.taskIds.some((id) => state.main.tasks[id]!.status === "completed") ? "completed" : "gone";
  return dueStatus(q.due, state.rest, state.clock, rules);
}

// ---- Validation -------------------------------------------------------------

function checkDeadline(deadline: number, at: number, rules: RulesConfig): void {
  if (deadline <= at) violate("deadline_in_past", "the deadline must be in the future");
  if (deadline > at + rules.main.maxDeadlineDays * DAY) violate("deadline_too_far", `deadlines are at most ${rules.main.maxDeadlineDays} days out`);
}

function checkSchedule(schedule: TaskSchedule, at: number, rules: RulesConfig): void {
  if (schedule.kind === "once") checkDeadline(schedule.deadline, at, rules);
  else if (schedule.endsAt !== undefined && schedule.endsAt <= at) violate("ends_in_past", "the end date must be in the future");
}

/** A time's day fits the schedule (ruling 225): a weekday only on a weekly task, a day of the month only on a monthly one. */
function checkTime(time: TaskTime | null | undefined, recurring: { per: Period } | null): void {
  if (!time) return;
  if (time.weekday !== undefined && recurring?.per !== "week") violate("time_day_mismatch", "only a weekly task takes a weekday");
  if (time.monthDay !== undefined && recurring?.per !== "month") violate("time_day_mismatch", "only a monthly task takes a day of the month");
}

/**
 * A name can have one open task at a time (ruling 43). An archived or ended
 * recurring task must be restored instead of recreated (ruling 46), so
 * deleting and recreating never resets decay.
 */
function checkName(s: CultivatorState, key: string, difficulty: Difficulty, at: number, rules: RulesConfig, except?: string): void {
  const lineage = s.main.lineages[key];
  if (lineage && lineage.difficulty !== difficulty) {
    violate("difficulty_needs_new_version", "changing a task's difficulty requires a new named version (e.g. \"Math exercise II\")");
  }
  for (const [id, t] of Object.entries(s.main.tasks)) {
    if (id === except || t.key !== key) continue;
    const st = statusAt(s, t, at, rules);
    if (st === "archived" || st === "ended") violate("task_archived", "a task with this name is archived; restore it instead");
    if (st === "open" || st === "expired") violate("name_in_use", "a task with this name is already open");
  }
}

function newDue(deadline: number, at: number): Due {
  return { deadline, definedAt: at, originalMs: deadline - at, extended: false };
}

/** `day`: a weekly task's day when the schedule names none. */
function recurringOf(schedule: Extract<TaskSchedule, { kind: "recurring" }>, at: number, tz: number, day = 1): NonNullable<MainTask["recurring"]> {
  return {
    count: schedule.count,
    per: schedule.per,
    endsAt: schedule.endsAt ?? null,
    activeFrom: at,
    period: { key: periodKey(schedule.per, at, tz), done: 0, activeMs: 0 },
    weekday: schedule.per === "week" ? (schedule.weekday ?? day) : null,
  };
}

// ---- Handlers ---------------------------------------------------------------

export function onInterviewAnswered(s: CultivatorState, e: EventOf<"InterviewAnswered">): void {
  const m = s.main;
  m.interview = { answeredAt: e.at, interests: { ...e.interests } };
  // All three tax clocks start at the interview (ruling 44); answering again changes only the interests.
  for (const p of MAIN_PATHS) {
    const c = m.paths[p];
    if (c.startedAt === null) {
      c.startedAt = e.at;
      c.idleMs = 0;
    }
  }
}

/** Activity on a path resets its idle clock (ruling 31); on Main it also ends any postponement (ruling 59). */
export function markActivity(m: MainState, path: MainPath, at: number): void {
  m.paths[path].idleMs = 0;
  m.paths[path].lastActivityAt = at;
  if (path === "main") {
    m.workIdleMs = 0;
    m.shieldTaskId = null;
  }
}

interface TaskFields {
  at: number;
  taskId: string;
  name: string;
  difficulty: Difficulty;
  effort: Effort;
  alsoBody?: boolean | undefined;
  alsoSoulDemonId?: string | undefined;
  description?: string | undefined;
  stressful?: boolean | undefined;
  time?: TaskTime | undefined;
}

function addTask(s: CultivatorState, e: TaskFields, schedule: TaskSchedule | null, questId: string | null): void {
  const key = normalizeName(e.name);
  s.main.lineages[key] ??= { difficulty: e.difficulty, firstCompletedAt: null, ageMs: 0, paidDay: -1, paidToday: 0, recurringTaskId: null };
  const task: MainTask = {
    name: e.name,
    key,
    difficulty: e.difficulty,
    effort: e.effort,
    definedAt: e.at,
    questId,
    status: "open",
    due: schedule?.kind === "once" ? newDue(schedule.deadline, e.at) : null,
    recurring: schedule?.kind === "recurring" ? recurringOf(schedule, e.at, s.tzOffsetMinutes, e.time?.weekday) : null,
    completedAt: null,
    completions: 0,
    paidBaseQi: 0,
    workedOn: { day: -1, uses: 0 },
    restoredAt: [],
    archivedAt: null,
    postponed: { qi: 0, gold: 0, days: 0 },
    failedAt: null,
    crossBody: e.alsoBody === true,
    crossSoulDemonId: e.alsoSoulDemonId ?? null,
    description: e.description ?? null,
    descriptionAddedAt: null,
    stressful: e.stressful === true,
    stressfulCompletions: 0,
    stressfulChanges: [],
    time: e.time ? { ...e.time } : null,
    calibratedAfter: 0,
    dateMoves: [],
  };
  s.main.tasks[e.taskId] = task;
  if (task.recurring) s.main.lineages[key]!.recurringTaskId = e.taskId;
}

export function onTaskDefined(s: CultivatorState, e: EventOf<"MainTaskDefined">, rules: RulesConfig): void {
  if (s.main.tasks[e.taskId]) violate("duplicate_task", `task ${e.taskId} already exists`);
  checkSchedule(e.schedule, e.at, rules);
  checkCrossTags(s, e, rules);
  checkTime(e.time, e.schedule.kind === "recurring" ? e.schedule : null);
  const old = e.replaces === undefined ? null : replacedTask(s, e.replaces, e.at, e.schedule, rules);
  checkName(s, normalizeName(e.name), e.difficulty, e.at, rules);
  addTask(s, e, e.schedule, null);
  if (!old) return;
  if (old.status === "open") {
    old.status = "archived";
    old.archivedAt = e.at;
  }
  // The new version takes over the old one's count for the current period, so leveling up never owes tax (ruling 55).
  const from = old.recurring!;
  const to = s.main.tasks[e.taskId]!.recurring!;
  if (from.per === to.per && from.period.key === to.period.key) {
    to.period = { ...from.period };
    from.period = { key: from.period.key, done: 0, activeMs: 0 };
  }
}

/** The recurring task a new version replaces: open, or archived earlier the same local day. */
function replacedTask(s: CultivatorState, taskId: string, at: number, schedule: TaskSchedule, rules: RulesConfig): MainTask {
  const old = s.main.tasks[taskId];
  if (!old) violate("unknown_task", `task ${taskId} does not exist`);
  if (!old.recurring || schedule.kind !== "recurring") violate("replace_recurring_only", "only a recurring task gets a new version this way");
  const st = statusAt(s, old, at, rules);
  const tz = s.tzOffsetMinutes;
  const sameDay = old.archivedAt !== null && localDay(old.archivedAt, tz) === localDay(at, tz);
  if (st !== "open" && !(st === "archived" && sameDay)) {
    violate("replace_too_late", "a new version takes over a task that is open or was archived the same day");
  }
  return old;
}

export function onMainQuestDefined(s: CultivatorState, e: EventOf<"MainQuestDefined">, rules: RulesConfig): void {
  if (s.main.quests[e.questId]) violate("duplicate_quest", `quest ${e.questId} already exists`);
  if (e.tribulationId !== undefined) {
    const t = s.tribulations.items[e.tribulationId];
    if (!t || t.status === "deleted") violate("unknown_tribulation", `tribulation ${e.tribulationId} does not exist`);
  }
  checkDeadline(e.deadline, e.at, rules);
  const keys = new Set<string>();
  for (const t of e.tasks) {
    const key = normalizeName(t.name);
    if (keys.has(key)) violate("name_in_use", "two tasks in one quest can't share a name");
    keys.add(key);
    checkMember(s, t, e.deadline, e.at, rules);
  }
  s.main.quests[e.questId] = {
    name: e.name,
    due: newDue(e.deadline, e.at),
    taskIds: e.tasks.map((t) => t.taskId),
    forfeited: false,
    completedAt: null,
    bonusQi: 0,
    preparesFor: e.tribulationId ?? null,
    description: e.description ?? null,
    descriptionAddedAt: null,
    cancelledAt: null,
    dateMoves: [],
  };
  for (const t of e.tasks) {
    addTask(s, { ...t, at: e.at }, t.deadline === undefined ? null : { kind: "once", deadline: t.deadline }, e.questId);
  }
}

type MemberFields = Omit<TaskFields, "at"> & { deadline?: number | undefined };

/** A new quest member's checks: a new id and name, its cross tags and time, and a milestone date in the future, on or before the quest's (ruling 50). */
function checkMember(s: CultivatorState, t: MemberFields, questDeadline: number, at: number, rules: RulesConfig): void {
  if (s.main.tasks[t.taskId]) violate("duplicate_task", `task ${t.taskId} already exists`);
  checkName(s, normalizeName(t.name), t.difficulty, at, rules);
  checkCrossTags(s, t, rules);
  checkTime(t.time, null);
  if (t.deadline !== undefined) {
    if (t.deadline <= at) violate("deadline_in_past", "the deadline must be in the future");
    if (t.deadline > questDeadline) violate("milestone_after_quest", "a milestone's deadline is on or before the quest's");
  }
}

/** Adds a member to an open quest (ruling 227), with the same checks as at creation. */
export function onQuestMemberAdded(s: CultivatorState, e: EventOf<"MainQuestMemberAdded">, rules: RulesConfig): void {
  const q = s.main.quests[e.questId];
  if (!q) violate("unknown_quest", `quest ${e.questId} does not exist`);
  if (q.completedAt !== null || dueStatus(q.due, s.rest, e.at, rules) !== "open") violate("quest_not_open", "members are added to an open quest");
  if (q.taskIds.length >= rules.main.maxQuestMembers) violate("quest_full", `a quest holds at most ${rules.main.maxQuestMembers} tasks`);
  const key = normalizeName(e.task.name);
  if (q.taskIds.some((id) => s.main.tasks[id]!.key === key)) violate("name_in_use", "two tasks in one quest can't share a name");
  checkMember(s, e.task, effectiveDeadline(q.due, s.rest, e.at), e.at, rules);
  q.taskIds.push(e.task.taskId);
  addTask(s, { ...e.task, at: e.at }, e.task.deadline === undefined ? null : { kind: "once", deadline: e.task.deadline }, e.questId);
}

/** Complete a Main task. Returns the repetition decay of a paying completion (for cross-path credit), or null when it paid nothing. */
export function onTaskCompleted(s: CultivatorState, e: EventOf<"MainTaskCompleted">, rules: RulesConfig): { decay: number } | null {
  const m = s.main;
  const t = m.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  const st = statusAt(s, t, e.at, rules);
  if (st === "completed") violate("task_already_completed", "a one-time task completes once");
  if (st === "cancelled") violate("task_cancelled", "this task was cancelled");
  if (st === "archived") violate("task_archived", "restore the task before completing it");
  if (st === "ended") violate("task_ended", "this recurring task has ended");
  if (st === "expired" || st === "gone") violate("task_expired", "the deadline has passed");

  markActivity(m, "main", e.at);
  t.completions += 1;
  if (t.stressful) {
    m.stressfulConquered += 1;
    t.stressfulCompletions += 1;
  }
  cancelPostponed(m, t);
  const lineage = m.lineages[t.key]!;
  const day = localDay(e.at, s.tzOffsetMinutes);
  if (lineage.paidDay !== day) {
    lineage.paidDay = day;
    lineage.paidToday = 0;
  }

  // Caps (ruling 39): the frequency per period, and paying completions per name per day.
  let pays = lineage.paidToday < rules.main.maxPaidPerNamePerDay;
  if (t.recurring) {
    // A completion over either cap neither pays nor counts as an occurrence.
    const p = t.recurring.period;
    pays &&= p.done < t.recurring.count;
    if (pays) p.done += 1;
  } else {
    t.status = "completed";
    t.completedAt = e.at;
  }

  let paid: { decay: number } | null = null;
  if (pays) {
    lineage.paidToday += 1;
    if (lineage.firstCompletedAt === null) {
      lineage.firstCompletedAt = e.at;
      lineage.ageMs = 0;
    }
    const decay = decayMultiplier(lineage.ageMs, rules.main.repetition);
    paid = { decay };
    const taper = rules.main.simpleDifficulties.includes(t.difficulty) ? rules.main.simpleTaper[m.realm] : 1;
    const w = workPoints(t.difficulty, t.effort, rules);
    // Qi Condensation pays Main gold but no Qi, so everyone enters Foundation on equal footing (ruling 134).
    const baseQi = m.realm === "qi_condensation" ? 0 : qiForPoints(w, rules) * decay * taper;
    t.paidBaseQi += baseQi;
    const qi = baseQi * mainQiMultiplier(s, rules);
    const gold = goldForPoints(w, rules) * decay * trainingGoldMultiplier(s, rules);
    earnQi(s, qi);
    earnGold(s, gold);
    m.earned.qi += qi;
    m.earned.gold += gold;
    if (m.deviation && DIFFICULTIES.indexOf(t.difficulty) >= DIFFICULTIES.indexOf(rules.main.comeback.minDifficulty)) {
      progressComeback(s, e.at, rules);
    }
  }
  if (t.questId !== null) {
    payQuestStage(s, t.questId, rules);
    settleQuest(s, t.questId, e, rules);
  }
  return paid;
}

/**
 * The quest bonus in stages (rulings 54, 60): after each member completes,
 * the bonus due is the cap for the completed members' days of work times
 * their own Qi; the part not yet paid is paid now. Once every member is done,
 * the total equals the cap for the whole quest.
 */
function payQuestStage(s: CultivatorState, questId: string, rules: RulesConfig): void {
  const m = s.main;
  const q = m.quests[questId]!;
  const done = q.taskIds.map((id) => m.tasks[id]!).filter((t) => t.status === "completed");
  const days = workDays(
    done.map((t) => t.effort),
    rules,
  );
  const due = done.reduce((sum, t) => sum + t.paidBaseQi, 0) * questBonusCap(days, rules);
  if (due <= q.bonusQi) return;
  const qi = (due - q.bonusQi) * mainQiMultiplier(s, rules);
  q.bonusQi = due;
  earnQi(s, qi);
  m.earned.qi += qi;
}

/**
 * When every member is completed, cancelled or failed, the quest completes
 * (ruling 61). With no member cancelled or failed it earns one item roll,
 * under the daily roll cap (ruling 52). `e` is the completing event, or null
 * when a member's failure completes the quest at a midnight.
 */
function settleQuest(s: CultivatorState, questId: string, e: { id: string; at: number; questDrop?: MainQuestDrop | undefined }, rules: RulesConfig): void {
  const m = s.main;
  const q = m.quests[questId]!;
  if (q.completedAt !== null) return;
  const members = q.taskIds.map((id) => m.tasks[id]!);
  if (members.some((t) => t.status === "open" && t.failedAt === null)) return;
  q.completedAt = e.at;
  if (q.forfeited) return;
  const days = workDays(
    members.map((t) => t.effort),
    rules,
  );

  const day = localDay(e.at, s.tzOffsetMinutes);
  if (m.rollDay !== day) {
    m.rollDay = day;
    m.rollsToday = 0;
  }
  if (m.rollsToday >= rules.main.questDrops.maxRollsPerDay) return;
  m.rollsToday += 1;
  // An outcome stored without an earned roll (e.g. after a rebalance) is ignored, as for soul drops.
  if (e.questDrop !== undefined) applyQuestDrop(s, e.questDrop);
  else m.pendingRolls[e.id] = { eventId: e.id, at: e.at, questId, chance: questDropChance(days, rules) };
}

/** An item is a potion until Roadmap part 4 adds legendary items (ruling 52). */
function applyQuestDrop(s: CultivatorState, drop: MainQuestDrop): void {
  s.main.drops[drop] += 1;
  if (drop === "gain_potion") addPotion(s, "gain");
  if (drop === "legendary_potion") addPotion(s, "legendary");
}

/**
 * Record a pending quest roll's outcome. Returns false when nothing is
 * pending for that event (a duplicate, or a rebalance that no longer earns
 * the roll): the caller flags it as an anomaly.
 */
export function onQuestDropRolled(s: CultivatorState, e: EventOf<"MainQuestDropRolled">): boolean {
  const p = s.main.pendingRolls[e.eventId];
  if (!p) return false;
  delete s.main.pendingRolls[e.eventId];
  applyQuestDrop(s, e.drop);
  return true;
}

/** Quest-completing events whose item roll is still to record, oldest first: what the server rolls on sync. */
export function pendingQuestRolls(state: CultivatorState): PendingQuestRoll[] {
  return Object.values(state.main.pendingRolls).sort((a, b) => a.at - b.at);
}

function progressComeback(s: CultivatorState, at: number, rules: RulesConfig): void {
  const m = s.main;
  const d = m.deviation!;
  const c = rules.main.comeback;
  const windowMs = c.windowDays * DAY;
  // A missed window starts the next one (ruling 34).
  while (at >= d.windowStart + windowMs) {
    d.windowStart += windowMs;
    d.done = 0;
  }
  d.done += 1;
  if (d.done >= c.tasks) {
    m.deviation = null;
    // Debt from idle tax and missed occurrences is forgiven; debt from postponed tax isn't (ruling 59).
    m.debt = { ...m.debtPostponed };
    m.comebacks += 1;
  }
}

export function onTaskCancelled(s: CultivatorState, e: EventOf<"MainTaskCancelled">, rules: RulesConfig): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  if (t.recurring) violate("archive_recurring", "a recurring task is archived, not cancelled");
  const st = statusAt(s, t, e.at, rules);
  if (st === "completed") violate("task_already_completed", "a completed task can't be cancelled");
  if (st === "cancelled") violate("task_cancelled", "this task was already cancelled");
  t.status = "cancelled";
  chargePostponed(s, t, e.at, rules);
  if (t.questId !== null) {
    s.main.quests[t.questId]!.forfeited = true;
    settleQuest(s, t.questId, e, rules);
  }
}

export function onTaskArchived(s: CultivatorState, e: EventOf<"MainTaskArchived">): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  if (!t.recurring) violate("cancel_one_time", "a one-time task is cancelled, not archived");
  if (t.status === "archived") violate("task_archived", "this task is already archived");
  // The period keeps its tally: what was owed until now is still owed at the period's end.
  t.status = "archived";
  t.archivedAt = e.at;
}

export function onTaskRestored(s: CultivatorState, e: EventOf<"MainTaskRestored">, rules: RulesConfig): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  const st = statusAt(s, t, e.at, rules);
  if (st !== "archived" && st !== "ended") violate("not_archived", "only an archived or ended task can be restored");
  checkSchedule(e.schedule, e.at, rules);
  checkName(s, t.key, t.difficulty, e.at, rules, e.taskId);
  // Repeated archive-and-restore is flagged in the integrity log; there is no archive tax (ruling 48).
  // Reaching an end date isn't a delete, so restoring an ended task never counts.
  if (st === "archived") {
    const c = rules.main.archiveChurn;
    t.restoredAt = [...t.restoredAt.filter((at) => at > e.at - c.windowDays * DAY), e.at];
    if (t.restoredAt.length >= c.restores) s.main.flags.push({ at: e.at, code: "archive_churn", id: e.taskId });
  }
  const lineage = s.main.lineages[t.key]!;
  const old = t.recurring;
  t.status = "open";
  t.archivedAt = null;
  if (e.schedule.kind === "once") {
    if (old) settlePeriod(s, t, e.at, rules);
    t.recurring = null;
    t.due = newDue(e.schedule.deadline, e.at);
    lineage.recurringTaskId = null;
    return;
  }
  const next = recurringOf(e.schedule, e.at, s.tzOffsetMinutes, old?.weekday ?? undefined);
  if (old && old.per === next.per && old.count === next.count) next.period = old.period;
  else if (old) settlePeriod(s, t, e.at, rules);
  t.recurring = next;
  t.due = null;
  lineage.recurringTaskId = e.taskId;
}

/** The fee for moving a date (ruling 221): a share of the item's base gold, free within the first hour after creation. */
export function dateMoveFee(state: CultivatorState, item: "task" | "quest", itemId: string, at: number, rules: RulesConfig = RULES_V1): number {
  const m = state.main;
  const c = rules.main.dateMove;
  let definedAt: number;
  let points: number;
  if (item === "task") {
    const t = m.tasks[itemId];
    if (!t) return 0;
    definedAt = t.definedAt;
    points = workPoints(t.difficulty, t.effort, rules);
  } else {
    const q = m.quests[itemId];
    if (!q) return 0;
    definedAt = q.due.definedAt;
    points = q.taskIds
      .map((id) => m.tasks[id]!)
      .filter((t) => t.status === "open" && t.failedAt === null)
      .reduce((sum, t) => sum + workPoints(t.difficulty, t.effort, rules), 0);
  }
  if (at - definedAt <= c.freeMinutes * MINUTE) return 0;
  return goldForPoints(points, rules) * c.goldShare;
}

/**
 * Moves a date (ruling 221): an open one-time task's deadline, an open
 * quest's deadline, or a member's own date (set when it had none). A member
 * stays on or before its quest's deadline, a quest on or after its members'
 * dates, and nothing goes past a year out. The fee is charged unless the move
 * is within the first hour; paid moves of one item past the churn count in 30
 * days are flagged in the integrity log.
 */
export function onDateMoved(s: CultivatorState, e: EventOf<"MainDateMoved">, rules: RulesConfig): void {
  const m = s.main;
  let due: Due | null;
  let moves: number[];
  if (e.item === "task") {
    const t = m.tasks[e.itemId];
    if (!t) violate("unknown_task", `task ${e.itemId} does not exist`);
    if (t.recurring) violate("date_move_recurring", "a recurring task has no date to move");
    const st = statusAt(s, t, e.at, rules);
    if (st === "expired") violate("task_expired", "the deadline has passed: buy the extension instead");
    if (st !== "open") violate(`task_${st}`, `the task is ${st}`);
    if (t.questId !== null) {
      const q = m.quests[t.questId]!;
      if (e.deadline > effectiveDeadline(q.due, s.rest, e.at)) violate("milestone_after_quest", "a member's date stays on or before the quest's deadline");
    }
    due = t.due;
    moves = t.dateMoves;
  } else {
    const q = m.quests[e.itemId];
    if (!q) violate("unknown_quest", `quest ${e.itemId} does not exist`);
    if (q.cancelledAt !== null) violate("quest_cancelled", "the quest was cancelled");
    if (q.completedAt !== null) violate("quest_completed", "the quest is completed");
    const st = dueStatus(q.due, s.rest, e.at, rules);
    if (st !== "open") violate("quest_expired", "the deadline has passed: buy the extension instead");
    for (const id of q.taskIds) {
      const t = m.tasks[id]!;
      if (t.due && t.status === "open" && t.failedAt === null && e.deadline < t.due.deadline) {
        violate("quest_before_milestone", "the quest's deadline stays on or after its members' dates");
      }
    }
    due = q.due;
    moves = q.dateMoves;
  }
  checkDeadline(e.deadline, e.at, rules);
  if (due && due.deadline === e.deadline) violate("same_date", "that is already the date");
  const fee = dateMoveFee(s, e.item, e.itemId, e.at, rules);
  if (fee > 0) {
    noPurchaseWhileDead(s);
    if (s.gold < fee) violate("insufficient_gold", `moving the date costs ${fee.toFixed(2)} gold`);
    s.gold -= fee;
    const c = rules.main.dateMove.churn;
    const kept = moves.filter((at) => at > e.at - c.windowDays * DAY);
    moves.length = 0;
    moves.push(...kept, e.at);
    if (moves.length >= c.moves) m.flags.push({ at: e.at, code: "date_churn", id: e.itemId, detail: e.item });
  }
  if (due) {
    due.deadline = e.deadline;
    due.originalMs = e.deadline - due.definedAt;
  } else {
    // A member without its own date gets one: it becomes a milestone (ruling 50).
    const t = m.tasks[e.itemId]!;
    t.due = { deadline: e.deadline, definedAt: t.definedAt, originalMs: e.deadline - t.definedAt, extended: false };
  }
}

/** Sets a task's notification time (ruling 225): free, any number of times; the date is moved by a date move. */
export function onTaskTimeSet(s: CultivatorState, e: EventOf<"MainTaskTimeSet">, rules: RulesConfig): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  const st = statusAt(s, t, e.at, rules);
  if (st !== "open" && st !== "expired") violate(`task_${st}`, `the task is ${st}`);
  checkTime(e.time, t.recurring);
  t.time = e.time ? { ...e.time } : null;
  if (e.time?.weekday !== undefined) t.recurring!.weekday = e.time.weekday;
}

/** Changes a weekly task's day (ruling 291): nothing but when it shows and notifies. */
export function onTaskWeekdaySet(s: CultivatorState, e: EventOf<"MainTaskWeekdaySet">, rules: RulesConfig): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  const st = statusAt(s, t, e.at, rules);
  if (st !== "open") violate(`task_${st}`, `the task is ${st}`);
  if (t.recurring?.per !== "week") violate("not_weekly", "only a weekly task has a day of the week");
  t.recurring.weekday = e.weekday;
}

/** ISO weekday (1 = Monday) of a local day. */
const isoWeekdayOf = (day: number) => (((day + 3) % 7) + 7) % 7 + 1;

/** Whether a recurring task's day has come this week (ruling 291): always for one that isn't weekly. */
export function weekdayReached(state: CultivatorState, taskId: string, at: number): boolean {
  const day = state.main.tasks[taskId]?.recurring?.weekday ?? null;
  return day === null || isoWeekdayOf(localDay(at, state.tzOffsetMinutes)) >= day;
}

/**
 * Corrects a task's difficulty after a completion (ruling 222): the payout
 * made stays, the new rating applies from the next completion (a recurring
 * task's next occurrences, or "Do again" of a one-time task, which shares its
 * name), and decay continues. Once per completion.
 */
export function onDifficultyCalibrated(s: CultivatorState, e: EventOf<"MainDifficultyCalibrated">): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  if (t.completions === 0) violate("calibrate_after_completion", "a difficulty is calibrated only after completing the task");
  if (t.completions <= t.calibratedAfter) violate("already_calibrated", "one calibration per completion");
  if (t.difficulty === e.difficulty) violate("same_difficulty", "that is already the difficulty");
  t.difficulty = e.difficulty;
  t.calibratedAfter = t.completions;
  s.main.lineages[t.key]!.difficulty = e.difficulty;
}

/**
 * Cancels a whole quest (ruling 223): every unfinished member is cancelled
 * and its postponed tax charged (ruling 59); the quest pays nothing more and
 * forfeits its item roll, keeping bonus stages already paid (ruling 60).
 */
export function onQuestCancelled(s: CultivatorState, e: EventOf<"MainQuestCancelled">, rules: RulesConfig): void {
  const q = s.main.quests[e.questId];
  if (!q) violate("unknown_quest", `quest ${e.questId} does not exist`);
  if (q.cancelledAt !== null) violate("quest_cancelled", "the quest was already cancelled");
  if (q.completedAt !== null) violate("quest_completed", "the quest is completed");
  if (dueStatus(q.due, s.rest, e.at, rules) === "gone") violate("quest_gone", "the quest is gone");
  for (const id of q.taskIds) {
    const t = s.main.tasks[id]!;
    if (t.status !== "open" || t.failedAt !== null) continue;
    t.status = "cancelled";
    chargePostponed(s, t, e.at, rules);
  }
  q.forfeited = true;
  q.cancelledAt = e.at;
  q.completedAt = e.at;
}

/** Adds the description an item was created without, once (ruling 224). */
export function onDescriptionAdded(s: CultivatorState, e: EventOf<"MainDescriptionAdded">): void {
  const item = describedItem(s, e.item, e.itemId);
  if (item.description !== null) violate("description_locked", "the description is locked once written");
  item.description = e.description;
  item.descriptionAddedAt = e.at;
}

function describedItem(s: CultivatorState, kind: "task" | "quest", id: string): MainTask | MainQuest {
  const item = kind === "task" ? s.main.tasks[id] : s.main.quests[id];
  if (!item) violate(`unknown_${kind}`, `${kind} ${id} does not exist`);
  return item;
}

/** Until when a description added later can still be edited or cleared, or null when it can't (ruling 246). */
export function descriptionEditableUntil(item: MainTask | MainQuest, rules: RulesConfig): number | null {
  if (item.description === null || item.descriptionAddedAt === null) return null;
  return item.descriptionAddedAt + rules.main.description.editMinutes * 60_000;
}

/** Edits or clears a description added later, free within the edit window (ruling 246, amends 224). */
export function onDescriptionEdited(s: CultivatorState, e: EventOf<"MainDescriptionEdited">, rules: RulesConfig): void {
  const item = describedItem(s, e.item, e.itemId);
  const until = descriptionEditableUntil(item, rules);
  if (until === null || e.at > until) violate("description_locked", `a description added later can be changed within ${rules.main.description.editMinutes} minutes of adding it`);
  item.description = e.description;
  if (e.description === null) item.descriptionAddedAt = null;
}

/** Turns the stressful flag on or off on an open task, free, from the next completion on (ruling 247). */
export function onStressfulSet(s: CultivatorState, e: EventOf<"MainStressfulSet">, rules: RulesConfig): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  if (statusAt(s, t, e.at, rules) !== "open") violate("task_not_open", "the flag changes on an open task");
  if (t.stressful === e.stressful) violate("stressful_unchanged", `the task is already ${e.stressful ? "" : "not "}marked stressful`);
  t.stressful = e.stressful;
  t.stressfulChanges.push({ at: e.at, stressful: e.stressful });
}

/** Corrections of locked descriptions still allowed in this journey (ruling 246). */
export function descriptionCorrectionsLeft(s: CultivatorState, rules: RulesConfig): number {
  return Math.max(0, rules.main.description.corrections - s.main.descriptionCorrections);
}

/** The one-time correction of a locked description (ruling 246): the old text stays in the log; the integrity log records it. */
export function onDescriptionCorrected(s: CultivatorState, e: EventOf<"MainDescriptionCorrected">, rules: RulesConfig): void {
  const item = describedItem(s, e.item, e.itemId);
  if (item.description === null) violate("no_description", "there is no description to correct: add one instead");
  if (descriptionCorrectionsLeft(s, rules) === 0) violate("correction_used", "the one-time description correction was already used");
  item.description = e.description;
  item.descriptionAddedAt = null;
  s.main.descriptionCorrections += 1;
  s.main.flags.push({ at: e.at, code: "description_corrected", id: e.itemId, detail: e.item });
}

export function onItemExtended(s: CultivatorState, e: EventOf<"MainItemExtended">, rules: RulesConfig): void {
  // An extension is bought: none while dead (ruling 164).
  noPurchaseWhileDead(s);
  const m = s.main;
  let due: Due;
  let points: number;
  if (e.item === "task") {
    const t = m.tasks[e.itemId];
    if (!t) violate("unknown_task", `task ${e.itemId} does not exist`);
    if (t.recurring) violate("no_extension_for_recurring", "recurring tasks never expire");
    if (t.questId !== null && !t.due) violate("extend_the_quest", "extend the quest; its unfinished tasks follow");
    if (t.status !== "open") violate(`task_${t.status}`, `the task is ${t.status}`);
    due = t.due!;
    points = workPoints(t.difficulty, t.effort, rules);
    // A milestone's extension stays on or before its quest's deadline (ruling 50).
    if (t.questId !== null && e.until > effectiveDeadline(m.quests[t.questId]!.due, s.rest, e.at)) {
      violate("milestone_after_quest", "a milestone's deadline is on or before the quest's; extend the quest first");
    }
  } else {
    const q = m.quests[e.itemId];
    if (!q) violate("unknown_quest", `quest ${e.itemId} does not exist`);
    if (q.completedAt !== null) violate("quest_completed", "the quest is completed");
    due = q.due;
    points = q.taskIds
      .map((id) => m.tasks[id]!)
      .filter((t) => t.status === "open")
      .reduce((sum, t) => sum + workPoints(t.difficulty, t.effort, rules), 0);
  }
  const st = dueStatus(due, s.rest, e.at, rules);
  if (st === "open") violate("not_expired", "only an expired task or quest can be extended");
  if (due.extended) violate("extension_used", "a task or quest gets one extension");
  if (st === "gone") violate("extension_window_closed", `the extension can be bought up to ${rules.main.extension.windowDays} days after the deadline`);
  const old = effectiveDeadline(due, s.rest, e.at);
  if (e.until <= e.at) violate("deadline_in_past", "the new deadline must be in the future");
  if (e.until - old > due.originalMs) violate("extension_too_long", "an extension is no longer than the original duration");
  const price = Math.max(rules.main.extension.minPrice, goldForPoints(points, rules));
  if (s.gold < price) violate("insufficient_gold", `the extension costs ${price} gold`);
  s.gold -= price;
  due.deadline = e.until;
  due.extended = true;
}

/**
 * "Work on this task today" (ruling 49): once per task per local day, for
 * one-time tasks of day or project effort (up to a total cap by effort) and
 * recurring tasks per week or longer; pays nothing. It counts as Main activity
 * only if a Main task was completed in the last 14 days, rest excluded
 * (ruling 56); otherwise it is logged but neither counts nor uses up the cap.
 */
export function onTaskWorkedOn(s: CultivatorState, e: EventOf<"MainTaskWorkedOn">, rules: RulesConfig): void {
  const t = s.main.tasks[e.taskId];
  if (!t) violate("unknown_task", `task ${e.taskId} does not exist`);
  const st = statusAt(s, t, e.at, rules);
  if (st !== "open") violate(`task_${st}`, `the task is ${st}`);
  const w = rules.main.workOn;
  const cap = w.capByEffort[t.effort];
  if (t.recurring) {
    if (!(w.recurringPeriods as readonly Period[]).includes(t.recurring.per)) {
      violate("work_on_not_allowed", "only recurring tasks per week or longer can be worked on without completing");
    }
  } else if (cap === undefined) {
    violate("work_on_not_allowed", "only day- or project-sized tasks can be worked on without completing");
  }
  const day = localDay(e.at, s.tzOffsetMinutes);
  if (t.workedOn.day === day) violate("already_worked_today", "a task can be worked on once a day");
  if (!t.recurring && t.workedOn.uses >= cap!) {
    violate("work_on_cap", "this task has used all its work days; complete it or split it into milestones");
  }
  t.workedOn = { day, uses: t.workedOn.uses + 1 };
  // Work-on resets the idle clock but not the work-idle one: idle tax is postponed onto this task, not cancelled (ruling 59).
  const main = s.main.paths.main;
  main.idleMs = 0;
  main.lastActivityAt = e.at;
  s.main.shieldTaskId = e.taskId;
}

function cancelPostponed(m: MainState, t: MainTask): void {
  const p = t.postponed;
  if (p.days === 0) return;
  const c = m.postponed.cancelled;
  c.qi += p.qi;
  c.gold += p.gold;
  c.days += p.days;
  t.postponed = { qi: 0, gold: 0, days: 0 };
}

/** Charge a task's postponed tax: the task was cancelled or failed (ruling 59). */
function chargePostponed(s: CultivatorState, t: MainTask, at: number, rules: RulesConfig): void {
  const p = t.postponed;
  if (p.days === 0) return;
  t.postponed = { qi: 0, gold: 0, days: 0 };
  chargeTax(s, "main", p.qi, p.gold, at, rules, true);
  const c = s.main.postponed.charged;
  c.qi += p.qi;
  c.gold += p.gold;
  c.days += p.days;
}

/** Closed-door rest pushes open deadlines back by the time spent inside (ruling 30). */
export function shiftDeadlinesAfterRest(s: CultivatorState, rest: RestLike, end: number): void {
  if (rest.kind !== "closed_door") return;
  const m = s.main;
  const shift = (due: Due) => {
    if (due.deadline >= rest.start) due.deadline += Math.max(0, end - Math.max(rest.start, due.definedAt));
  };
  for (const t of Object.values(m.tasks)) if (t.due && t.status === "open") shift(t.due);
  for (const q of Object.values(m.quests)) if (q.completedAt === null) shift(q.due);
}

// ---- Time -------------------------------------------------------------------

/** Over [from, to], a stretch with no rest and no midnight inside: decay ages, active time, idle time. */
export function advanceMain(s: CultivatorState, from: number, to: number): void {
  const m = s.main;
  const dt = to - from;
  for (const lineage of Object.values(m.lineages)) {
    if (lineage.firstCompletedAt === null) continue;
    const t = lineage.recurringTaskId === null ? null : m.tasks[lineage.recurringTaskId];
    if (t?.status === "archived") continue;
    const until = t?.recurring?.endsAt ?? Infinity;
    lineage.ageMs += Math.max(0, Math.min(to, until) - from);
  }
  for (const t of Object.values(m.tasks)) {
    const r = t.recurring;
    if (!r || t.status !== "open") continue;
    const active = Math.max(0, Math.min(to, r.endsAt ?? Infinity) - Math.max(from, r.activeFrom));
    if (active > 0) {
      r.period.activeMs += active;
      m.day.hadRecurring = true;
    }
  }
  for (const p of MAIN_PATHS) if (m.paths[p].startedAt !== null) m.paths[p].idleMs += dt;
  if (m.paths.main.startedAt !== null) m.workIdleMs += dt;
}

function occurrencesOwed(count: number, activeMs: number, periodMs: number, rules: RulesConfig): number {
  const share = (count * activeMs) / periodMs;
  return rules.main.tax.partialPeriods === "floor" ? Math.floor(share + 1e-9) : share;
}

/** Close a recurring task's period: each missed occurrence is one tick (ruling 40). */
function settlePeriod(s: CultivatorState, t: MainTask, at: number, rules: RulesConfig): void {
  const r = t.recurring!;
  const p = r.period;
  const days = periodDays(r.per, p.key);
  const owed = occurrencesOwed(r.count, p.activeMs, days * DAY, rules);
  const missed = Math.max(0, owed - Math.min(p.done, r.count));
  if (missed > 0 && s.main.paths.main.startedAt !== null) {
    const tick = rules.main.tax.main;
    const perTick = days / r.count;
    chargeTax(s, "main", tick.qi * perTick * missed, tick.gold * perTick * missed, at, rules);
    s.main.taxPaid.main.ticks += missed;
  }
  r.period = { key: periodKey(r.per, at, s.tzOffsetMinutes), done: 0, activeMs: 0 };
}

/** At each local midnight: close ended periods, then charge idle tax for the day that just ended (ruling 32). */
export function mainMidnight(s: CultivatorState, midnight: number, rules: RulesConfig): void {
  const m = s.main;
  const tz = s.tzOffsetMinutes;
  for (const t of Object.values(m.tasks)) {
    const r = t.recurring;
    if (r && periodKey(r.per, midnight, tz) !== r.period.key) settlePeriod(s, t, midnight, rules);
  }
  failExpiredTasks(s, midnight, rules);
  if (!m.day.rested) {
    const tax = rules.main.tax;
    // The cosmetic streak breaks on the idle condition, even when a recurring task replaces the idle tax with ticks (ruling 57).
    const main = m.paths.main;
    if (main.startedAt !== null) {
      m.streak.current = main.idleMs > tax.graceDays.main * DAY ? 0 : m.streak.current + 1;
      m.streak.best = Math.max(m.streak.best, m.streak.current);
    }
    for (const path of MAIN_PATHS) {
      const c = m.paths[path];
      if (c.startedAt === null || c.idleMs <= tax.graceDays[path] * DAY) continue;
      // Active recurring tasks replace Main's idle rule with ticks, so no day is taxed twice (ruling 41).
      if (path === "main" && m.day.hadRecurring) continue;
      const f = path === "main" ? 1 : tax.sideFraction;
      chargeTax(s, path, tax.main.qi * f, tax.main.gold * f, midnight, rules);
      m.taxPaid[path].idleDays += 1;
    }
    // Idle only because of work-on: the day's tax is postponed onto the task worked on (ruling 59).
    if (main.startedAt !== null && !m.day.hadRecurring && main.idleMs <= tax.graceDays.main * DAY && m.workIdleMs > tax.graceDays.main * DAY) {
      const t = m.shieldTaskId === null ? undefined : m.tasks[m.shieldTaskId];
      if (t) {
        t.postponed = { qi: t.postponed.qi + tax.main.qi, gold: t.postponed.gold + tax.main.gold, days: t.postponed.days + 1 };
        // A task already cancelled or failed charges at once.
        if (t.status === "cancelled" || t.failedAt !== null) chargePostponed(s, t, midnight, rules);
      }
    }
  }
  m.day = { rested: false, hadRecurring: false };
}

/**
 * One-time tasks past their extension window fail (ruling 61): postponed tax
 * is charged, and a failed quest member no longer blocks its quest.
 */
function failExpiredTasks(s: CultivatorState, midnight: number, rules: RulesConfig): void {
  const m = s.main;
  for (const t of Object.values(m.tasks)) {
    if (t.status !== "open" || t.recurring || t.failedAt !== null) continue;
    if (statusAt(s, t, midnight, rules) !== "gone") continue;
    t.failedAt = midnight;
    chargePostponed(s, t, midnight, rules);
    if (t.questId !== null) {
      m.quests[t.questId]!.forfeited = true;
      settleQuest(s, t.questId, { id: "", at: midnight }, rules);
    }
  }
}

// ---- Projections ------------------------------------------------------------

export interface PeriodProgress {
  done: number;
  count: number;
  per: Period;
  endsAt: number;
}

/** A recurring task's progress in the current period (e.g. 1 of 3 this week). */
export function periodProgress(state: CultivatorState, taskId: string): PeriodProgress | null {
  const r = state.main.tasks[taskId]?.recurring;
  if (!r) return null;
  return { done: r.period.done, count: r.count, per: r.per, endsAt: periodEnd(r.per, r.period.key, state.tzOffsetMinutes) };
}

export interface TaxCharge {
  path: MainPath;
  /** "postponed": idle tax a work-on moved onto a task, charged if it fails or is cancelled, cancelled by completing it (ruling 59). */
  kind: "idle" | "missed" | "postponed";
  /** When it is charged if nothing changes; null for postponed tax on a recurring task, charged only if it is cancelled. */
  at: number | null;
  qi: number;
  gold: number;
  taskId?: string;
}

/**
 * The next tax charges if nothing more is done and no rest starts: the first
 * idle-day charge per path, and each active recurring task's missed
 * occurrences at its period's end. For the in-app list.
 */
export function taxForecast(state: CultivatorState, rules: RulesConfig = RULES_V1): TaxCharge[] {
  const m = state.main;
  const tax = rules.main.tax;
  const tz = state.tzOffsetMinutes;
  const now = Math.max(state.clock, state.rest?.end ?? state.clock);
  const out: TaxCharge[] = [];
  const hasRecurring = Object.values(m.tasks).some((t) => t.recurring && statusAt(state, t, now, rules) === "open");
  for (const path of MAIN_PATHS) {
    const c = m.paths[path];
    if (c.startedAt === null || (path === "main" && hasRecurring)) continue;
    const crossing = now + Math.max(0, tax.graceDays[path] * DAY - c.idleMs);
    const f = path === "main" ? 1 : tax.sideFraction;
    out.push({ path, kind: "idle", at: nextLocalMidnight(crossing, tz), qi: tax.main.qi * f, gold: tax.main.gold * f });
  }
  if (m.paths.main.startedAt !== null) {
    for (const [taskId, t] of Object.entries(m.tasks)) {
      const r = t.recurring;
      if (!r || statusAt(state, t, now, rules) !== "open") continue;
      const end = periodEnd(r.per, r.period.key, tz);
      const activeMs = r.period.activeMs + Math.max(0, Math.min(end, r.endsAt ?? Infinity) - Math.max(now, r.activeFrom));
      const days = periodDays(r.per, r.period.key);
      const missed = Math.max(0, occurrencesOwed(r.count, activeMs, days * DAY, rules) - Math.min(r.period.done, r.count));
      if (missed > 0) {
        const k = (days / r.count) * missed;
        out.push({ path: "main", kind: "missed", at: end, qi: tax.main.qi * k, gold: tax.main.gold * k, taskId });
      }
    }
  }
  // Postponed tax per task (ruling 131): a one-time task charges it at the midnight after its extension window.
  for (const [taskId, t] of Object.entries(m.tasks)) {
    const p = t.postponed;
    if (p.days === 0 || t.status !== "open" || t.failedAt !== null) continue;
    const due = taskDue(m, t);
    let at: number | null = null;
    if (!t.recurring && due) {
      const gone = effectiveDeadline(due, state.rest, now) + (due.extended ? 0 : rules.main.extension.windowDays * DAY);
      at = nextLocalMidnight(gone, tz);
    }
    out.push({ path: "main", kind: "postponed", at, qi: p.qi, gold: p.gold, taskId });
  }
  return out.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
}

export interface DeviationStatus {
  since: number;
  windowEndsAt: number;
  done: number;
  needed: number;
  debt: { qi: number; gold: number };
}

/** Qi deviation and the comeback quest's progress in its current window, or null. */
export function deviationStatus(state: CultivatorState, rules: RulesConfig = RULES_V1): DeviationStatus | null {
  const d = state.main.deviation;
  if (!d) return null;
  const windowMs = rules.main.comeback.windowDays * DAY;
  let start = d.windowStart;
  let done = d.done;
  while (state.clock >= start + windowMs) {
    start += windowMs;
    done = 0;
  }
  return { since: d.since, windowEndsAt: start + windowMs, done, needed: rules.main.comeback.tasks, debt: { ...state.main.debt } };
}

export interface StaleTask {
  taskId: string;
  name: string;
  /** Current payout as a fraction of full value. */
  multiplier: number;
}

/** Open tasks paying less than full value: the avatar's "I need to make it harder" warning. */
export function staleTasks(state: CultivatorState, rules: RulesConfig = RULES_V1): StaleTask[] {
  const out: StaleTask[] = [];
  for (const [taskId, t] of Object.entries(state.main.tasks)) {
    if (statusAt(state, t, state.clock, rules) !== "open") continue;
    const multiplier = decayMultiplier(state.main.lineages[t.key]?.ageMs ?? 0, rules.main.repetition);
    if (multiplier < 1) out.push({ taskId, name: t.name, multiplier });
  }
  return out.sort((a, b) => a.multiplier - b.multiplier);
}

/** Push alerts for open quests at 72, 48, 24 and 1 hour before the deadline. */
export function questDeadlineAlerts(state: CultivatorState, rules: RulesConfig = RULES_V1): { questId: string; at: number; hoursLeft: number }[] {
  const out: { questId: string; at: number; hoursLeft: number }[] = [];
  for (const [questId, q] of Object.entries(state.main.quests)) {
    if (q.completedAt !== null || dueStatus(q.due, state.rest, state.clock, rules) !== "open") continue;
    // During closed-door rest the deadline keeps moving; alerts are projected from where it would stand at the rest's end.
    const deadline = state.rest ? effectiveDeadline(q.due, state.rest, state.rest.end) : q.due.deadline;
    for (const h of rules.main.questDeadlineAlertHours) {
      const at = deadline - h * HOUR;
      if (at >= state.clock) out.push({ questId, at, hoursLeft: h });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}


/**
 * Timed tasks' notifications from `from` to `until` (ruling 225): a one-time
 * task (a quest member included) on its deadline's local date; a daily task
 * every day; a weekly one on its weekday and a monthly one on its day of the
 * month (the month's last day when shorter), none without it; a yearly one
 * never. A recurring task whose current period is already done skips the
 * rest of that period. Quiet hours and rest are applied by the push plan.
 */
export function taskTimeAlerts(state: CultivatorState, from: number, until: number, rules: RulesConfig = RULES_V1): { taskId: string; at: number; ignoreQuiet?: true }[] {
  const tz = state.tzOffsetMinutes;
  const start = (day: number) => day * DAY - tz * MINUTE;
  const out: { taskId: string; at: number; ignoreQuiet?: true }[] = [];
  for (const [taskId, t] of Object.entries(state.main.tasks)) {
    const time = t.time;
    if (!time || statusAt(state, t, state.clock, rules) !== "open") continue;
    const r = t.recurring;
    if (!r) {
      const due = taskDue(state.main, t);
      if (!due) continue;
      const at = start(localDay(effectiveDeadline(due, state.rest, state.clock), tz)) + time.minutes * MINUTE;
      if (at >= from && at <= until) out.push({ taskId, at, ...(time.ignoreQuiet ? { ignoreQuiet: true as const } : {}) });
      continue;
    }
    if (r.per === "year" || (r.per === "month" && time.monthDay === undefined)) continue;
    for (let day = localDay(from, tz); day <= localDay(until, tz); day++) {
      const at = start(day) + time.minutes * MINUTE;
      if (at < from || at > until || at < r.activeFrom || (r.endsAt !== null && at >= r.endsAt)) continue;
      const date = new Date(day * DAY);
      if (r.per === "week" && isoWeekdayOf(day) !== r.weekday) continue;
      if (r.per === "month") {
        const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
        if (date.getUTCDate() !== Math.min(time.monthDay!, last)) continue;
      }
      // The current period is already done: nothing to remind until the next one.
      if (periodKey(r.per, at, tz) === r.period.key && r.period.done >= r.count) continue;
      out.push({ taskId, at, ...(time.ignoreQuiet ? { ignoreQuiet: true as const } : {}) });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The cosmetic cultivation streak (ruling 57): no rewards attached. */
export function cultivationStreak(state: CultivatorState): { current: number; best: number } {
  return { ...state.main.streak };
}
