/**
 * Main path, part 3: realms and levels. Step 1: Qi Condensation, Foundation
 * Establishment, Core Formation, Nascent Soul. Steps 2-7 (rulings 199-205):
 * Spirit Realm, Void God, Golden God, True God and Sovereign work like Nascent
 * Soul (a set declared on entering, locked within 90 days, no levels, the
 * whole set completed breaks through); Immortal never breaks through, and
 * each completed tribulation adds to its tally.
 *
 * Settled rules live in docs/design.md, Rulings 73-112 and 199-205. Level-ups and
 * breakthroughs are derived: once a step's conditions hold, its Qi threshold
 * is spent from the balance and the cultivator advances, with no event. The
 * only random outcome is each step's legendary-item roll, which the server
 * appends as a BreakthroughRolled event.
 *
 * Every tribulation counts toward the realm it was declared in (ruling 89):
 * where one couldn't count, declaring or claiming it is rejected, and
 * tribulations left behind by a breakthrough, a discipline change or a
 * repent are closed at no cost, in the integrity log.
 */
import type { EventOf, GearSlot } from "@cultivation/schema";
import { REALM_STEP, RULES_V1, type MainPath, type Realm, type RulesConfig } from "./config.js";
import type { CultivatorState } from "./engine.js";
import { chooseClassAtCore } from "./class.js";
import { grantLegendary, legendarySlotOutcome, loseAllGear, loseStashItems, loseStashLegendaries, removeStepLegendary } from "./gear.js";
import { violate } from "./errors.js";
import { workDays } from "./main.js";
import { DAY } from "./time.js";
import { realmFactor, realmQiBase } from "./factor.js";
import type { EvidenceRef, Tribulation } from "./tribulation.js";

export const LEVELS = ["early", "mid", "late", "great_circle"] as const;
export type Level = (typeof LEVELS)[number];

const NEXT_REALM: Partial<Record<Realm, Realm>> = {
  qi_condensation: "foundation_establishment",
  foundation_establishment: "core_formation",
  core_formation: "nascent_soul",
  nascent_soul: "spirit_realm",
  spirit_realm: "void_god",
  void_god: "golden_god",
  golden_god: "true_god",
  true_god: "sovereign",
  sovereign: "immortal",
};
const PREVIOUS_REALM: Partial<Record<Realm, Realm>> = {
  nascent_soul: "core_formation",
  spirit_realm: "nascent_soul",
  void_god: "spirit_realm",
  golden_god: "void_god",
  true_god: "golden_god",
  sovereign: "true_god",
  immortal: "sovereign",
};

/** The realm a breakthrough from `realm` enters; undefined from Immortal. */
export function nextRealm(realm: Realm): Realm | undefined {
  return NEXT_REALM[realm];
}

/** The realm a repent drops to (rulings 101-102); undefined below Nascent Soul. */
export function previousRealm(realm: Realm): Realm | undefined {
  return PREVIOUS_REALM[realm];
}

/** Realms whose tribulations form a set, declared on entering and locked within 90 days, that breaks through once completed (rulings 79, 199). */
export const SET_REALMS = ["nascent_soul", "spirit_realm", "void_god", "golden_god", "true_god", "sovereign"] as const satisfies readonly Realm[];

export function isSetRealm(realm: Realm): boolean {
  return (SET_REALMS as readonly Realm[]).includes(realm);
}

export interface RealmPurpose {
  purpose: string;
  /** Examples for the tribulation creation screen (ruling 87). */
  good: readonly string[];
  bad: readonly string[];
  /** The question that tells whether the realm's work is done (Step 2+, ruling 205). */
  selfCheck?: string;
}

/** What each realm's tribulations are for, with examples, shown when declaring one (rulings 87, 205). */
export const REALM_TRIBULATION_PURPOSE: Record<Realm, RealmPurpose> = {
  qi_condensation: {
    purpose: "No tribulations: choosing your three areas is this realm's tribulation.",
    good: [],
    bad: [],
  },
  foundation_establishment: {
    purpose: "Goals to conquer to discover which field of expertise you will pursue. They may span different fields.",
    good: [],
    bad: [],
  },
  core_formation: {
    purpose: "Tangible achievements to become a professional in the chosen path.",
    good: ["Passing a course", "Earning a credential", "A professional license"],
    bad: ['"Work on task 1" (a task)', '"Complete project 1" (a task or quest)', '"Attend a class" (a task)'],
  },
  nascent_soul: {
    purpose: "Tangible achievements that earn expertise and recognition in the path.",
    good: [
      "Teaching the field at a recognized institution",
      "Building a successful company",
      "Reaching 1 million subscribers for a business",
      "Being cited in the field",
    ],
    bad: ["Earning a credential (Core Formation)", '"Complete project 1" (a task or quest)', '"Attend a class" (a task)'],
  },
  spirit_realm: {
    purpose: "Study new disciplines and combine them with your core into your own dao. Tribulations may shift with what you find.",
    good: [
      "Reaching a working level in a second discipline (a recognized course or project)",
      "A prototype or paper that combines both fields",
      "Presenting cross-field work",
    ],
    bad: ["A credential in your core field (Core Formation)", '"Read three books" (a quest)'],
    selfCheck: "Do I know the bases to create a new discipline?",
  },
  void_god: {
    purpose: "Forge your own discipline and earn recognition for it.",
    good: ["Publishing its founding work (a book, paper or framework)", "Others citing or adopting it", "A course on it accepted by an institution"],
    bad: ["Recognition in your old core field (Nascent Soul)", '"Write chapter 1" (a task)'],
    selfCheck: "Is my discipline recognized as real?",
  },
  golden_god: {
    purpose: "Turn recognition into real-world achievements.",
    good: [
      "A company, product or project built on your discipline that reaches real users",
      "An institution or standard adopting it",
      "Your first followers applying it",
    ],
    bad: ["More papers about it (Void God)", '"Launch the website" (a task)'],
    selfCheck: "Do people follow my path?",
  },
  true_god: {
    purpose: "Build a community with its own rules that keeps growing.",
    good: [
      "Founding a school, organization or open community around the discipline, with its own rules",
      "Students who teach others",
      "Growth without you leading every step",
    ],
    bad: ["A personal achievement (Golden God)"],
    selfCheck: "Do my followers pursue the path on their own?",
  },
  sovereign: {
    purpose: "Sustain a legacy over years.",
    good: ["The community surviving and growing for years", "Successors leading it", "The discipline in curricula"],
    bad: ["A one-time event"],
    selfCheck: "Is there anything left for me to learn or achieve?",
  },
  immortal: {
    purpose: "Challenge your own dao to protect the truth: endless tribulations that try to prove the zenith wasn't reached.",
    good: ["Publicly testing your discipline against its strongest critics", "Studies that could refute it", "Revising it when evidence demands"],
    bad: ["Defending it without testing it", "Collecting honors"],
    selfCheck: "Can any tribulation still break me?",
  },
};

