import type { BodyActivityKind, EventOf, Evidence, GameEvent, GearSlot, RoulettePrize, SoulDrop } from "@cultivation/schema";
import { RULES_V1, TIERS, type RulesConfig, type Tier } from "./config.js";
import { RuleViolation, violate } from "./errors.js";
import {
  advanceSoul,
  endOfDay,
  initialSoul,
  onDemonCreated,
  onDemonDeleted,
  onDemonRenamed,
  onQuestCompleted,
  onQuestDefined,
  onSoulTaskLogged,
  onSoulActivityDefined,
  onSoulActivityArchived,
  crossCreditAttack,
  earnRolls,
  settleRolls,
  onDropRolled as onSoulDropRolled,
  type SoulPolarity,
  type SoulState,
} from "./soul.js";
import { DAY, WEEK, localDay, nextLocalMidnight } from "./time.js";
import { addPotion, earnGold, earnQi, goldMultiplier, potionKind, qiMultiplier, trainingGoldMultiplier } from "./economy.js";
import {
  advanceMain,
  decayMultiplier,
  initialMain,
  mainMidnight,
  markActivity,
  onInterviewAnswered,
  onItemExtended,
  onMainQuestDefined,
  onQuestDropRolled,
  onTaskArchived,
  onTaskCancelled,
  onTaskCompleted,
  onTaskDefined,
  onTaskRestored,
  onTaskWorkedOn,
  onDateMoved,
  onTaskTimeSet,
  onTaskWeekdaySet,
  onDifficultyCalibrated,
  onQuestCancelled,
  onDescriptionAdded,
  onDescriptionEdited,
  onDescriptionCorrected,
  onStressfulSet,
  onQuestMemberAdded,
  shiftDeadlinesAfterRest,
  type MainState,
} from "./main.js";
import { chargeVacation, onPotionBought } from "./shop.js";
import { initialNarrative, onAvatarPicked, onChapterWritten, onDaoNameSet, onStorytellerSharingSet, type NarrativeState } from "./narrative.js";
import { initialScriptures, onScriptureBought, onScriptureRead, syncScriptures, type ScripturesState } from "./scriptures.js";
import { gearMidnight, grantLegendary, initialGear, legendarySlotOutcome, onGearBought, onGearEquipped, onGearRepaired, onGearSold, onGearUnequipped, syncGear, type GearState } from "./gear.js";
import { initialClass, onClassChosen, onClassDropRolled, onWearableUsed, classCovers, type ClassState } from "./class.js";
import {
  advanceProgress,
  initialProgress,
  onAreaDecided,
  onAreasLocked,
  onBreakthroughRolled,
  onCoreFormed,
  onSetLocked,
  onDisciplinesStudied,
  onOwnDisciplineDescribed,
  onOwnDisciplineNamed,
  onRepented,
  checkRevival,
  clampWhileDead,
  deathSnapshot,
  loseItems,
  onRealmOverride,
  progressMidnight,
  type ProgressState,
} from "./realm.js";
import {
  flagRestNearDeadlines,
  initialTribulations,
  onTribulationClaimed,
  onTribulationCompleted,
  onTribulationEvidenceAdded,
  onTribulationDeclared,
  onTribulationDeleted,
  onTribulationDropRolled,
  onTribulationEdited,
  onTribulationRescheduled,
  settleOverdueTribulations,
  shiftTribulationsAfterRest,
  tribulationMidnight,
  type TribulationState,
} from "./tribulation.js";

// ---- State --------------------------------------------------------------------

export interface TierChange {
  at: number;
  from: Tier;
  to: Tier;
  reason: "promoted" | "demoted";
}

export interface RestPeriod {
  kind: "vacation" | "closed_door";
  start: number;
  /** Planned end, shortened if RestEnded arrives first. */
  end: number;
}

/** A Body skill (rulings 219, 252): its ranks, lowest first, the last being mastery. */
export interface Skill {
  name: string;
  ranks: string[];
  rank: number | null;
  evidence: Evidence | null;
  definedAt: number;
  /** When a rank-up last paid gold (ruling 253), or null. */
  rankPaidAt: number | null;
  /** The Body discipline it was defined under (ruling 259); null for skills defined before. */
  discipline: string | null;
}