/** Shown with every realm's purpose (ruling 87). */
export const TRIBULATION_TASKS_NOTE = "In every realm, tasks and quests create the milestones toward a tribulation or help with daily life.";

// ---- State ------------------------------------------------------------------

export interface ProgressStep {
  /** Numbered from 1; a legendary roll names its step. */
  step: number;
  at: number;
  /** "tally": an Immortal tribulation completed (ruling 203), recorded for the hall of fame; it moves nothing. */
  kind: "level" | "breakthrough" | "override" | "restart" | "repent" | "tally";
  /** The realm and level reached. */
  realm: Realm;
  level: Level | null;
  /** A breakthrough's consumed tribulations, for the hall of fame (ruling 96). */
  tribulations: string[];
  /** Its legendary roll came out legendary. */
  legendary: boolean;
  /** Undone by a repent: it leaves the hall of fame and its milestone rolls no more (ruling 103). */
  repented: boolean;
}

/** A level-up or breakthrough's legendary roll with no recorded outcome yet; the server rolls it. */
export interface PendingBreakthroughRoll {
  step: number;
  at: number;
  chance: number;
}

export interface ProgressState {
  /** The level within the realm; null from Nascent Soul up, where there are none. The realm is `main.realm`. */
  level: Level | null;
  areas: Record<MainPath, string | null>;
  /** When the current realm was entered (or restarted). */
  enteredAt: number;
  /** When the cultivator confirmed "Lock these areas and break through?" (ruling 133). */
  areasLockedAt: number | null;
  /** End of Foundation: the cultivator chose to form a core (ruling 74). */
  coreChosen: boolean;
  /** When the current set realm's set was locked (rulings 79, 199). */
  lockedAt: number | null;
  /** The locks of set realms left by a breakthrough, restored if a repent returns there (ruling 102). */
  locks: Partial<Record<Realm, number>>;
  /** Disciplines studied beside the core, named from Spirit Realm on (ruling 201). */
  studied: string[];
  /** The cultivator's own discipline, named from Spirit Realm on and required before its breakthrough (rulings 201, 241). */
  ownDiscipline: string | null;
  /** What the own discipline is and its scope (ruling 241); null until described. */
  ownDescription: string | null;
  steps: ProgressStep[];
  pendingRolls: Record<string, PendingBreakthroughRoll>;
  legendaryRolls: { none: number; legendary: number };
  /** Repents per realm left, over the cultivator's lifetime (ruling 104). */
  repents: Record<string, number>;
  /** Milestones ("realm:level") a repent undid: re-reaching them earns no legendary roll (ruling 103). */
  noRoll: string[];
  /** Set while the avatar is dead (ruling 106). */
  diedAt: number | null;
  deaths: number;
}

export function initialProgress(): ProgressState {
  return {
    level: "early",
    areas: { main: null, body: null, soul: null },
    enteredAt: 0,
    areasLockedAt: null,
    coreChosen: false,
    lockedAt: null,
    locks: {},
    studied: [],
    ownDiscipline: null,
    ownDescription: null,
    steps: [],
    pendingRolls: {},
    legendaryRolls: { none: 0, legendary: 0 },
    repents: {},
    noRoll: [],
    diedAt: null,
    deaths: 0,
  };
}

const milestone = (realm: Realm, level: Level | null) => `${realm}:${level ?? "-"}`;

// ---- Tribulation sets -------------------------------------------------------

type Entry = [id: string, t: Tribulation];

function entries(s: CultivatorState, realm: Realm): Entry[] {
  return Object.entries(s.tribulations.items).filter(([, t]) => t.realm === realm);
}

const live = ([, t]: Entry) => t.closedAt === null && t.status !== "deleted";
const ids = (list: Entry[]) => list.map(([id]) => id);
/** Completed tribulations: claimed and their completion cost paid (or paid by evidence in Foundation); only these count (ruling 169). */
const completed = (list: Entry[]) => list.filter(([, t]) => t.status === "passed" && t.completedAt !== null);
const passed = (list: Entry[]) => list.filter(([, t]) => t.status === "passed");

/** Foundation's completed tribulations in the order they were completed: the first three set its levels; every one counts (rulings 76, 98, 169). */
function foundationEntries(s: CultivatorState): Entry[] {
  return completed(entries(s, "foundation_establishment").filter(live)).sort(([, a], [, b]) => a.completedAt! - b.completedAt!);
}

/** The first three completed Foundation tribulations, which set mid, late and great circle. */
export function foundationPasses(s: CultivatorState): Tribulation[] {
  return foundationEntries(s)
    .slice(0, 3)
    .map(([, t]) => t);
}

/** Core Formation's set: declared in it under the current discipline, deleted ones left out (rulings 78, 91). */
function coreEntries(s: CultivatorState): Entry[] {
  return entries(s, "core_formation").filter(live);
}

export function coreSet(s: CultivatorState): Tribulation[] {
  return coreEntries(s).map(([, t]) => t);
}

/** The share of Core Formation's set completed (ruling 169), or null while the set is below the minimum. */
export function coreShare(s: CultivatorState, rules: RulesConfig = RULES_V1): number | null {
  const set = coreSet(s);
  if (set.length < rules.realms.coreMinSet) return null;
  return set.filter((t) => t.status === "passed" && t.completedAt !== null).length / set.length;
}

/** A set realm's set: every live tribulation declared in it, before or after the lock (rulings 79, 199). */
function setEntries(s: CultivatorState, realm: Realm): Entry[] {
  return entries(s, realm).filter(live);
}

export type ClosedReason = "breakthrough" | "discipline_change" | "repent";

/** Close tribulations at no cost, in the integrity log (rulings 89, 91, 102, 108): open and failed ones become "closed"; passed ones stay passed, in the record. */
function close(s: CultivatorState, list: Entry[], at: number, reason: ClosedReason): void {
  for (const entry of list) {
    if (!live(entry)) continue;
    const [id, t] = entry;
    t.closedAt = at;
    if (t.status === "open" || t.status === "failed") {
      t.status = "closed";
      t.due = null;
    }
    s.main.flags.push({ at, code: "tribulation_closed", id, detail: reason });
  }
}

/** Open or failed tribulations of a realm, which can no longer count once it is left. */
function leftovers(s: CultivatorState, realm: Realm): Entry[] {
  return entries(s, realm).filter((e) => live(e) && (e[1].status === "open" || e[1].status === "failed"));
}

/** The own discipline is named and described (ruling 241). */
export function ownDisciplineDecided(s: CultivatorState): boolean {
  return s.progress.ownDiscipline !== null && s.progress.ownDescription !== null;
}

/**
 * Whether a tribulation can be declared now (rulings 89, 201, 241): never in
 * Qi Condensation; in Spirit Realm once a studied discipline is named, and
 * from Void God on once the own discipline is named and described.
 */