export interface CultivatorState {
  rulesVersion: string;
  created: boolean;
  /** The cultivator's user id, from CultivatorCreated; it seeds the gear damage pick (ruling 144). */
  userId: string;
  name: string;
  tzOffsetMinutes: number;
  /** Last instant the state has been advanced to. Events must not go back in time. */
  clock: number;
  gold: number;
  qi: number;
  companion: {
    tier: Tier;
    food: number;
    /** A keep pet wearable holds the companion's tier until then: no food loss, no demotion; promotions still work (ruling 118). */
    tierKeptUntil: number | null;
    /** First paying completion of each activity version (repetition decay). */
    firstCompletedAt: Record<string, number>;
    /** Decay age of each activity version: time since its first paying completion, rest excluded (ruling 19). */
    ageMs: Record<string, number>;
    /** Local day key and routines counted that day (daily cap). */
    routineDay: number;
    routinesToday: number;
    /** Local day the Lion was last petted (ruling 127). */
    pettedDay: number;
  };
  tierHistory: TierChange[];
  activities: Record<string, { name: string; kind: BodyActivityKind }>;
  skills: Record<string, Skill>;
  /** Timestamps of each skill mastery, in order. */
  masteries: number[];
  /** Halo tickets: from masteries, and from halo pet wearables (a legendary one carries its own `bonus`; ruling 177). */
  haloTickets: { grantedAt: number; expiresAt: number; bonus?: number }[];
  rest: RestPeriod | null;
  closedDoorLog: RestPeriod[];
  /** Vacations taken, for the 30-days-per-91 cap (ruling 161); an early end shortens the entry. */
  vacationLog: RestPeriod[];
  /** Gold spent in the shop on potions and vacations, for the simulator and the app. */
  shopSpent: { potions: number; vacations: number };
  goldenTickets: number;
  /** Notification preferences (rulings 128-129): the reminder's local time (null: the default) and quiet hours. */
  prefs: { reminderMinutes: number | null; quiet: { start: number; end: number } | null };
  /**
   * Potions by kind (ruling 58); a drunk gain potion is active until
   * `gainPotionUntil`, and a drunk legendary potion stays armed until the next
   * realm breakthrough's legendary roll (ruling 151). Legendary items are
   * gear (ruling 176), in `gear`.
   */
  inventory: {
    gainPotions: number;
    legendaryPotions: number;
    legendaryPotionArmed: boolean;
    gainPotionUntil: number | null;
    scales: number;
    wings: boolean;
    /** Class wearables held (ruling 118), and their legendary versions (ruling 177). */
    soulWearables: number;
    petKeepWearables: number;
    petHaloWearables: number;
    legendarySoulWearables: number;
    legendaryPetKeepWearables: number;
    legendaryPetHaloWearables: number;
  };
  soul: SoulState;
  main: MainState;
  tribulations: TribulationState;
  /** Realm level, areas and progression history (part 3); the realm itself is `main.realm`. */
  progress: ProgressState;
  /** The class, its changes and its drops (part 4). */
  class: ClassState;
  /** Base gear: worn, stash, robes given (rulings 137-145). */
  gear: GearState;
  /** Scriptures unlocked, bought and read (rulings 268, 278); nothing in the game takes them back. */
  scriptures: ScripturesState;
  /** What the storyteller may read and how it names the cultivator (rulings 262, 265, 266). */
  narrative: NarrativeState;
  /** Things that should be impossible (e.g. a second set of wings); flagged, never silently fixed. */
  anomalies: { at: number; code: string; detail?: string }[];
}

export function initialState(rules: RulesConfig = RULES_V1): CultivatorState {
  return {
    rulesVersion: rules.version,
    created: false,
    userId: "",
    name: "",
    tzOffsetMinutes: 0,
    clock: 0,
    gold: 0,
    qi: 0,
    companion: {
      tier: "turtle",
      food: rules.tiers.turtle.capacity * rules.tierStartFraction,
      tierKeptUntil: null,
      firstCompletedAt: {},
      ageMs: {},
      routineDay: -1,
      routinesToday: 0,
      pettedDay: -1,
    },
    tierHistory: [],
    activities: {},
    skills: {},
    masteries: [],
    haloTickets: [],
    rest: null,
    closedDoorLog: [],
    vacationLog: [],
    shopSpent: { potions: 0, vacations: 0 },
    goldenTickets: 0,
    prefs: { reminderMinutes: null, quiet: null },
    inventory: {
      gainPotions: 0,
      legendaryPotions: 0,
      legendaryPotionArmed: false,
      gainPotionUntil: null,
      scales: 0,
      wings: false,
      soulWearables: 0,
      petKeepWearables: 0,
      petHaloWearables: 0,
      legendarySoulWearables: 0,
      legendaryPetKeepWearables: 0,
      legendaryPetHaloWearables: 0,
    },
    soul: initialSoul(),
    main: initialMain(),
    tribulations: initialTribulations(),
    progress: initialProgress(),
    class: initialClass(),
    gear: initialGear(),
    scriptures: initialScriptures(),
    narrative: initialNarrative(),
    anomalies: [],
  };
}

// ---- Helpers --------------------------------------------------------------------

/**
 * Body value multiplier for an activity version whose decay age (active time
 * since its first paying completion, rest excluded) is `ageMs`: full value
 * for `fullValueWeeks`, then one step of `weeklyLoss` at the start of each
 * further week, down to `floor`.
 */
export function repetitionMultiplier(ageMs: number, rules: RulesConfig = RULES_V1): number {
  return decayMultiplier(ageMs, rules.repetition);
}

export function haloVisible(state: CultivatorState, now: number, rules: RulesConfig = RULES_V1): boolean {
  const last = state.masteries.at(-1);
  return last !== undefined && now < last + rules.halo.visibleDays * DAY;
}

export function activeHaloTickets(state: CultivatorState, now: number): number {
  return state.haloTickets.filter((t) => now < t.expiresAt).length;
}

/** When the halo stops showing (30 days after the last mastery), or null when it isn't showing. */
export function haloVisibleUntil(state: CultivatorState, now: number, rules: RulesConfig = RULES_V1): number | null {
  const last = state.masteries.at(-1);
  if (last === undefined) return null;
  const until = last + rules.halo.visibleDays * DAY;
  return now < until ? until : null;
}

/** Halo tickets ready now, the one expiring first first (it is the one a roll spends; ruling 97). */
export function readyHaloTickets(state: CultivatorState, now: number): { grantedAt: number; expiresAt: number; bonus?: number }[] {
  return state.haloTickets.filter((t) => now < t.expiresAt).sort((a, b) => a.expiresAt - b.expiresAt);
}

/**
 * When the companion's food will fall to `fraction` of its meter, assuming no
 * new activity and no rest. Null for the Turtle (it never leaves) or when it
 * is already below. Used to schedule the "companion hungry" local notification.
 */
export function companionAlertAt(state: CultivatorState, fraction = 0.05, rules: RulesConfig = RULES_V1): number | null {
  const c = state.companion;
  if (c.tier === "turtle") return null;
  const t = rules.tiers[c.tier];
  const target = t.capacity * fraction;
  if (c.food <= target) return null;
  const msPerTreat = WEEK / t.weeklyLoss;
  const restEnd = state.rest ? state.rest.end : state.clock;
  return Math.max(state.clock, restEnd) + Math.ceil((c.food - target) * msPerTreat);
}

export type DemonAlertKind = "near_violet" | "violet" | "black" | "broken" | "near_revival" | "revival";

export interface DemonAlert {
  demonId: string;
  kind: DemonAlertKind;
  /** When the demon's HP is projected to reach the threshold. */
  at: number;
  hp: number;
}

/**
 * When each demon will reach each alert threshold, assuming no new events and
 * no rest beyond the current one, at the current soul color's growth rate (the
 * color can change at midnight, so reproject after each day's evaluation).
 * Thresholds: within the alert margin of 70% and of reviving, and the Violet
 * (70%), Black (80%) and Broken (90%) lines. Only future crossings, soonest
 * first. Used to schedule the soul push notifications and awakening alerts.
 */
export function demonAlerts(state: CultivatorState, rules: RulesConfig = RULES_V1): DemonAlert[] {
  const r = rules.soul;
  const w = r.weakening;
  const hpPerDay = r.passive.hpPerDay * r.passive.colorMultiplier[state.soul.color];
  if (hpPerDay <= 0) return [];
  const start = Math.max(state.clock, state.rest ? state.rest.end : state.clock);
  const awake: [DemonAlertKind, number][] = [
    ["near_violet", w.violet - r.alertMargin],
    ["violet", w.violet],
    ["black", w.black],
    ["broken", w.broken],
  ];
  const alerts: DemonAlert[] = [];
  for (const [demonId, d] of Object.entries(state.soul.demons)) {
    const thresholds: [DemonAlertKind, number][] = d.defeated
      ? [["near_revival", r.reviveHp - r.alertMargin], ["revival", r.reviveHp], ...awake]
      : awake;
    const growthStart = start + Math.max(0, r.passive.graceDays * DAY - d.idleMs);
    for (const [kind, hp] of thresholds) {
      if (d.hp >= hp) continue;
      alerts.push({ demonId, kind, hp, at: growthStart + Math.ceil(((hp - d.hp) * DAY) / hpPerDay) });
    }
  }
  return alerts.sort((a, b) => a.at - b.at);
}

function tierIndex(t: Tier): number {
  return TIERS.indexOf(t);
}

function changeTier(s: CultivatorState, to: Tier, at: number, reason: "promoted" | "demoted", rules: RulesConfig) {
  const from = s.companion.tier;
  s.companion.tier = to;
  s.companion.food = rules.tiers[to].capacity * rules.tierStartFraction;
  s.tierHistory.push({ at, from, to, reason });
}

// ---- Time ------------------------------------------------------------------------

/**
 * Move the state forward to `to`: food decays and demons grow continuously,
 * the companion demotes when its meter empties, the soul color is evaluated at
 * each local midnight, and rest pauses food loss, demon growth, the soul
 * color and the Golden clock. Pure function of (state, to, rules); no clock,
 * no randomness.
 */
function advanceMut(s: CultivatorState, to: number, rules: RulesConfig): void {
  if (to < s.clock) violate("out_of_order", `cannot move from ${s.clock} back to ${to}`);
  if (!s.created) {
    s.clock = to;
    return;
  }
  let cur = s.clock;
  while (cur < to) {
    // Stop at every local midnight so the soul color (and with it the demon growth rate) is fixed within a stretch.
    const dayEnd = nextLocalMidnight(cur, s.tzOffsetMinutes);
    let stop = Math.min(to, dayEnd);
    if (s.rest) {
      stop = Math.min(stop, s.rest.end);
      s.main.day.rested = true;
    } else {
      advanceCompanion(s, cur, stop, rules);
      advanceBodyAge(s, cur, stop);
      advanceSoul(s.soul, cur, stop, rules);
      advanceMain(s, cur, stop);
    }
    cur = stop;
    if (s.rest && cur >= s.rest.end) {
      shiftDeadlinesAfterRest(s, s.rest, s.rest.end);
      shiftTribulationsAfterRest(s, s.rest, s.rest.end);
      s.rest = null;
    }
    // Periods close and tax is charged at every midnight (a day with rest is never taxed).
    if (cur === dayEnd) {
      // Read before mainMidnight starts the next day.
      const rested = s.main.day.rested;
      mainMidnight(s, cur, rules);
      tribulationMidnight(s, cur, rules);
      // The companion damages one worn item a day, never on a day with rest (ruling 144).
      gearMidnight(s, cur, rested, rules);
      progressMidnight(s, cur, rules);
    }
    // Rest freezes the soul color; a midnight that ends the rest is evaluated.
    if (cur === dayEnd && !s.rest) endOfDay(s.soul, cur, rules);
  }
  s.clock = to;
}

/** Body decay ages over [from, to], a stretch with no rest. */
function advanceBodyAge(s: CultivatorState, from: number, to: number): void {
  const ages = s.companion.ageMs;
  for (const id of Object.keys(s.companion.firstCompletedAt)) ages[id] = (ages[id] ?? 0) + (to - from);
}

/** Food loss over [from, to], a stretch with no rest. */
function advanceCompanion(s: CultivatorState, from: number, to: number, rules: RulesConfig): void {
  let cur = from;
  while (cur < to) {
    const c = s.companion;
    const t = rules.tiers[c.tier];
    const perMs = t.weeklyLoss / WEEK;
    // A kept companion loses no food until the pet wearable's effect ends (ruling 118).
    if (c.tierKeptUntil !== null && cur < c.tierKeptUntil) {
      cur = Math.min(to, c.tierKeptUntil);
      continue;
    }
    const dt = to - cur;
    if (c.tier === "turtle") {
      c.food = Math.max(0, c.food - perMs * dt);
      cur = to;
      continue;
    }
    const msToEmpty = c.food / perMs;
    if (msToEmpty > dt) {
      c.food -= perMs * dt;
      cur = to;
    } else {
      cur += Math.ceil(msToEmpty);
      const lower = TIERS[tierIndex(c.tier) - 1] as Tier;
      changeTier(s, lower, cur, "demoted", rules);
    }
  }
}