export function checkDeclarable(s: CultivatorState): void {
  const realm = s.main.realm;
  if (realm === "qi_condensation") violate("no_tribulations_here", "Qi Condensation has no tribulations: choosing your three areas is its tribulation");
  if (REALM_STEP[realm] >= 2 && s.progress.studied.length === 0) violate("name_disciplines_first", "name at least one new discipline to study before Spirit Realm's tribulations");
  if (REALM_STEP[realm] >= 3 && !ownDisciplineDecided(s)) violate("name_own_discipline_first", "name and describe your own discipline before this realm's tribulations");
}

/** Whether a tribulation can be claimed now: a set realm's only once the set is locked (rulings 79, 89, 199). */
export function checkClaimable(s: CultivatorState, t: Tribulation): void {
  if (t.realm === s.main.realm && isSetRealm(t.realm) && s.progress.lockedAt === null) {
    violate("not_locked", "the set's claims count once it is locked");
  }
}

/** Before a set realm's lock, its tribulations are edited and deleted for free (rulings 79, 199). */
export function isUnlockedSet(s: CultivatorState, t: Tribulation): boolean {
  return t.realm === s.main.realm && isSetRealm(t.realm) && s.progress.lockedAt === null;
}

/** Declaring a tribulation now costs this much Qi (ruling 200): Step 2+ set realms after the lock, 20 Qi times the factor; otherwise nothing. */
export function tribulationAddPrice(s: CultivatorState, rules: RulesConfig = RULES_V1): number {
  const realm = s.main.realm;
  if (REALM_STEP[realm] < 2 || !isSetRealm(realm) || s.progress.lockedAt === null) return 0;
  return rules.tribulations.addAfterLockQi * realmFactor(realm, rules);
}

// ---- The next step ----------------------------------------------------------

export interface NextStep {
  kind: "level" | "breakthrough";
  /** Everything holds (areas decided, tribulations completed, choice made, set locked): it happens at once (ruling 169: no Qi threshold). */
  ready: boolean;
  /** What's still missing besides Qi, for the character screen. */
  /** "lock_areas": all three decided, waiting for the cultivator to lock them (ruling 133). "discipline": Spirit Realm's breakthrough waits for the own discipline (ruling 241). */
  missing: "areas" | "lock_areas" | "tribulations" | "choice" | "lock" | "discipline" | null;
}

/** The highest Core Formation level its set's share reaches (rulings 78, 102). */
function coreLevel(s: CultivatorState, rules: RulesConfig): Level {
  const share = coreShare(s, rules) ?? 0;
  return LEVELS[rules.realms.coreShares.filter((x) => share >= x - 1e-9).length]!;
}

/** The next level-up or breakthrough from the current realm and level; null in Immortal, which never breaks through (ruling 203). */
export function nextStep(s: CultivatorState, rules: RulesConfig = RULES_V1): NextStep | null {
  const r = rules.realms;
  const p = s.progress;
  const realm = s.main.realm;
  const i = p.level === null ? -1 : LEVELS.indexOf(p.level);
  const step = (kind: NextStep["kind"], ready: boolean, missing: NextStep["missing"]): NextStep => ({ kind, ready, missing: ready ? null : missing });
  switch (realm) {
    case "qi_condensation": {
      const decided = Object.values(p.areas).filter((a) => a !== null).length;
      if (i < 3) return step("level", decided >= i + 1, "areas");
      return step("breakthrough", decided === 3 && p.areasLockedAt !== null, decided === 3 ? "lock_areas" : "areas");
    }
    case "foundation_establishment": {
      const passes = foundationPasses(s);
      if (i < 3) return step("level", passes.length >= i + 1, "tribulations");
      return step("breakthrough", p.coreChosen, "choice");
    }
    case "core_formation": {
      const share = coreShare(s, rules) ?? 0;
      if (i < 3) return step("level", share >= r.coreShares[i]! - 1e-9, "tribulations");
      return step("breakthrough", share >= 1 - 1e-9, "tribulations");
    }
    case "nascent_soul":
    case "spirit_realm":
    case "void_god":
    case "golden_god":
    case "true_god":
    case "sovereign": {
      if (p.lockedAt === null) return step("breakthrough", false, "lock");
      const set = setEntries(s, realm);
      // At least one completed tribulation (ruling 95): a set emptied by deletions never transcends.
      const done = set.length > 0 && set.every(([, t]) => t.status === "passed" && t.completedAt !== null);
      // Spirit Realm's breakthrough waits for the own discipline, so Void God starts with it decided (ruling 241).
      if (done && realm === "spirit_realm" && !ownDisciplineDecided(s)) return step("breakthrough", false, "discipline");
      return step("breakthrough", done, "tribulations");
    }
    default:
      return null;
  }
}

/** What the next level-up or breakthrough still waits for besides completions (ruling 240). */
export type StepAheadMissing =
  | { kind: "core_min_set"; declared: number; min: number }
  | { kind: "lock" }
  | { kind: "choice" }
  | { kind: "discipline" };

export interface StepAhead {
  kind: "level" | "breakthrough";
  /** Where it leads: the realm and level it reaches. */
  realm: Realm;
  level: Level | null;
  /** Completions still needed: 1 means the next completion does it; 0, only `missing` is left. */
  completionsLeft: number;
  missing: StepAheadMissing[];
  /** Open and failed tribulations a breakthrough closes at no cost (ruling 109); none for a level-up. */
  closes: { tribulationId: string; title: string; status: "open" | "failed" }[];
}

/**
 * The next level-up or breakthrough a completion moves toward (ruling 240):
 * Foundation's next of three, Core Formation's next share (counted from the
 * minimum set of 5), a set realm's last tribulation. Null in Qi Condensation
 * (its levels come from the areas), in Immortal, while the step is already
 * ready, and when nothing declared is left to complete.
 */