// ---- Event handlers --------------------------------------------------------------

type Handler<T extends GameEvent["type"]> = (s: CultivatorState, e: EventOf<T>, rules: RulesConfig) => void;

const onCreated: Handler<"CultivatorCreated"> = (s, e) => {
  if (s.created) violate("already_created", "cultivator already exists");
  s.created = true;
  s.narrative.startedAt = e.at;
  s.userId = e.userId;
  s.name = e.name;
  s.tzOffsetMinutes = e.tzOffsetMinutes;
};

const onActivityDefined: Handler<"BodyActivityDefined"> = (s, e) => {
  if (s.activities[e.activityId]) violate("duplicate_activity", `activity ${e.activityId} already defined`);
  s.activities[e.activityId] = { name: e.name, kind: e.kind };
};

const onActivityLogged: Handler<"BodyActivityLogged"> = (s, e, rules) => {
  const activity = s.activities[e.activityId];
  if (!activity) violate("unknown_activity", `activity ${e.activityId} is not defined`);
  const c = s.companion;
  // Any logged activity counts against the Body tax, even one over the routine cap (ruling 31).
  markActivity(s.main, "body", e.at);

  // Over the daily cap the routine is still a fact, but it pays nothing.
  if (activity.kind === "routine" && !takeRoutineSlot(s, e.at, rules)) return;

  if (c.firstCompletedAt[e.activityId] === undefined) {
    c.firstCompletedAt[e.activityId] = e.at;
    c.ageMs[e.activityId] = 0;
  }
  payTraining(s, activity.kind, repetitionMultiplier(c.ageMs[e.activityId] ?? 0, rules), e.at, rules);
};

/** Count a routine against the daily cap; false when the cap is reached. */
function takeRoutineSlot(s: CultivatorState, at: number, rules: RulesConfig): boolean {
  const c = s.companion;
  const day = localDay(at, s.tzOffsetMinutes);
  if (day !== c.routineDay) {
    c.routineDay = day;
    c.routinesToday = 0;
  }
  if (c.routinesToday >= rules.routinesPerDayCap) return false;
  c.routinesToday += 1;
  return true;
}

/**
 * Pay a Body activity's gold and feed its treats (scaled by repetition),
 * promoting the companion. During any rest the food meter is frozen both
 * ways: no decay and no treats, so rest can't buy tiers; the gold still pays
 * (ruling 167).
 */
function payTraining(s: CultivatorState, kind: BodyActivityKind, rep: number, at: number, rules: RulesConfig): void {
  const c = s.companion;
  // Gold uses the multiplier of the tier the activity was done in.
  earnGold(s, rules.gold[kind] * rep * trainingGoldMultiplier(s, rules));

  if (s.rest !== null && at < s.rest.end) return;
  c.food += rules.treats[kind] * rep;
  while (c.tier !== "lion" && c.food >= rules.tiers[c.tier].capacity) {
    const higher = TIERS[tierIndex(c.tier) + 1] as Tier;
    changeTier(s, higher, at, "promoted", rules);
  }
  if (c.tier === "lion") {
    const cap = rules.tiers.lion.capacity;
    if (c.food >= cap) {
      c.food = cap;
      if (kind === "routine") s.goldenTickets += 1;
    }
  }
}

/**
 * Cross-path credit for a paying completion of a tagged Main task (rulings
 * 116, 124): a Body routine's treats and gold under the daily routine cap,
 * and one positive task's damage to the chosen demon (no soul drop roll),
 * each counting as activity for the tax. Tags the current class doesn't
 * allow are ignored. The Main task's repetition decay scales the routine.
 */
function crossCredit(s: CultivatorState, taskId: string, at: number, decay: number, rules: RulesConfig): void {
  const t = s.main.tasks[taskId]!;
  const covers = classCovers(s, rules);
  if (t.crossBody && covers.body) {
    markActivity(s.main, "body", at);
    if (takeRoutineSlot(s, at, rules)) payTraining(s, "routine", decay, at, rules);
  }
  if (t.crossSoulDemonId !== null && covers.soul && s.soul.demons[t.crossSoulDemonId]) {
    markActivity(s.main, "soul", at);
    crossCreditAttack(s.soul, t.crossSoulDemonId, at, rules);
  }
}

/** A skill's name as compared for uniqueness (ruling 252): trimmed, ignoring case. */
const skillKey = (name: string) => name.trim().toLowerCase();

/** The skill already named `name` (trimmed, ignoring case), if any (ruling 252): the form warns before saving. */
export function skillNamed(state: CultivatorState, name: string): Skill | null {
  const key = skillKey(name);
  return Object.values(state.skills).find((sk) => skillKey(sk.name) === key) ?? null;
}