export function stepAhead(s: CultivatorState, rules: RulesConfig = RULES_V1): StepAhead | null {
  const next = nextStep(s, rules);
  const realm = s.main.realm;
  if (!next || next.ready || realm === "qi_condensation") return null;
  const p = s.progress;
  const i = p.level === null ? -1 : LEVELS.indexOf(p.level);
  const missing: StepAheadMissing[] = [];
  let left: number;
  switch (realm) {
    case "foundation_establishment":
      left = Math.max(0, Math.min(i + 1, 3) - foundationPasses(s).length);
      if (i === 3 && !p.coreChosen) missing.push({ kind: "choice" });
      break;
    case "core_formation": {
      const set = coreEntries(s);
      const min = rules.realms.coreMinSet;
      const share = i < 3 ? rules.realms.coreShares[i]! : 1;
      left = Math.max(0, Math.ceil(share * Math.max(set.length, min) - 1e-9) - completed(set).length);
      if (set.length < min) missing.push({ kind: "core_min_set", declared: set.length, min });
      break;
    }
    default: {
      if (!isSetRealm(realm)) return null;
      const set = setEntries(s, realm);
      if (set.length === 0) return null;
      left = set.length - completed(set).length;
      if (p.lockedAt === null) missing.push({ kind: "lock" });
      if (realm === "spirit_realm" && !ownDisciplineDecided(s)) missing.push({ kind: "discipline" });
    }
  }
  // Nothing declared left to complete: no completion is coming.
  if (left > 0 && !entries(s, realm).some((e) => live(e) && !(e[1].status === "passed" && e[1].completedAt !== null) && e[1].status !== "closed")) return null;
  const breakthrough = next.kind === "breakthrough";
  const to = breakthrough ? NEXT_REALM[realm]! : realm;
  return {
    kind: next.kind,
    realm: to,
    level: breakthrough ? (isSetRealm(to) || to === "immortal" ? null : "early") : LEVELS[i + 1]!,
    completionsLeft: left,
    missing,
    // Only Foundation breaks through with tribulations left open: elsewhere the whole set (or 100% of it) must be completed first.
    closes: breakthrough && realm === "foundation_establishment" ? leftovers(s, realm).map(([tribulationId, t]) => ({ tribulationId, title: t.title, status: t.status as "open" | "failed" })) : [],
  };
}

/**
 * The Qi a tribulation failure takes (rulings 80, 92, 170): 25% of the
 * realm's cost (K times the realm factor), and down to 75% of it when the
 * balance would stay above that, so a failure always means extra work.
 */
export function failureQiLoss(s: CultivatorState, rules: RulesConfig = RULES_V1): number {
  const t = realmQiBase(s.main.realm, rules);
  const share = rules.realms.failureShare;
  return Math.max(share * t, s.qi - (1 - share) * t);
}

// ---- Advancing --------------------------------------------------------------

function record(s: CultivatorState, at: number, kind: ProgressStep["kind"], tribulations: string[] = []): ProgressStep {
  const p = s.progress;
  const entry: ProgressStep = {
    step: p.steps.length + 1,
    at,
    kind,
    realm: s.main.realm,
    level: p.level,
    tribulations,
    legendary: false,
    repented: false,
  };
  p.steps.push(entry);
  return entry;
}

/** The tribulations a breakthrough out of the current realm consumes (ruling 96). */
function consumed(s: CultivatorState): string[] {
  switch (s.main.realm) {
    case "foundation_establishment":
      return ids(foundationEntries(s));
    case "core_formation":
      return ids(completed(coreEntries(s)));
    default:
      return isSetRealm(s.main.realm) ? ids(setEntries(s, s.main.realm)) : [];
  }
}

/** Move to the next level, or break through into the next realm, closing what the old realm left open. */
function moveOn(s: CultivatorState, kind: NextStep["kind"], at: number): void {
  const p = s.progress;
  if (kind === "level") {
    p.level = LEVELS[LEVELS.indexOf(p.level!) + 1]!;
    return;
  }
  close(s, leftovers(s, s.main.realm), at, "breakthrough");
  // A set realm's lock is kept, in case a repent returns there (ruling 102).
  if (isSetRealm(s.main.realm) && p.lockedAt !== null) p.locks[s.main.realm] = p.lockedAt;
  const next = NEXT_REALM[s.main.realm]!;
  s.main.realm = next;
  p.level = isSetRealm(next) || next === "immortal" ? null : "early";
  p.enteredAt = at;
  p.coreChosen = false;
  p.lockedAt = null;
}

/**
 * Every level-up and breakthrough earns one legendary-item roll (rulings 83,
 * 94, 111): a base of 2% for a level-up and 5-30% for a realm breakthrough
 * by the realm entered, plus the tier's breakthrough chance (the Lion's 2%),
 * plus one halo ticket, used up, if one is active (the one expiring first).
 * A milestone a repent undid earns none (ruling 103); a discipline change's
 * re-climb rolls again (ruling 111).
 */
function earnLegendaryRoll(s: CultivatorState, step: ProgressStep, rules: RulesConfig): void {
  if (s.progress.noRoll.includes(milestone(step.realm, step.level))) return;
  const base = rules.realms.legendaryBaseChance;
  const realmBase = step.kind === "breakthrough" ? base.breakthrough[step.realm as keyof typeof base.breakthrough] : undefined;
  let chance = (realmBase ?? base.level) + rules.tiers[s.companion.tier].breakthroughLegendaryChance;
  const tickets = s.haloTickets.filter((t) => step.at < t.expiresAt).sort((a, b) => a.expiresAt - b.expiresAt);
  if (tickets.length > 0) {
    // A legendary halo wearable's ticket carries its own bonus (ruling 177).
    chance += tickets[0]!.bonus ?? rules.halo.legendaryBonus;
    s.haloTickets.splice(s.haloTickets.indexOf(tickets[0]!), 1);
  }
  // An armed (drunk) legendary potion adds to a realm breakthrough's roll and is spent there (ruling 151).
  if (step.kind === "breakthrough" && s.inventory.legendaryPotionArmed) {
    s.inventory.legendaryPotionArmed = false;
    chance += rules.potions.legendary.chanceBonus;
  }
  if (chance > 0) s.progress.pendingRolls[String(step.step)] = { step: step.step, at: step.at, chance };
}

/**
 * Take every step whose conditions hold (rulings 74, 169): there are no Qi
 * thresholds, since each tribulation's completion is paid on its own.
 * Called after every event.
 */
export function advanceProgress(s: CultivatorState, at: number, rules: RulesConfig): void {
  if (s.main.realm === "immortal") tallyImmortal(s, at);
  for (let guard = 0; guard < 32; guard++) {
    const next = nextStep(s, rules);
    if (!next || !next.ready) return;
    const used = next.kind === "breakthrough" ? consumed(s) : [];
    moveOn(s, next.kind, at);
    earnLegendaryRoll(s, record(s, at, next.kind, used), rules);
  }
}

/** Immortal (ruling 203): each completed tribulation is recorded once, as a tally step, for the hall of fame. */
function tallyImmortal(s: CultivatorState, at: number): void {
  const tallied = new Set(s.progress.steps.filter((x) => x.kind === "tally" && !x.repented).flatMap((x) => x.tribulations));
  const fresh = completed(entries(s, "immortal").filter(live))
    .filter(([id]) => !tallied.has(id))
    .sort(([, a], [, b]) => a.completedAt! - b.completedAt!);
  for (const [id] of fresh) record(s, at, "tally", [id]);
}

/** Immortal tribulations completed, not undone by a repent (ruling 203). */
export function immortalTally(state: CultivatorState): number {
  return state.progress.steps.filter((x) => x.kind === "tally" && !x.repented).length;
}