const onSkillDefined: Handler<"SkillDefined"> = (s, e, rules) => {
  if (s.skills[e.skillId]) violate("duplicate_skill", `skill ${e.skillId} already defined`);
  // From the rule's date on (ruling 252): earlier duplicates and one-rank skills replay as they were.
  if (e.at >= rules.skills.rulesFrom) {
    if (skillNamed(s, e.name)) violate("skill_name_in_use", `you already have a skill named '${e.name.trim()}'`);
    if (e.ranks.length < rules.skills.minRanks) violate("too_few_ranks", `a skill needs at least ${rules.skills.minRanks} ranks`);
    if (e.ranks.length > rules.skills.maxRanks) violate("too_many_ranks", `a skill has at most ${rules.skills.maxRanks} ranks`);
  }
  // A new skill is defined under the current Body discipline (ruling 259).
  if (e.discipline !== undefined && e.discipline !== s.progress.areas.body) {
    violate("not_current_discipline", `a new skill is defined under your current Body discipline (${s.progress.areas.body ?? "none decided"})`);
  }
  s.skills[e.skillId] = { name: e.name, ranks: [...e.ranks], rank: null, evidence: null, definedAt: e.at, rankPaidAt: null, discipline: e.discipline ?? null };
};

/** When the skill's next new rank pays again (ruling 253): a week after the last paid one, or now. */
export function rankUpPaysAt(skill: Skill, rules: RulesConfig): number {
  return skill.rankPaidAt === null ? -Infinity : skill.rankPaidAt + rules.skills.rankUpCooldownDays * DAY;
}

const onRankAchieved: Handler<"SkillRankAchieved"> = (s, e, rules) => {
  const skill = s.skills[e.skillId];
  if (!skill) violate("unknown_skill", `skill ${e.skillId} is not defined`);
  if (e.rankIndex >= skill.ranks.length) violate("rank_out_of_range", `skill has ${skill.ranks.length} ranks`);
  const current = skill.rank ?? -1;
  if (e.rankIndex < current) violate("rank_never_lost", "ranks are never lost; a lower rank cannot be recorded");
  if (e.rankIndex === current) {
    // Same rank: only the evidence can be updated (e.g. a better video).
    if (!e.evidence) violate("rank_not_higher", "same rank recorded without new evidence");
    skill.evidence = e.evidence;
    return;
  }
  skill.rank = e.rankIndex;
  skill.evidence = e.evidence ?? null;
  // A new rank pays gold, once per skill per rolling week (ruling 253); while dead the clamp takes it back.
  if (e.at >= rules.skills.rulesFrom && rankUpPaysAt(skill, rules) <= e.at) {
    earnGold(s, rules.skills.rankUpGold * trainingGoldMultiplier(s, rules));
    skill.rankPaidAt = e.at;
  }
  if (e.rankIndex === skill.ranks.length - 1) {
    // A quick mastery is logged, never penalized (ruling 252).
    if (e.at >= rules.skills.rulesFrom && e.at - skill.definedAt < rules.skills.quickMasteryDays * DAY) {
      s.main.flags.push({ at: e.at, code: "quick_mastery", id: e.skillId });
    }
    s.masteries.push(e.at);
    s.haloTickets.push({ grantedAt: e.at, expiresAt: e.at + rules.halo.ticketDays * DAY });
  }
};

const onRestStarted: Handler<"RestStarted"> = (s, e, rules) => {
  if (s.rest) violate("already_resting", "a rest period is already active");
  if (e.until <= e.at) violate("rest_ends_before_start", "rest must end after it starts");
  const days = Math.ceil((e.until - e.at) / DAY);

  if (e.destination !== undefined && e.kind !== "vacation") violate("destination_not_vacation", "only a vacation has a destination");
  if (e.kind === "vacation") {
    const before = s.gold;
    chargeVacation(s, e.at, e.until, rules);
    s.shopSpent.vacations += before - s.gold;
  } else {
    const r = rules.rest;
    // The oath, from the version that requires it (ruling 173); earlier closed-door events replay without it.
    if (e.at >= r.closedDoorOathFrom && e.oath === undefined) violate("oath_required", "closed-door cultivation needs the oath");
    if (days > r.closedDoorMaxDays) violate("closed_door_too_long", `closed-door cultivation is capped at ${r.closedDoorMaxDays} days`);
    const windowStart = e.at - r.closedDoorWindowDays * DAY;
    const used = s.closedDoorLog.reduce((sum, p) => sum + Math.max(0, p.end - Math.max(p.start, windowStart)), 0);
    if (used + (e.until - e.at) > r.closedDoorMaxDaysPerWindow * DAY) {
      violate("closed_door_quota", `at most ${r.closedDoorMaxDaysPerWindow} closed-door days per ${r.closedDoorWindowDays} days`);
    }
  }
  const period: RestPeriod = { kind: e.kind, start: e.at, end: e.until };
  if (e.kind === "closed_door") {
    flagRestNearDeadlines(s, e.at, rules);
    // Right after a vacation: logged, never penalized (ruling 173, like ruling 86).
    const lastVacation = s.vacationLog.at(-1);
    const sinceVacation = lastVacation ? e.at - lastVacation.end : Infinity;
    if (sinceVacation >= 0 && sinceVacation <= rules.rest.closedDoorAfterVacationHours * 60 * 60 * 1000) {
      s.main.flags.push({ at: e.at, code: "closed_door_after_vacation", id: String(lastVacation!.start) });
    }
  }
  s.rest = period;
  if (e.kind === "closed_door") s.closedDoorLog.push({ ...period });
  else s.vacationLog.push({ ...period });
};

const onRestEnded: Handler<"RestEnded"> = (s, e) => {
  if (!s.rest) violate("not_resting", "no active rest period");
  shiftDeadlinesAfterRest(s, s.rest, e.at);
  shiftTribulationsAfterRest(s, s.rest, e.at);
  if (s.rest.kind === "closed_door") {
    const log = s.closedDoorLog.at(-1);
    if (log) log.end = e.at;
  } else {
    const log = s.vacationLog.at(-1);
    if (log) log.end = Math.min(log.end, e.at);
  }
  s.rest = null;
};