/** At each midnight: a set left unlocked at the end of its window is locked as it stands (rulings 79, 199). */
export function progressMidnight(s: CultivatorState, midnight: number, rules: RulesConfig): void {
  const p = s.progress;
  if (!isSetRealm(s.main.realm) || p.lockedAt !== null) return;
  if (midnight < p.enteredAt + rules.realms.lockWithinDays * DAY) return;
  if (setEntries(s, s.main.realm).length > 0) p.lockedAt = midnight;
  // Nothing declared yet: the window starts again.
  else p.enteredAt = midnight;
}

// ---- Death ------------------------------------------------------------------

export interface DeathSnapshot {
  qi: number;
  gold: number;
  goldenTickets: number;
  inventory: CultivatorState["inventory"];
  debt: { qi: number; gold: number };
  pending: string[][];
}

const pendingMaps = (s: CultivatorState) => [s.soul.pendingRolls, s.main.pendingRolls, s.tribulations.pendingRolls, s.progress.pendingRolls, s.class.pendingDrops];

/** What a dead cultivator holds before an event or a stretch of time; null while alive. */
export function deathSnapshot(s: CultivatorState): DeathSnapshot | null {
  if (s.progress.diedAt === null) return null;
  return {
    qi: s.qi,
    gold: s.gold,
    goldenTickets: s.goldenTickets,
    inventory: { ...s.inventory },
    debt: { ...s.main.debt },
    pending: pendingMaps(s).map((m) => Object.keys(m)),
  };
}

/** While dead, nothing pays Qi, gold or drops (ruling 106): gains since the snapshot are undone, losses stay. */
export function clampWhileDead(s: CultivatorState, before: DeathSnapshot | null): void {
  if (!before) return;
  s.qi = Math.min(s.qi, before.qi);
  s.gold = Math.min(s.gold, before.gold);
  s.goldenTickets = Math.min(s.goldenTickets, before.goldenTickets);
  const inv = s.inventory;
  inv.gainPotions = Math.min(inv.gainPotions, before.inventory.gainPotions);
  inv.legendaryPotions = Math.min(inv.legendaryPotions, before.inventory.legendaryPotions);
  inv.scales = Math.min(inv.scales, before.inventory.scales);
  inv.wings = inv.wings && before.inventory.wings;
  inv.soulWearables = Math.min(inv.soulWearables, before.inventory.soulWearables);
  inv.petKeepWearables = Math.min(inv.petKeepWearables, before.inventory.petKeepWearables);
  inv.petHaloWearables = Math.min(inv.petHaloWearables, before.inventory.petHaloWearables);
  inv.legendarySoulWearables = Math.min(inv.legendarySoulWearables, before.inventory.legendarySoulWearables);
  inv.legendaryPetKeepWearables = Math.min(inv.legendaryPetKeepWearables, before.inventory.legendaryPetKeepWearables);
  inv.legendaryPetHaloWearables = Math.min(inv.legendaryPetHaloWearables, before.inventory.legendaryPetHaloWearables);
  s.main.debt.qi = Math.max(s.main.debt.qi, before.debt.qi);
  s.main.debt.gold = Math.max(s.main.debt.gold, before.debt.gold);
  pendingMaps(s).forEach((m, i) => {
    for (const key of Object.keys(m)) if (!before.pending[i]!.includes(key)) delete m[key];
  });
}

/**
 * Revival (ruling 106): a quest defined after death, completed with no member
 * cancelled or failed, holding at least a week of work (ruling 51's week band).
 */
export function checkRevival(s: CultivatorState, at: number, rules: RulesConfig): void {
  const p = s.progress;
  if (p.diedAt === null) return;
  const m = s.main;
  const revived = Object.entries(m.quests).find(
    ([, q]) =>
      q.due.definedAt >= p.diedAt! &&
      q.completedAt !== null &&
      !q.forfeited &&
      workDays(
        q.taskIds.map((id) => m.tasks[id]!.effort),
        rules,
      ) >=
        rules.realms.repent.revivalWorkDays - 1e-9,
  );
  if (!revived) return;
  p.diedAt = null;
  m.flags.push({ at, code: "revived", id: revived[0] });
}

// ---- Handlers ---------------------------------------------------------------

/** Pay a Qi price, scaled by the realm factor (ruling 170). */
function payQi(s: CultivatorState, base: number, rules: RulesConfig): void {
  const qi = base * realmFactor(s.main.realm, rules);
  if (s.qi < qi) violate("insufficient_qi", `this costs ${qi} Qi`);
  s.qi -= qi;
}

/**
 * A core discipline change (rulings 91, 202): the old discipline's
 * tribulations from Core Formation up close at no cost, passed ones staying
 * in the record, and the cultivator returns to early Core Formation, which
 * unlocks the class. The studied and own disciplines go with the old core.
 */
function changeCoreDiscipline(s: CultivatorState, at: number): void {
  const p = s.progress;
  const above = Object.keys(REALM_STEP).filter((r) => r !== "qi_condensation" && r !== "foundation_establishment") as Realm[];
  close(s, above.flatMap((r) => entries(s, r)), at, "discipline_change");
  s.main.realm = "core_formation";
  p.level = "early";
  p.enteredAt = at;
  p.lockedAt = null;
  p.locks = {};
  p.studied = [];
  p.ownDiscipline = null;
  p.ownDescription = null;
  record(s, at, "restart");
}

/**
 * Decide or change an area (rulings 75, 88, 90, 91). Changes are free until
 * Qi Condensation's breakthrough locks all three; then Body and Soul cost Qi,
 * a Main change costs Qi in Foundation (nothing restarts), and from Core
 * Formation on it is a core discipline change.
 */
export function onAreaDecided(s: CultivatorState, e: EventOf<"AreaDecided">, rules: RulesConfig): void {
  if (s.main.interview === null) violate("interview_first", "answer the Qi Condensation interview first");
  const p = s.progress;
  const prev = p.areas[e.path];
  if (prev === e.choice) violate("area_unchanged", "this area already has that choice");
  const prices = rules.realms.prices;
  const realm = s.main.realm;
  if (prev !== null && realm !== "qi_condensation") {
    if (e.path !== "main") payQi(s, prices.areaChangeQi, rules);
    else if (realm === "foundation_establishment") payQi(s, prices.foundationSwitchQi, rules);
    else {
      // From Core Formation on, Spirit Realm and above included (ruling 202).
      payQi(s, prices.coreChangeQi, rules);
      changeCoreDiscipline(s, e.at);
    }
  }
  p.areas[e.path] = e.choice;
}

/** Lock the three areas and break through to Foundation (ruling 133): only in Qi Condensation, with all three decided. */
export function onAreasLocked(s: CultivatorState, e: EventOf<"AreasLocked">): void {
  if (s.main.realm !== "qi_condensation") violate("not_qi_condensation", "the areas are locked when leaving Qi Condensation");
  if (Object.values(s.progress.areas).some((a) => a === null)) violate("areas_undecided", "decide all three areas first");
  s.progress.areasLockedAt = e.at;
}