const onRouletteSpun: Handler<"RouletteSpun"> = (s, e, rules) => {
  if (s.goldenTickets < 1) violate("no_golden_ticket", "a golden ticket is required");
  s.goldenTickets -= 1;
  const inv = s.inventory;
  switch (e.prize) {
    case "gold":
      earnGold(s, rules.roulette.goldPrize * goldMultiplier(s, rules));
      break;
    case "qi":
      earnQi(s, rules.roulette.qiPrize * qiMultiplier(s, rules));
      break;
    case "gain_potion":
      addPotion(s, "gain");
      break;
    case "legendary_potion":
      addPotion(s, "legendary");
      break;
    case "legendary":
      // Legendary gear of the current realm, at most one per 365 days from the roulette; else the gold prize (ruling 176).
      grantLegendary(s, { key: e.id, at: e.at, realm: s.main.realm, slot: e.slot, source: "roulette", goldInstead: () => payGold(s, rules.roulette.goldPrize * goldMultiplier(s, rules)) }, rules);
      break;
    case "scale":
      inv.scales += 1;
      if (inv.scales >= rules.scales.forWings) {
        if (inv.wings) s.anomalies.push({ at: e.at, code: "second_wings" });
        else inv.wings = true;
        inv.scales -= rules.scales.forWings;
      }
      break;
  }
};

/** Earn gold and return the amount (debt is repaid first, as with every gain). */
function payGold(s: CultivatorState, amount: number): number {
  earnGold(s, amount);
  return amount;
}

/** Earn a task event's drop rolls, settle any stored outcomes, and apply them. */
function rollSoulDrops(
  s: CultivatorState,
  e: { id: string; at: number },
  polarity: SoulPolarity,
  wanted: number,
  stored: readonly SoulDrop[] | undefined,
  slots: readonly GearSlot[] | undefined,
  rules: RulesConfig,
): void {
  const earned = earnRolls(s.soul, localDay(e.at, s.tzOffsetMinutes), polarity, wanted, rules);
  applySoulDrops(s, e, settleRolls(s.soul, e.id, e.at, polarity, earned, stored), slots, rules);
}

/** Apply one event's soul drops; its n-th "legendary" takes the n-th stored slot and is keyed by the event id and n. */
function applySoulDrops(s: CultivatorState, e: { id: string; at: number }, drops: readonly SoulDrop[], slots: readonly GearSlot[] | undefined, rules: RulesConfig): void {
  let n = 0;
  for (const drop of drops) {
    const key = drop === "legendary" && n > 0 ? `${e.id}|${n}` : e.id;
    applySoulDrop(s, drop, rules, { key, at: e.at, slot: drop === "legendary" ? slots?.[n] : undefined });
    if (drop === "legendary") n += 1;
  }
}

const onDropRolled: Handler<"SoulDropRolled"> = (s, e, rules) => {
  const drops = onSoulDropRolled(s.soul, e);
  // Nothing pending: a duplicate roll, or one a rebalance no longer earns. Flagged, never applied.
  if (drops === null) s.anomalies.push({ at: e.at, code: "orphan_drop_roll" });
  else applySoulDrops(s, e, drops, e.legendarySlots, rules);
};

/** Drink a gain potion (ruling 58): +10% gold and Qi for 24 hours, one active at a time. */
/** Pet the Lion once a local day for a little Qi (ruling 127); not Body activity, and nothing while dead (clamped). */
const onCompanionPetted: Handler<"CompanionPetted"> = (s, e, rules) => {
  const c = s.companion;
  if (c.tier !== "lion") violate("not_lion", "only the Lion can be petted for Qi");
  const day = localDay(e.at, s.tzOffsetMinutes);
  if (c.pettedDay === day) violate("already_petted", "the Lion was already petted today");
  c.pettedDay = day;
  earnQi(s, rules.lionPetQi * qiMultiplier(s, rules));
};

const onPotionUsed: Handler<"PotionUsed"> = (s, e, rules) => {
  const inv = s.inventory;
  if (e.potion === "legendary") {
    // Armed for the next realm breakthrough's legendary roll, one at a time (ruling 151).
    if (inv.legendaryPotions < 1) violate("no_potion", "no legendary potion to drink");
    if (inv.legendaryPotionArmed) violate("potion_active", "a legendary potion is already armed for the next breakthrough");
    inv.legendaryPotions -= 1;
    inv.legendaryPotionArmed = true;
    return;
  }
  if (inv.gainPotions < 1) violate("no_potion", "no gain potion to drink");
  if (inv.gainPotionUntil !== null && e.at < inv.gainPotionUntil) violate("potion_active", "a gain potion is already active");
  inv.gainPotions -= 1;
  inv.gainPotionUntil = e.at + rules.potions.gain.hours * 60 * 60 * 1000;
};

/**
 * Apply a server-rolled soul drop. Gains get the gold/Qi multipliers; losses
 * never take a balance below 0. A common item is a potion (rulings 15, 58); a
 * "legendary" (Rainbow) is legendary gear, at most one per 365 days from soul
 * drops, else the color's gold drop (ruling 176); a lost item follows the
 * repent order, then stash gear (rulings 15, 146).
 */
function applySoulDrop(s: CultivatorState, drop: SoulDrop, rules: RulesConfig, hit: { key: string; at: number; slot: GearSlot | undefined }): void {
  const d = rules.soul.drops;
  const inv = s.inventory;
  s.soul.drops[drop] = (s.soul.drops[drop] ?? 0) + 1;
  switch (drop) {
    case "none":
      break;
    case "gold":
      earnGold(s, d.gold * goldMultiplier(s, rules));
      break;
    case "qi":
      earnQi(s, d.qi * qiMultiplier(s, rules));
      break;
    case "gain_potion":
      addPotion(s, "gain");
      break;
    case "legendary_potion":
      addPotion(s, "legendary");
      break;
    case "legendary":
      grantLegendary(s, { key: hit.key, at: hit.at, realm: s.main.realm, slot: hit.slot, source: "soul", goldInstead: () => payGold(s, d.gold * goldMultiplier(s, rules)) }, rules);
      break;
    case "lose_gold":
      s.gold = Math.max(0, s.gold - d.loseGold);
      break;
    case "lose_qi":
      s.qi = Math.max(0, s.qi - d.loseQi);
      break;
    case "lose_item":
      // A potion first, then a class wearable, then stash gear; never worn gear or a legendary (rulings 15, 145, 146).
      loseItems(s, 1, s.clock, rules, "soul");
      break;
  }
}

const handlers: { [T in GameEvent["type"]]: Handler<T> } = {
  CultivatorCreated: onCreated,
  BodyActivityDefined: onActivityDefined,
  BodyActivityLogged: onActivityLogged,
  SkillDefined: onSkillDefined,
  SkillRankAchieved: onRankAchieved,
  RestStarted: onRestStarted,
  RestEnded: onRestEnded,
  RouletteSpun: onRouletteSpun,
  PotionBought: onPotionBought,
  PotionUsed: onPotionUsed,
  ScriptureBought: onScriptureBought,
  ScriptureRead: onScriptureRead,
  StorytellerSharingSet: onStorytellerSharingSet,
  DaoNameSet: onDaoNameSet,
  AvatarPicked: onAvatarPicked,
  ChapterWritten: onChapterWritten,
  HeartDemonCreated: (s, e, rules) => onDemonCreated(s.soul, e, rules),
  HeartDemonRenamed: (s, e, rules) => {
    onDemonRenamed(s.soul, e, rules);
    s.main.flags.push({ at: e.at, code: "demon_renamed", id: e.demonId });
  },
  HeartDemonDeleted: (s, e, rules) => {
    onDemonDeleted(s.soul, e, rules);
    s.main.flags.push({ at: e.at, code: "demon_deleted", id: e.demonId });
  },
  CompanionPetted: onCompanionPetted,
  AreasLocked: (s, e) => onAreasLocked(s, e),
  DailyReminderSet: (s, e) => {
    s.prefs.reminderMinutes = e.minutes;
  },
  QuietHoursSet: (s, e) => {
    s.prefs.quiet = e.quiet && { ...e.quiet };
  },
  SoulActivityDefined: (s, e) => onSoulActivityDefined(s.soul, e),
  SoulActivityArchived: (s, e) => onSoulActivityArchived(s.soul, e),
  SoulTaskLogged: (s, e, rules) => {
    const polarity = onSoulTaskLogged(s.soul, e, rules);
    // Practice counts against the Soul tax; a relapse doesn't (ruling 31).
    if (polarity === "positive") markActivity(s.main, "soul", e.at);
    rollSoulDrops(s, e, polarity, 1, e.drop === undefined ? undefined : [e.drop], e.legendarySlot === undefined ? undefined : [e.legendarySlot], rules);
  },
  SoulQuestDefined: (s, e) => onQuestDefined(s.soul, e),
  SoulQuestCompleted: (s, e, rules) => {
    const hit = onQuestCompleted(s.soul, e, rules);
    markActivity(s.main, "soul", e.at);
    rollSoulDrops(s, e, "positive", hit, e.drops, e.legendarySlots, rules);
  },
  SoulDropRolled: onDropRolled,
  InterviewAnswered: (s, e) => onInterviewAnswered(s, e),
  MainTaskDefined: onTaskDefined,
  MainQuestDefined: onMainQuestDefined,
  MainTaskCompleted: (s, e, rules) => {
    const paid = onTaskCompleted(s, e, rules);
    if (paid !== null) crossCredit(s, e.taskId, e.at, paid.decay, rules);
  },
  ClassChosen: onClassChosen,
  ClassDropRolled: (s, e, rules) => {
    if (!onClassDropRolled(s, e, rules)) s.anomalies.push({ at: e.at, code: "orphan_class_drop_roll" });
  },
  WearableUsed: onWearableUsed,
  MainTaskCancelled: onTaskCancelled,
  MainTaskArchived: (s, e) => onTaskArchived(s, e),
  MainTaskRestored: onTaskRestored,
  MainItemExtended: onItemExtended,
  MainTaskWorkedOn: onTaskWorkedOn,
  MainDateMoved: onDateMoved,
  MainTaskTimeSet: onTaskTimeSet,
  MainTaskWeekdaySet: onTaskWeekdaySet,
  MainDifficultyCalibrated: (s, e) => onDifficultyCalibrated(s, e),
  MainQuestCancelled: onQuestCancelled,
  MainDescriptionAdded: (s, e) => onDescriptionAdded(s, e),
  MainDescriptionEdited: onDescriptionEdited,
  MainDescriptionCorrected: onDescriptionCorrected,
  MainStressfulSet: onStressfulSet,
  MainQuestMemberAdded: onQuestMemberAdded,
  MainQuestDropRolled: (s, e) => {
    // Nothing pending: a duplicate roll, or one a rebalance no longer earns. Flagged, never applied.
    if (!onQuestDropRolled(s, e)) s.anomalies.push({ at: e.at, code: "orphan_quest_drop_roll" });
  },
  TribulationDeclared: onTribulationDeclared,
  TribulationEdited: onTribulationEdited,
  TribulationDeleted: onTribulationDeleted,
  TribulationRescheduled: onTribulationRescheduled,
  TribulationClaimed: onTribulationClaimed,
  TribulationCompleted: onTribulationCompleted,
  TribulationEvidenceAdded: onTribulationEvidenceAdded,
  TribulationDropRolled: (s, e) => {
    if (!onTribulationDropRolled(s, e)) s.anomalies.push({ at: e.at, code: "orphan_tribulation_drop_roll" });
  },
  AreaDecided: onAreaDecided,
  CoreFormed: (s, e) => onCoreFormed(s, e),
  NascentSoulLocked: onSetLocked,
  TribulationSetLocked: onSetLocked,
  DisciplinesStudied: onDisciplinesStudied,
  OwnDisciplineNamed: onOwnDisciplineNamed,
  OwnDisciplineDescribed: onOwnDisciplineDescribed,
  Repented: onRepented,
  RealmOverride: onRealmOverride,
  BreakthroughRolled: (s, e, rules) => {
    if (!onBreakthroughRolled(s, e, rules)) s.anomalies.push({ at: e.at, code: "orphan_breakthrough_roll" });
  },
  // Every gear event first applies missed deadlines, so a failure hits the armor worn at its deadline (ruling 147).
  GearBought: (s, e, rules) => {
    settleOverdueTribulations(s, e.at, rules);
    onGearBought(s, e, rules);
  },
  GearEquipped: (s, e, rules) => {
    settleOverdueTribulations(s, e.at, rules);
    onGearEquipped(s, e);
  },
  GearUnequipped: (s, e, rules) => {
    settleOverdueTribulations(s, e.at, rules);
    onGearUnequipped(s, e);
  },
  GearSold: (s, e, rules) => {
    settleOverdueTribulations(s, e.at, rules);
    onGearSold(s, e, rules);
  },
  GearRepaired: (s, e, rules) => {
    settleOverdueTribulations(s, e.at, rules);
    onGearRepaired(s, e, rules);
  },
};