/** The end-of-Foundation choice (rulings 74, 90): form a core in the chosen discipline, picked for free. */
export function onCoreFormed(s: CultivatorState, e: EventOf<"CoreFormed">): void {
  const p = s.progress;
  const end = s.main.realm === "foundation_establishment" && p.level === "great_circle" && foundationPasses(s).length === 3;
  if (!end) violate("not_end_of_foundation", "a core is formed once Foundation's three tribulations are passed");
  if (p.coreChosen) violate("core_already_chosen", "the core is already chosen");
  p.coreChosen = true;
  p.areas.main = e.choice;
  chooseClassAtCore(s, e.class, e.at);
}

/** Lock the current set realm's set within 90 days of entering (rulings 79, 199); NascentSoulLocked is the older name, valid in Nascent Soul only. */
export function onSetLocked(s: CultivatorState, e: EventOf<"NascentSoulLocked" | "TribulationSetLocked">, rules: RulesConfig): void {
  const p = s.progress;
  if (e.type === "NascentSoulLocked" && s.main.realm !== "nascent_soul") violate("not_nascent_soul", "only Nascent Soul's set is locked");
  if (!isSetRealm(s.main.realm)) violate("not_set_realm", "only Nascent Soul through Sovereign lock a set");
  if (p.lockedAt !== null) violate("already_locked", "the set is already locked");
  if (e.at > p.enteredAt + rules.realms.lockWithinDays * DAY) violate("lock_window_closed", "the set is locked within 90 days of entering");
  if (setEntries(s, s.main.realm).length === 0) violate("empty_set", "declare the set's tribulations before locking them");
  p.lockedAt = e.at;
}

/** Add studied disciplines (rulings 201, 241): non-empty, not the core (ignoring case), new ones only; the names actually added. */
function addStudied(s: CultivatorState, disciplines: readonly string[]): string[] {
  const p = s.progress;
  const norm = (x: string) => x.trim().toLowerCase();
  const core = p.areas.main === null ? null : norm(p.areas.main);
  const fresh: string[] = [];
  for (const d of disciplines) {
    const name = d.trim();
    if (name.length === 0) continue;
    if (norm(name) === core) violate("core_discipline", "name a discipline other than your core");
    if (![...p.studied, ...fresh].some((x) => norm(x) === norm(name))) fresh.push(name);
  }
  p.studied.push(...fresh);
  return fresh;
}

/** Name new disciplines studied beside the core (rulings 201, 241), from Nascent Soul on (in advance) or Spirit Realm; free, and more can be added later. */
export function onDisciplinesStudied(s: CultivatorState, e: EventOf<"DisciplinesStudied">): void {
  if (REALM_STEP[s.main.realm] < 2 && s.main.realm !== "nascent_soul") violate("not_step_two", "new disciplines are named from Nascent Soul on");
  if (addStudied(s, e.disciplines).length === 0) violate("nothing_new", "these disciplines are already named");
}

/** Set the own discipline's description; a change to an existing one is logged (ruling 241). */
function describeOwn(s: CultivatorState, description: string, at: number): void {
  const p = s.progress;
  const text = description.trim();
  if (text.length === 0) violate("empty_description", "describe the discipline: what it is and its scope");
  if (p.ownDescription === text) return;
  if (p.ownDescription !== null) s.main.flags.push({ at, code: "own_discipline_redefined", id: p.ownDiscipline ?? "", detail: text });
  p.ownDescription = text;
}

/**
 * Name or rename the cultivator's own discipline (rulings 201, 241), from
 * Spirit Realm on, with its description; free, and a rename is logged in the
 * integrity log. The first naming needs a description unless one exists
 * (older logs named it without one).
 */
export function onOwnDisciplineNamed(s: CultivatorState, e: EventOf<"OwnDisciplineNamed">): void {
  const p = s.progress;
  if (REALM_STEP[s.main.realm] < 2) violate("not_step_three", "your own discipline is named from Spirit Realm on");
  const name = e.name.trim();
  if (name.length === 0) violate("empty_name", "name the discipline");
  const description = e.description?.trim();
  if (p.ownDiscipline === name && (description === undefined || description === p.ownDescription)) violate("discipline_unchanged", "the discipline already has this name");
  if (p.ownDiscipline !== null && p.ownDiscipline !== name) s.main.flags.push({ at: e.at, code: "own_discipline_renamed", id: p.ownDiscipline, detail: name });
  p.ownDiscipline = name;
  if (description !== undefined) describeOwn(s, description, e.at);
}

/** Define, widen or narrow the own discipline (ruling 241): free, logged when it changes; it can never be emptied. */
export function onOwnDisciplineDescribed(s: CultivatorState, e: EventOf<"OwnDisciplineDescribed">): void {
  const p = s.progress;
  if (p.ownDiscipline === null) violate("name_own_discipline_first", "name your own discipline before describing it");
  if (p.ownDescription === e.description.trim()) violate("discipline_unchanged", "the discipline already has this description");
  describeOwn(s, e.description, e.at);
}

/**
 * An override into Spirit Realm or above carries what that realm assumes
 * (ruling 242, like the class in ruling 113): a studied discipline, and from
 * Void God on the own discipline with its description, unless already set.
 */
function overrideDisciplines(s: CultivatorState, e: EventOf<"RealmOverride">, into: Realm): void {
  const p = s.progress;
  if (REALM_STEP[into] >= 2 && p.studied.length === 0) {
    if (!e.studied || addStudied(s, e.studied).length === 0) violate("disciplines_required", "an override into Spirit Realm or above names a studied discipline");
  }
  if (REALM_STEP[into] >= 3 && !ownDisciplineDecided(s)) {
    if (!e.ownDiscipline) violate("own_discipline_required", "an override into Void God or above names and describes your own discipline");
    const name = e.ownDiscipline.name.trim();
    if (name.length === 0) violate("empty_name", "name the discipline");
    if (p.ownDiscipline !== null && p.ownDiscipline !== name) s.main.flags.push({ at: e.at, code: "own_discipline_renamed", id: p.ownDiscipline, detail: name });
    p.ownDiscipline = name;
    describeOwn(s, e.ownDiscipline.description, e.at);
  }
}

/** Advance one level or realm, ignoring Qi and tribulations; free, logged, and with no legendary roll (ruling 84). */
export function onRealmOverride(s: CultivatorState, e: EventOf<"RealmOverride">, rules: RulesConfig): void {
  const next = nextStep(s, rules);
  if (!next) violate("final_realm", "Immortal is the last realm: it never breaks through");
  // A class is mandatory to enter Core Formation (ruling 113).
  if (s.main.realm === "foundation_establishment" && next.kind === "breakthrough" && s.class.id === null) {
    if (e.class === undefined) violate("class_required", "an override out of Foundation picks the class");
    chooseClassAtCore(s, e.class, e.at);
  }
  if (next.kind === "breakthrough") overrideDisciplines(s, e, NEXT_REALM[s.main.realm]!);
  moveOn(s, next.kind, e.at);
  record(s, e.at, "override");
  s.main.flags.push({ at: e.at, code: "realm_override", id: String(s.progress.steps.length) });
}