// ---- Public API ---------------------------------------------------------------------

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

function applyMut(s: CultivatorState, e: GameEvent, rules: RulesConfig): void {
  if (!s.created) {
    if (e.type !== "CultivatorCreated") violate("not_created", "the cultivator must be created first");
    // The game clock starts at creation; nothing decays before the cultivator exists.
    s.clock = e.at;
  }
  // While dead, nothing pays Qi, gold or drops (ruling 106).
  const dead = deathSnapshot(s);
  advanceMut(s, e.at, rules);
  (handlers[e.type] as Handler<typeof e.type>)(s, e as never, rules);
  // Level-ups and breakthroughs are derived: whatever an event makes possible happens at once (ruling 74).
  advanceProgress(s, e.at, rules);
  syncScriptures(s, e.at);
  // Free robes on entering a realm, and higher-realm gear off after a repent (rulings 138, 139).
  syncGear(s, e.at);
  clampWhileDead(s, dead);
  checkRevival(s, e.at, rules);
}

/** Apply one event. Throws RuleViolation if the event breaks a rule; the input state is untouched. */
export function applyEvent(state: CultivatorState, event: GameEvent, rules: RulesConfig = RULES_V1): CultivatorState {
  const s = clone(state);
  applyMut(s, event, rules);
  return s;
}

/** Advance the state to `to` with no new events (food decay, demotions, rest ending). */
export function advanceTo(state: CultivatorState, to: number, rules: RulesConfig = RULES_V1): CultivatorState {
  const s = clone(state);
  const dead = deathSnapshot(s);
  advanceMut(s, to, rules);
  clampWhileDead(s, dead);
  return s;
}

/**
 * Rebuild state from a full event log, optionally advancing to `until`
 * afterwards. A replay never throws (ruling 168): an event the current rules
 * reject (a log written under older rules, or a bug) is skipped and recorded
 * as a `replay_skipped` anomaly with its reason, and the replay goes on.
 */
export function replay(events: readonly GameEvent[], rules: RulesConfig = RULES_V1, until?: number): CultivatorState {
  let s = initialState(rules);
  for (const e of events) {
    const next = clone(s);
    try {
      applyMut(next, e, rules);
      s = next;
    } catch (err) {
      const reason = err instanceof RuleViolation ? `${err.code}: ${err.message}` : `error: ${err instanceof Error ? err.message : String(err)}`;
      s.anomalies.push({ at: e.at, code: "replay_skipped", detail: `${e.type} ${e.id}: ${reason}` });
    }
  }
  if (until !== undefined) {
    const dead = deathSnapshot(s);
    advanceMut(s, until, rules);
    clampWhileDead(s, dead);
  }
  return s;
}

/** The slot of a legendary roulette prize, from where u landed inside the legendary band (ruling 176); undefined for any other prize. */
export function rouletteSlot(u: number, rules: RulesConfig = RULES_V1): GearSlot | undefined {
  if (rouletteOutcome(u, rules) !== "legendary") return undefined;
  const o = rules.roulette.oddsBp;
  const start = o.gold + o.qi + o.potion;
  return legendarySlotOutcome((u * 10_000 - start) / o.legendary);
}

/**
 * Map a uniform number u in [0, 1) to a roulette prize. The server draws u
 * from a secure RNG and stores the resulting prize in the RouletteSpun event.
 */
export function rouletteOutcome(u: number, rules: RulesConfig = RULES_V1): RoulettePrize {
  if (!(u >= 0 && u < 1)) throw new RangeError("u must be in [0, 1)");
  const bp = Math.floor(u * 10_000);
  const odds = rules.roulette.oddsBp;
  const order = ["gold", "qi", "potion", "legendary", "scale"] as const;
  let acc = 0;
  for (const band of order) {
    if (bp < acc + odds[band]) {
      if (band !== "potion") return band;
      // Where the roll landed inside the potion band picks the kind (ruling 58).
      return potionKind((u * 10_000 - acc) / odds.potion, rules) === "gain" ? "gain_potion" : "legendary_potion";
    }
    acc += odds[band];
  }
  return "gold";
}