/** The index of the step that last entered `realm` (a breakthrough, override or restart; not a repent), or -1. */
function entryIndex(steps: ProgressStep[], realm: Realm): number {
  for (let i = steps.length - 1; i >= 0; i--) {
    const x = steps[i]!;
    if (x.realm !== realm || x.kind === "repent") continue;
    if (x.kind === "restart" || i === 0 || steps[i - 1]!.realm !== realm) return i;
  }
  return -1;
}

/**
 * Take up to `n` items, least valuable first; "all" empties the inventory and
 * the stash. The order (rulings 112, 146, 177): gain potion, soul, halo and
 * keep wearables, their legendary versions, legendary potion, stash gear,
 * scale, legendary gear, wings. A repent penalty (ruling 104) goes down the
 * whole list; a soul "lose item" drop takes one and stops before scales,
 * legendary gear and wings (rulings 15, 146). Worn gear is never taken
 * (ruling 145). Each takes what exists: nothing is converted (ruling 104).
 */
export function loseItems(s: CultivatorState, n: number | "all", at: number, rules: RulesConfig, by: "repent" | "soul" = "repent"): number {
  const inv = s.inventory;
  let left = n === "all" ? Infinity : n;
  let lost = 0;
  type Counted = "gainPotions" | "soulWearables" | "petHaloWearables" | "petKeepWearables" | "legendarySoulWearables" | "legendaryPetHaloWearables" | "legendaryPetKeepWearables" | "legendaryPotions" | "scales";
  const take = (key: Counted) => {
    const k = Math.min(inv[key], left);
    inv[key] -= k;
    left -= k;
    lost += k;
  };
  take("gainPotions");
  take("soulWearables");
  take("petHaloWearables");
  take("petKeepWearables");
  take("legendarySoulWearables");
  take("legendaryPetHaloWearables");
  take("legendaryPetKeepWearables");
  take("legendaryPotions");
  // Stash gear, least valuable first (rulings 145, 146); legendary gear comes after scales.
  const gear = loseStashItems(s, left, at, rules, by);
  left -= gear;
  lost += gear;
  if (by === "soul") return lost;
  take("scales");
  const legendary = loseStashLegendaries(s, left, at, rules);
  left -= legendary;
  lost += legendary;
  if (inv.wings && left > 0) {
    inv.wings = false;
    lost += 1;
  }
  return lost;
}

/**
 * Repent (rulings 101-107): from Nascent Soul upward, admit that tribulations
 * of the previous realm were faked. They become failed at no cost; the
 * cultivator drops to the previous realm at the level its remaining passes
 * reach; the realm left closes its tribulations and resets its lock; the
 * undone steps' legendary items are removed and their milestones roll no
 * more; and each repent in the same realm escalates the penalty, the fifth
 * killing the avatar.
 */
export function onRepented(s: CultivatorState, e: EventOf<"Repented">, rules: RulesConfig): void {
  const p = s.progress;
  const realm = s.main.realm;
  const prev = PREVIOUS_REALM[realm];
  if (!prev) violate("repent_not_available", "repenting is available from Nascent Soul upward");
  const entryAt = entryIndex(p.steps, realm);
  const entry = p.steps[entryAt];
  const faked = [...new Set(e.faked)];
  if (faked.length === 0 && entry?.kind !== "override") violate("repent_needs_tribulations", "mark at least one faked tribulation of the previous realm");
  for (const id of faked) {
    const t = s.tribulations.items[id];
    if (!t || t.realm !== prev || t.status !== "passed" || t.closedAt !== null) violate("not_repentable", `tribulation ${id} isn't a passed tribulation of the previous realm`);
  }

  // The faked ones fail at no cost and need a new date.
  for (const id of faked) {
    const t = s.tribulations.items[id]!;
    t.status = "failed";
    t.failedAt = e.at;
    t.passedAt = null;
    // Its completion was spent and isn't refunded; passing again means completing again (ruling 170).
    t.completedAt = null;
    t.completedBy = null;
    t.due = null;
    s.main.flags.push({ at: e.at, code: "tribulation_faked", id });
  }

  // The realm left closes its tribulations and its lock (ruling 102); a set realm returned to gets its lock back.
  close(s, entries(s, realm), e.at, "repent");
  p.lockedAt = isSetRealm(prev) ? (p.locks[prev] ?? null) : null;
  delete p.locks[prev];

  // Drop to the previous realm, at the level its remaining passes reach (ruling 102; the second exception to ruling 85).
  s.main.realm = prev;
  p.level = prev === "core_formation" ? coreLevel(s, rules) : null;
  p.enteredAt = e.at;
  const newIndex = p.level === null ? -1 : LEVELS.indexOf(p.level);

  // Undo the breakthrough into the realm left and the previous realm's level-ups above the new level.
  const prevEntry = entryIndex(p.steps, prev);
  const undone = p.steps.filter(
    (x, i) =>
      !x.repented &&
      (i === entryAt || (i > prevEntry && i < entryAt && x.realm === prev && x.level !== null && LEVELS.indexOf(x.level) > newIndex)),
  );
  for (const x of undone) {
    x.repented = true;
    // Only milestones that earned a roll lose it; an override never rolled.
    const key = milestone(x.realm, x.level);
    if (x.kind !== "override" && !p.noRoll.includes(key)) p.noRoll.push(key);
    delete p.pendingRolls[String(x.step)];
    // The legendary item the step gave goes, worn or in the stash; sold or broken, nothing (ruling 103).
    if (x.legendary) removeStepLegendary(s, x.step, e.at);
  }
  record(s, e.at, "repent");

  // Escalation, counted per realm left over the lifetime (ruling 104).
  const count = (p.repents[realm] ?? 0) + 1;
  p.repents[realm] = count;
  const r = rules.realms.repent;
  const penalty = r.penalties[Math.min(count, r.penalties.length) - 1]!;
  loseItems(s, penalty.items, e.at, rules);
  s.gold -= s.gold * penalty.gold;
  s.qi -= s.qi * penalty.qi;
  s.main.flags.push({ at: e.at, code: "repented", id: realm, detail: String(count) });
  if (count > r.cyclingFlagAfter) s.main.flags.push({ at: e.at, code: "repent_cycling", id: realm, detail: String(count) });
  if (penalty.death && p.diedAt === null) {
    // Death takes worn gear too: the avatar is left in ordinary clothes (ruling 145).
    loseAllGear(s, e.at);
    // A drunk legendary potion dies with the avatar.
    s.inventory.legendaryPotionArmed = false;
    p.diedAt = e.at;
    p.deaths += 1;
    s.main.flags.push({ at: e.at, code: "died", id: realm, detail: String(count) });
  }
}

/**
 * Record a pending legendary roll; false when nothing is pending for that
 * step (the caller flags it). A legendary outcome is legendary armor or a
 * weapon of the step's realm, the realm entered for a breakthrough
 * (Foundation's for a Qi Condensation level-up), never a wearable, and
 * uncapped: milestones bound it (ruling 176).
 */
export function onBreakthroughRolled(s: CultivatorState, e: EventOf<"BreakthroughRolled">, rules: RulesConfig): boolean {
  const p = s.progress;
  if (!p.pendingRolls[String(e.step)]) return false;
  delete p.pendingRolls[String(e.step)];
  p.legendaryRolls[e.item] += 1;
  if (e.item === "legendary") {
    const step = p.steps[e.step - 1];
    if (step) {
      step.legendary = true;
      grantLegendary(s, { key: e.id, at: e.at, realm: step.realm, slot: e.slot, source: "step", step: step.step }, rules);
    }
  }
  return true;
}

/** Map a uniform u in [0, 1) to a step's legendary roll. The server draws u and stores the outcome. */
export function breakthroughRollOutcome(chance: number, u: number): "none" | "legendary" {
  if (!(u >= 0 && u < 1)) throw new RangeError("u must be in [0, 1)");
  return u < chance ? "legendary" : "none";
}

/** The slot of a legendary step roll, from where u landed below the chance (ruling 176); undefined when it isn't legendary. */
export function breakthroughRollSlot(chance: number, u: number): GearSlot | undefined {
  return breakthroughRollOutcome(chance, u) === "legendary" ? legendarySlotOutcome(u / chance) : undefined;
}

// ---- Projections ------------------------------------------------------------

/** Steps whose legendary roll is still to record, oldest first: what the server rolls. */
export function pendingBreakthroughRolls(state: CultivatorState): PendingBreakthroughRoll[] {
  return Object.values(state.progress.pendingRolls).sort((a, b) => a.step - b.step);
}

export interface ConqueredTribulation {
  tribulationId: string;
  title: string;
  criteria: string;
  /** The realm it was declared in and broken through. */
  realm: Realm;
  passedAt: number;
  evidence: number;
  /** The breakthrough that consumed it. */
  step: number;
  brokeThroughAt: number;
}

/**
 * The hall of fame (ruling 96): every tribulation a breakthrough consumed,
 * oldest first, optionally for one realm; a repented breakthrough's leave it
 * (ruling 107). The Spirit Realm spirit quotes a `nascent_soul` entry.
 */
export function conqueredTribulations(state: CultivatorState, realm?: Realm): ConqueredTribulation[] {
  const out: ConqueredTribulation[] = [];
  for (const step of state.progress.steps) {
    if (step.repented) continue;
    for (const id of step.tribulations) {
      const t = state.tribulations.items[id]!;
      if (realm !== undefined && t.realm !== realm) continue;
      out.push({ tribulationId: id, title: t.title, criteria: t.criteria, realm: t.realm, passedAt: t.passedAt!, evidence: t.evidence, step: step.step, brokeThroughAt: step.at });
    }
  }
  return out;
}

export interface HallEntry {
  tribulationId: string;
  title: string;
  criteria: string;
  /** The realm it was declared in. */
  realm: Realm;
  declaredAt: number;
  passedAt: number;
  completedAt: number;
  /** The claim's evidence and any added later (ruling 237). */
  evidence: EvidenceRef[];
  /**
   * What it counted toward: the breakthrough (or Immortal tally step) that consumed it, with the realm that step
   * entered; "pending" while it still counts toward the current realm's breakthrough; "none" when a core discipline
   * change closed it before any breakthrough (ruling 91).
   */
  counted: { kind: "step"; step: number; at: number; tally: boolean; entered: Realm } | { kind: "pending"; toward: Realm | null } | { kind: "none" };
}

/**
 * The Hall of Fame (rulings 96, 203, 237): every completed tribulation,
 * newest first, with its dates, evidence and the breakthrough it counted
 * toward, plus the Immortal tally. Repented breakthroughs don't count
 * (ruling 107): a tribulation a repent marked as faked is failed and leaves;
 * one only a repented step consumed shows what it counts toward now.
 */
export function hallOfFame(state: CultivatorState): { entries: HallEntry[]; immortalTally: number } {
  const consumedBy = new Map<string, ProgressStep>();
  for (const step of state.progress.steps) {
    if (step.repented) continue;
    for (const id of step.tribulations) consumedBy.set(id, step);
  }
  const entries: HallEntry[] = [];
  for (const [id, t] of Object.entries(state.tribulations.items)) {
    if (t.status !== "passed" || t.completedAt === null || t.passedAt === null) continue;
    const step = consumedBy.get(id);
    const counted: HallEntry["counted"] = step
      ? { kind: "step", step: step.step, at: step.at, tally: step.kind === "tally", entered: step.realm }
      : t.closedAt === null && t.realm === state.main.realm
        ? { kind: "pending", toward: NEXT_REALM[t.realm] ?? null }
        : { kind: "none" };
    entries.push({ tribulationId: id, title: t.title, criteria: t.criteria, realm: t.realm, declaredAt: t.declaredAt, passedAt: t.passedAt, completedAt: t.completedAt, evidence: t.evidenceRefs, counted });
  }
  entries.sort((a, b) => b.completedAt - a.completedAt || b.passedAt - a.passedAt);
  return { entries, immortalTally: immortalTally(state) };
}

export interface RealmStatus {
  realm: Realm;
  level: Level | null;
  next: NextStep | null;
  /** Foundation: completed toward great circle (of 3); Core Formation and Nascent Soul: completed and set size. `awaiting`: claimed, waiting to be completed (ruling 169). */
  tribulations: { passed: number; total: number; awaiting: number } | null;
  /** Immortal: tribulations completed there (ruling 203); null elsewhere. */
  tally: number | null;
  dead: boolean;
}

/** Realm, level and the next requirement, for the character screen (claims awaiting completion included). */
export function realmStatus(state: CultivatorState, rules: RulesConfig = RULES_V1): RealmStatus {
  const next = nextStep(state, rules);
  const realm = state.main.realm;
  const count = (list: Entry[]) => ({ passed: completed(list).length, total: list.length, awaiting: passed(list).length - completed(list).length });
  let tribulations: RealmStatus["tribulations"] = null;
  if (realm === "foundation_establishment") {
    const f = entries(state, "foundation_establishment").filter(live);
    tribulations = { passed: foundationPasses(state).length, total: 3, awaiting: passed(f).length - completed(f).length };
  }
  if (realm === "core_formation") tribulations = count(coreEntries(state));
  if (isSetRealm(realm)) tribulations = count(setEntries(state, realm));
  if (realm === "immortal") tribulations = count(entries(state, "immortal").filter(live));
  return {
    realm,
    level: state.progress.level,
    next,
    tribulations,
    tally: realm === "immortal" ? immortalTally(state) : null,
    dead: state.progress.diedAt !== null,
  };
}
