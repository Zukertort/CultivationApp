/**
 * Every tunable number lives here. A rules version is a frozen config plus
 * the engine code; rebalancing = a new version + replaying the event log.
 *
 * Numbers marked SIM are placeholders the design doc leaves to the economy
 * simulator.
 */
import type { ClassId, Difficulty, Effort } from "@cultivation/schema";

export const TIERS = ["turtle", "panda", "horse", "tiger", "lion"] as const;
export type Tier = (typeof TIERS)[number];

/** Soul colors from worst to best. Broken, Black and Violet are the weakening colors. */
export const SOUL_COLORS = ["broken", "black", "violet", "white", "green", "blue", "red", "golden", "translucent", "rainbow"] as const;
export type SoulColor = (typeof SOUL_COLORS)[number];
export const WEAKENING_COLORS: readonly SoulColor[] = ["broken", "black", "violet"];
export const GROWTH_COLORS: readonly SoulColor[] = ["green", "blue", "red", "golden", "translucent", "rainbow"];

/** Class groups (rulings 113-125): which paths a tagged Main task can also hone. */
export type ClassGroup = "soul" | "body" | "hybrid" | "unique";

/** Classes (rulings 113-125). Every number is a simulator value. */
export interface ClassRules {
  table: Record<ClassId, { group: ClassGroup; gold: number; qi: number }>;
  /** Gold to change class after the first, free choice (ruling 114). */
  changeGold: number;
  /**
   * A passed tribulation's class drop (rulings 119-120): the base chance,
   * Soul classes' bonus by growth soul color, Body classes' by fitness tier
   * (Hybrid takes the higher), and Unique's legendary-item chance.
   */
  drop: {
    chance: number;
    soulColorBonus: Partial<Record<SoulColor, number>>;
    tierBonus: Record<Tier, number>;
    uniqueLegendaryChance: number;
  };
  /**
   * The class's multiplier by step (ruling 204), indexed by step - 1: it
   * multiplies the gold and Qi bonuses, the drop bonus (not the base chance)
   * and the Unique legendary chance.
   */
  stepMultiplier: readonly number[];
  /** How long a soul wearable freezes a demon's growth, and a keep pet wearable holds the companion's tier (ruling 118). */
  wearables: {
    freezeDays: number;
    keepDays: number;
    /**
     * SIM: legendary wearables (ruling 177): `share` of wearable class drops
     * are legendary. A legendary soul wearable also adds `soulDamageBonus` to
     * every damage dealt to its demon while frozen; a legendary keep adds
     * `keepGoldBonus` to the additive gold pool while it keeps the tier; a
     * legendary halo wearable's ticket adds `haloBonus` instead of the
     * mastery ticket's bonus.
     */
    legendary: { share: number; soulDamageBonus: number; keepGoldBonus: number; haloBonus: number };
  };
}

/** Main realms in order. Step 1 holds the first four; Spirit Realm starts Step 2. */
export const REALMS = [
  "qi_condensation",
  "foundation_establishment",
  "core_formation",
  "nascent_soul",
  "spirit_realm",
  "void_god",
  "golden_god",
  "true_god",
  "sovereign",
  "immortal",
] as const;
export type Realm = (typeof REALMS)[number];

export type MainPath = "main" | "body" | "soul";

/** Bands a soul drop roll lands in; the "item" band (a common item) splits into the two potion kinds until Roadmap part 4 adds legendary items. */
export type SoulDropBand = "gold" | "qi" | "item" | "legendary" | "lose_gold" | "lose_qi" | "lose_item";

/** Age-based repetition decay (Body and Main, rulings 18-19). */
export interface RepetitionRules {
  /** Weeks of full value after a version's first completion (active time only). */
  fullValueWeeks: number;
  /** Value lost per week beyond that, as a fraction of base. */
  weeklyLoss: number;
  /** Floor, as a fraction of base. */
  floor: number;
}

/** Main path: tasks, quests and the procrastination tax. Every number here is a SIM value (ruling 47). */
export interface MainRules {
  /** Work points: difficulty points x effort weight (ruling 38). Each difficulty level is twice the work of the one below. */
  difficultyPoints: Record<Difficulty, number>;
  effortWeight: Record<Effort, number>;
  /**
   * Qi curve: [work points, Qi] anchors, starting at [0, 0], with slopes that
   * never decrease (convex), so one task always pays at least as much as the
   * same work split into pieces. Extrapolated past the last anchor with the
   * last slope.
   */
  qiCurve: readonly (readonly [number, number])[];
  /** Gold per work point, before decay and bonuses. Linear, so splitting never changes gold. */
  goldPerPoint: number;
  /** Simple tasks pay well in the first two realms and taper above (Qi only). */
  simpleDifficulties: readonly Difficulty[];
  simpleTaper: Record<Realm, number>;
  /**
   * A completed quest's bonus is this cap times the members' own Qi (ruling
   * 54). The cap grows with the members' total effort in days of work (each
   * effort weight / dayWeight), piecewise linear through these [days, cap]
   * anchors and flat past the last (ruling 51).
   */
  questBonusCap: readonly (readonly [number, number])[];
  /** Effort weight of one day of work: converts effort weights to days. */
  dayWeight: number;
  /**
   * Item drops from completed quests (ruling 52): the chance by the members'
   * total effort in days, through these [days, chance] anchors (flat past the
   * last); server-rolled; at most maxRollsPerDay per local day. An item is a
   * potion until Roadmap part 4 adds legendary items.
   */
  questDrops: { chance: readonly (readonly [number, number])[]; maxRollsPerDay: number };
  /**
   * "Work on this task today" (ruling 49): once per task per local day, pays
   * nothing. Total uses per one-time task by effort; efforts missing here
   * can't use it. It postpones Main's idle tax onto the task rather than
   * cancelling it (ruling 59).
   */
  workOn: {
    capByEffort: Partial<Record<Effort, number>>;
    recurringPeriods: readonly ("week" | "month" | "year")[];
  };
  /** Restores of one task within windowDays that flag it in the integrity log (ruling 48). */
  archiveChurn: { restores: number; windowDays: number };
  repetition: RepetitionRules;
  /** Paying completions per task name per local day (ruling 39). */
  maxPaidPerNamePerDay: number;
  maxDeadlineDays: number;
  /** Members a quest holds (ruling 54; the schema's limit). */
  maxQuestMembers: number;
  extension: {
    /** Days after the deadline when the one extension can still be bought. */
    windowDays: number;
    /** Price: the item's base gold (unfinished tasks for a quest), at least this. */
    minPrice: number;
  };
  /**
   * Date moves (ruling 221): free within `freeMinutes` of the item's creation
   * (typos); otherwise `goldShare` of the item's base gold (an open quest's
   * unfinished members), so moving costs a small share of what the work pays,
   * well under the extension and above zero. Moving one item `churn.moves`
   * times within `churn.windowDays` (free moves not counted) is flagged.
   */
  dateMove: { freeMinutes: number; goldShare: number; churn: { moves: number; windowDays: number } };
  /**
   * Descriptions (rulings 224, 246): one added later can be edited or cleared for free
   * within `editMinutes` of adding it, then it locks; `corrections` locked descriptions
   * can be replaced per journey (the one-time fix), each in the integrity log.
   */
  description: { editMinutes: number; corrections: number };
  /** Unflagging a stressful task completed at least this many times while flagged says it no longer weighs on you (ruling 247). */
  stressfulReleaseVictories: number;
  tax: {
    /** Main's tax for one idle day; a missed occurrence costs this x (period days / count). */
    main: { qi: number; gold: number };
    /** Body and Soul pay this fraction of Main's tax (1/5). */
    sideFraction: number;
    /** Days without activity before the idle tax starts. */
    graceDays: Record<MainPath, number>;
    /**
     * How occurrences owed in a partly active period count: "fractional"
     * charges the exact share (ruling 48); "floor" rounds down, which let
     * nightly archive-and-restore dodge a daily task.
     */
    partialPeriods: "floor" | "fractional";
  };
  debtCap: { qi: number; gold: number };
  comeback: { tasks: number; minDifficulty: Difficulty; windowDays: number };
  /** Push notification lead times before a quest deadline, in hours. */
  questDeadlineAlertHours: readonly number[];
}

/** Tribulations (rulings 64-71, 200). Every number is a simulator value. */
export interface TribulationRules {
  minDeadlineHours: number;
  maxDeadlineDays: number;
  /** The gold a failure takes (floored at 0, never debt; ruling 65); the Qi part comes from the next threshold (rulings 80, 92). */
  failure: { gold: number };
  /** Edits are free this long after declaring (ruling 67). */
  freeEditMinutes: number;
  /** An edit's price before `lateEditFrom` of the time span has passed, times the realm factor; after it, a failure's loss (rulings 93, 170). */
  editQi: number;
  lateEditFrom: number;
  /** Deleting an open tribulation costs a failure's loss plus this share, floored like a failure; a failed one costs `deleteFailedQi` times the realm factor (rulings 93, 170). */
  deleteOpenExtra: number;
  deleteFailedQi: number;
  /** Step 2+: declaring a tribulation after the set is locked costs this times the realm factor (ruling 200). */
  addAfterLockQi: number;
  /** Evidence references a tribulation keeps at most, the claim's and those added later (ruling 237). */
  maxEvidence: number;
  /** A passed tribulation's item roll (ruling 68): its chance, and at most one roll per `cooldownDays`. */
  item: { chance: number; cooldownDays: number };
  /** Push alerts before a deadline, in hours. */
  alertHours: readonly number[];
}

/** Each realm's step: Step 1 holds the first four realms, then one realm per step up to Immortal, Step 7 (rulings 199-205). */
export const REALM_STEP: Record<Realm, number> = {
  qi_condensation: 1,
  foundation_establishment: 1,
  core_formation: 1,
  nascent_soul: 1,
  spirit_realm: 2,
  void_god: 3,
  golden_god: 4,
  true_god: 5,
  sovereign: 6,
  immortal: 7,
};

/** The Step 1 realms (ruling 73). */
export const STEP_ONE_REALMS = ["qi_condensation", "foundation_establishment", "core_formation", "nascent_soul"] as const;
export type StepOneRealm = (typeof STEP_ONE_REALMS)[number];

/** Realms and levels, Step 1 (rulings 73-86). Every number is a simulator value. */
export interface RealmRules {
  /**
   * SIM: K, Foundation's completion cost: the Qi a claimed tribulation costs to complete (ruling 169), doubling per
   * realm with `factor`. Qi Condensation has none.
   */
  completionK: number;
  /**
   * The realm factor: 1, 1, 2, 4, 8 from Qi Condensation to Spirit Realm (ruling 170), doubling per realm up to
   * Immortal's 256 (ruling 199). Every Qi price, the debt cap, gear stats and one-time gear prices scale with it;
   * recurring costs don't.
   */
  factor: Record<Realm, number>;
  /**
   * SIM: multiplies every Qi gain in the realm, on top of the bonus pool (ruling 212). 1 through Nascent Soul; from
   * Spirit Realm up, the smallest value at which the honest studier wearing the realm's shop weapon waits under a
   * month on average for completion Qi (`pnpm sim:ascent`'s search), so achievement sets the pace (ruling 169).
   */
  qiGain: Record<Realm, number>;
  /** Core Formation: the passed shares for mid, late and great circle; the breakthrough comes at 100% (ruling 78). */
  coreShares: readonly [number, number, number];
  /** Core Formation's percentage counts once its set holds this many tribulations. */
  coreMinSet: number;
  /** A set realm's set (Nascent Soul through Sovereign) is locked within this many days of entering, or locked as it stands (rulings 79, 199). */
  lockWithinDays: number;
  /** A tribulation failure takes this share of the current threshold, and down to (1 - share) of it (ruling 80). */
  failureShare: number;
  /** Changing Body or Soul after Qi Condensation; changing Main in Foundation; changing the core discipline (rulings 88, 90, 91). */
  prices: { areaChangeQi: number; foundationSwitchQi: number; coreChangeQi: number };
  /** A legendary roll's base chance: every level-up's, and each realm breakthrough's by the realm entered (rulings 94, 111). */
  legendaryBaseChance: { level: number; breakthrough: Record<Exclude<Realm, "qi_condensation">, number> };
  /**
   * Repent (rulings 101-106): the penalty for each repent in the same realm
   * (the last applies to every later one), the repent count after which the
   * integrity log flags cycling, and a revival quest's minimum work in days.
   */
  repent: {
    penalties: readonly { items: number | "all"; gold: number; qi: number; death: boolean }[];
    cyclingFlagAfter: number;
    revivalWorkDays: number;
  };
  /** Closed-door rest started this close to an open tribulation's deadline is logged (ruling 86). */
  closedDoorFlagHours: number;
}

export interface SoulRules {
  /** All HP values are percentages of a demon's maximum (0-100). */
  startHp: number;
  maxHp: number;
  /** HP removed by a completed positive task. */
  positiveDamage: number;
  /** HP added by a logged negative task. */
  negativeHeal: number;
  passive: {
    /** Days without a positive task (rest excluded) before a demon starts healing. */
    graceDays: number;
    /** Base healing per day after the grace period. */
    hpPerDay: number;
    /** SIM: multiplier on hpPerDay by the current soul color (2x at Rainbow per the doc). */
    colorMultiplier: Record<SoulColor, number>;
  };
  /** A defeated demon that climbs back to this HP revives. */
  reviveHp: number;
  /** A demon strictly above these HP values triggers the color at day's end. */
  weakening: { violet: number; black: number; broken: number };
  /** Minimum demons created (existing) and currently defeated for each growth color. */
  growth: {
    green: { created: number; defeated: number };
    blue: { created: number; defeated: number };
    red: { created: number; defeated: number };
    /** Golden and above: every demon defeated, at least this many. */
    goldenMinDemons: number;
    /**
     * Days on the Golden clock needed for Golden, Translucent and Rainbow. The
     * clock starts when the Golden condition first holds, pauses during rest,
     * and resets when any defeated demon revives.
     */
    goldenClockDays: { golden: number; translucent: number; rainbow: number };
  };
  /** Minimum days between two new demons. */
  newDemonCooldownDays: number;
  /** A demon can't be deleted until it is this many days old. */
  deletionLockDays: number;
  /** Deleting at a weakening color feeds the remaining demons until the strongest is at this HP. */
  deletionFeedToHp: number;
  /** A renamed demon below this HP is raised to it. */
  renameMinHp: number;
  drops: {
    /**
     * Odds in basis points per soul color; the rest of 10000 is "none".
     * Growth colors hold gains (rolled by positive tasks), weakening colors
     * hold losses (rolled by negative tasks). The doc fixes each color's
     * total; SIM: the split of "gain/loss (items, gold or Qi)".
     */
    oddsBp: Record<SoulColor, Partial<Record<SoulDropBand, number>>>;
    /** Drop rolls earned per local day, across tasks and quests (a quest earns one per demon hit). */
    maxRollsPerDay: number;
    /** SIM: amounts. Gains get the gold/Qi multipliers; losses don't and never go below 0. Gold is about one routine's worth. */
    gold: number;
    qi: number;
    loseGold: number;
    loseQi: number;
  };
  /** Push alerts fire when a demon is within this many HP points of a threshold. */
  alertMargin: number;
}

export interface TierRules {
  /** Food meter size in treats. */
  capacity: number;
  /** Treats lost per week while not resting. */
  weeklyLoss: number;
  /** Additive gold bonus on Body and Main gold only (0.35 = +35%; ruling 35). */
  goldBonus: number;
  /** Additive Qi bonus on core tasks and quests (applied by the Main path). */
  coreQiBonus: number;
  /** Legendary chance added after a breakthrough (applied by the Main path). */
  breakthroughLegendaryChance: number;
}

/** Realms gear exists for (rulings 137-139, 206): from Foundation, where the first free robe is given, to Immortal. */
export const GEAR_REALMS = [
  "foundation_establishment",
  "core_formation",
  "nascent_soul",
  "spirit_realm",
  "void_god",
  "golden_god",
  "true_god",
  "sovereign",
  "immortal",
] as const;
export type GearRealm = (typeof GEAR_REALMS)[number];
/** Realms with their own prices: every realm (ruling 206). */
export const PRICE_REALMS = ["qi_condensation", ...GEAR_REALMS] as const;
export type PriceRealm = (typeof PRICE_REALMS)[number];
/** Robe: the free armor given on first entering a realm; shop: bought; legendary: from a legendary roll, never bought (ruling 176). */
export type GearKind = "robe" | "shop" | "legendary";

/**
 * Base gear (rulings 137-145). Stats are fixed per realm and kind and never
 * change with the cultivator's realm or the item's damage. The ladder at any
 * realm R: robe(R) < shop(R) < robe(R+1) < legendary(R) < shop(R+1). Every
 * number is a simulator value; prices are provisional until the shop.
 */
export interface GearRules {
  /** Armor: Qi and gold taken off a tribulation failure's loss (never below 0). Robes are armor. */
  armor: Record<GearKind, Record<GearRealm, { qi: number; gold: number }>>;
  /** Weapons: a share added to the additive Qi pool on every Qi gain. There is no free weapon. */
  weapon: Record<Exclude<GearKind, "robe">, Record<GearRealm, number>>;
  /** Shop price of the realm's gear by slot. */
  shopGold: Record<"armor" | "weapon", Record<GearRealm, number>>;
  /** An item's value: its kind's factor x its realm's shop price for the slot (ruling 155). Buying costs the full shop price. */
  valueFactor: Record<GearKind, number>;
  /** SIM: an item sells for this share of its value, less its damage's share; free robes can't be sold (ruling 155). */
  sellShare: number;
  /** SIM: a full repair costs this share of the Foundation value of the same kind and slot, prorated by damage, in every realm (rulings 155, 172). */
  repairShare: number;
  /**
   * SIM: a midnight that would damage armor, with no armor worn that day, takes Qi and gold instead (ruling 154): each
   * this many times the repair of Foundation's shop armor for that damage, in every realm (ruling 172). Never in Qi Condensation.
   */
  unarmoredLossFactor: number;
  /** Damage, in basis points of durability, at each local midnight without rest, by fitness tier, to every armor worn that local day (the weapon isn't hit). */
  companionDamageBp: Record<Tier, number>;
  /** Damage to one item worn at a failed tribulation's deadline, armor or weapon (ruling 166). */
  failureDamageBp: number;
  /** The push and the avatar's warning fire at this much damage (95%). */
  warnAtBp: number;
  /** The avatar's "getting damaged" line (in the app, no push) from this much damage on (50%; ruling 153). */
  careAtBp: number;
  /** The before-deadline warning looks at tribulations due within this many hours (ruling 153). */
  riskHours: number;
  /**
   * SIM: repeatable sources (soul drops, the roulette) give at most one
   * legendary item each per this many rolling days; other legendary hits in
   * the window pay that source's gold instead (ruling 176).
   */
  legendaryCapDays: number;
}

export interface RulesConfig {
  version: string;
  tiers: Record<Tier, TierRules>;
  treats: { exercise: number; routine: number };
  /** Max routines per local day that pay out. Exercises are uncapped. */
  routinesPerDayCap: number;
  /** A new companion starts at this fraction of its meter, in both directions. */
  tierStartFraction: number;
  /** SIM: base gold before the tier bonus. */
  gold: { exercise: number; routine: number };
  /**
   * Body repetition decay penalizes stagnation, not consistency: a version of
   * an exercise or routine pays full value for a while after its first
   * completion, however often it is done, then decays week by week until the
   * cultivator levels it up ("BJJ" -> "BJJ II").
   */
  repetition: RepetitionRules;
  /** Poses from Skill; the Qi bonus applies to every Qi gain (ruling 35). */
  poses: { name: string; minMastered: number; qiBonus: number }[];
  /** A halo ticket adds `legendaryBonus` to the next level-up or breakthrough's legendary roll (ruling 83). */
  halo: { visibleDays: number; ticketDays: number; legendaryBonus: number };
  /**
   * Skills (rulings 219, 252): from `rulesFrom` on, a new skill needs a name no other skill has (trimmed, ignoring
   * case) and at least `minRanks` ranks, and a mastery within `quickMasteryDays` of the skill's definition is logged
   * in the integrity log. Events before `rulesFrom` replay as they were (duplicates and one-rank skills are kept).
   */
  skills: {
    rulesFrom: number;
    minRanks: number;
    quickMasteryDays: number;
    /** Ranks a new skill may have (ruling 253). */
    maxRanks: number;
    /**
     * A new rank above the current one pays this gold, with the Body gold multipliers (ruling 253); at most one paid
     * rank-up per skill per `rankUpCooldownDays` rolling days. Re-recording a rank pays nothing.
     */
    rankUpGold: number;
    rankUpCooldownDays: number;
  };
  /** Qi for petting the Lion, once a local day, before multipliers (ruling 127). SIM. */
  lionPetQi: number;
  rest: {
    /** SIM: vacation price per day, by realm: about this many days of physical-practice income (ruling 161). */
    vacationGoldPerDay: Record<PriceRealm, number>;
    /** A vacation lasts at most this many days, and at most `vacationMaxDaysPerWindow` days fall in any `vacationWindowDays` (ruling 161). */
    vacationMaxDays: number;
    vacationWindowDays: number;
    vacationMaxDaysPerWindow: number;
    closedDoorMaxDays: number;
    closedDoorWindowDays: number;
    closedDoorMaxDaysPerWindow: number;
    /** Closed-door rest needs the oath from this instant on (ruling 173); earlier closed-door events replay without it. */
    closedDoorOathFrom: number;
    /** Closed-door rest starting within this many hours of a vacation's end is logged (ruling 173, like ruling 86). */
    closedDoorAfterVacationHours: number;
  };
  /** Roulette odds in basis points (sum = 10000). */
  roulette: {
    oddsBp: { gold: number; qi: number; potion: number; legendary: number; scale: number };
    /** SIM: payout for the gold and Qi prizes. */
    goldPrize: number;
    qiPrize: number;
  };
  scales: { goldBonusEach: number; qiBonusEach: number; forWings: number };
  wings: { goldBonus: number; qiBonus: number };
  /**
   * Potions (ruling 58): only obtained, never crafted. Every potion drop (a
   * soul or quest "item", a roulette potion) is a legendary potion with
   * probability `legendaryShare`, else a gain potion; the server rolls it.
   */
  potions: {
    legendaryShare: number;
    /** A gain potion adds this to the additive gold and Qi pool for `hours`; one active at a time. SIM: its shop price by realm, never below Foundation's robe (ruling 160). */
    gain: { bonus: number; hours: number; gold: Record<PriceRealm, number> };
    /** A drunk legendary potion is armed (one at a time) and adds this to the next realm breakthrough's legendary roll (ruling 151). */
    legendary: { chanceBonus: number };
  };
  soul: SoulRules;
  main: MainRules;
  tribulations: TribulationRules;
  realms: RealmRules;
  classes: ClassRules;
  gear: GearRules;
  notifications: {
    /** Push notifications per local day; the most urgent are kept. */
    maxPerDay: number;
    /** How far ahead local notifications are scheduled (rebuilt after every event). */
    horizonDays: number;
    /** Push when the companion is projected to fall to this fraction of its meter. */
    companionHungryFraction: number;
    /** The daily reminder's local time until the cultivator sets one, in minutes after midnight (ruling 128). */
    defaultReminderMinutes: number;
  };
  /** Scriptures (rulings 268, 278): each fragment's price in gold, the same in every realm. */
  scriptures: { fragmentGold: Record<string, number> };
  /** The Cultivator Guidance box on Home (ruling 229): when each situation starts to show. */
  guidance: {
    /** An open tribulation due within this many hours. */
    tribulationHours: number;
    /** A demon within this many HP of the first weakening line (70), or a defeated one within this many of reviving. */
    demonMarginHp: number;
    /** The companion's food at or below this fraction of its meter. */
    companionFraction: number;
  };
}

export const RULES_V1: RulesConfig = Object.freeze({
  version: "1.42.0",
  tiers: {
    turtle: { capacity: 30, weeklyLoss: 10, goldBonus: 0.01, coreQiBonus: 0, breakthroughLegendaryChance: 0 },
    panda: { capacity: 800, weeklyLoss: 200, goldBonus: 0.1, coreQiBonus: 0, breakthroughLegendaryChance: 0 },
    horse: { capacity: 1600, weeklyLoss: 300, goldBonus: 0.2, coreQiBonus: 0.1, breakthroughLegendaryChance: 0 },
    tiger: { capacity: 3200, weeklyLoss: 400, goldBonus: 0.3, coreQiBonus: 0.15, breakthroughLegendaryChance: 0 },
    lion: { capacity: 5000, weeklyLoss: 500, goldBonus: 0.35, coreQiBonus: 0.15, breakthroughLegendaryChance: 0.02 },
  },
  treats: { exercise: 10, routine: 200 },
  routinesPerDayCap: 2,
  tierStartFraction: 0.5,
  gold: { exercise: 1, routine: 10 },
  repetition: { fullValueWeeks: 4, weeklyLoss: 0.15, floor: 0.25 },
  poses: [
    { name: "standing", minMastered: 0, qiBonus: 0 },
    { name: "heroic", minMastered: 1, qiBonus: 0.01 },
    { name: "warrior", minMastered: 3, qiBonus: 0.02 },
    { name: "knight", minMastered: 6, qiBonus: 0.03 },
    { name: "king", minMastered: 10, qiBonus: 0.05 },
  ],
  halo: { visibleDays: 30, ticketDays: 90, legendaryBonus: 0.1 },
  // Dec 13, 2026, 02:30 UTC: the session that added the rule (ruling 252); earlier skills are kept as they were.
  // SIM: tools/sim/src/ranks.ts sets rankUpGold in days of physical-practice income (ruling 253).
  skills: { rulesFrom: Date.UTC(2026, 11, 13, 2, 30), minRanks: 2, quickMasteryDays: 7, maxRanks: 10, rankUpGold: 17, rankUpCooldownDays: 7 },
  // About a third of a daily mid study session.
  lionPetQi: 3,
  rest: {
    // Flat above Nascent Soul: recurring costs don't scale (rulings 161, 172, 206).
    vacationGoldPerDay: {
      qi_condensation: 14,
      foundation_establishment: 17,
      core_formation: 18,
      nascent_soul: 18,
      spirit_realm: 18,
      void_god: 18,
      golden_god: 18,
      true_god: 18,
      sovereign: 18,
      immortal: 18,
    },
    vacationMaxDays: 14,
    vacationWindowDays: 91,
    vacationMaxDaysPerWindow: 30,
    closedDoorMaxDays: 14,
    closedDoorWindowDays: 91,
    closedDoorMaxDaysPerWindow: 30,
    // Rules 1.26.0, Nov 28, 2026 (UTC).
    closedDoorOathFrom: Date.UTC(2026, 10, 28),
    closedDoorAfterVacationHours: 72,
  },
  roulette: {
    oddsBp: { gold: 5000, qi: 3000, potion: 1800, legendary: 190, scale: 10 },
    // Ruling 198: 100 before rules 1.29.0, 10 in 1.29.0, 7 since 1.30.0 (Step 2's class multipliers raised spin income).
    // Physical practice spinning its own tickets earns at most 1.5 times its income without spinning, the unit shop
    // prices are set in (ruling 159).
    goldPrize: 7,
    qiPrize: 50,
  },
  scales: { goldBonusEach: 0.1, qiBonusEach: 0.05, forWings: 9 },
  wings: { goldBonus: 1.0, qiBonus: 0.5 },
  potions: { legendaryShare: 0.5, gain: { bonus: 0.1, hours: 24, gold: { qi_condensation: 42, foundation_establishment: 42, core_formation: 46, nascent_soul: 46, spirit_realm: 46, void_god: 46, golden_god: 46, true_god: 46, sovereign: 46, immortal: 46 } }, legendary: { chanceBonus: 0.05 } },
  notifications: { maxPerDay: 3, horizonDays: 14, companionHungryFraction: 0.05, defaultReminderMinutes: 9 * 60 },
  guidance: { tribulationHours: 72, demonMarginHp: 5, companionFraction: 0.05 },
  soul: {
    startHp: 50,
    maxHp: 100,
    positiveDamage: 5,
    negativeHeal: 10,
    passive: {
      graceDays: 3,
      hpPerDay: 1,
      colorMultiplier: {
        broken: 1,
        black: 1,
        violet: 1,
        white: 1,
        green: 1.1,
        blue: 1.2,
        red: 1.3,
        golden: 1.4,
        translucent: 1.6,
        rainbow: 2,
      },
    },
    reviveHp: 50,
    weakening: { violet: 70, black: 80, broken: 90 },
    growth: {
      green: { created: 1, defeated: 1 },
      blue: { created: 3, defeated: 3 },
      red: { created: 6, defeated: 6 },
      goldenMinDemons: 7,
      goldenClockDays: { golden: 7, translucent: 30, rainbow: 365 },
    },
    newDemonCooldownDays: 7,
    deletionLockDays: 7,
    deletionFeedToHp: 80,
    renameMinHp: 50,
    drops: {
      oddsBp: {
        rainbow: { gold: 4000, legendary: 2000 },
        translucent: { gold: 1000 },
        golden: { gold: 300, qi: 300, item: 200 },
        red: { gold: 200, qi: 200, item: 200 },
        blue: { gold: 150, qi: 150, item: 100 },
        green: { gold: 100, qi: 50, item: 50 },
        white: {},
        violet: { lose_gold: 200, lose_qi: 200, lose_item: 100 },
        black: { lose_gold: 1000 },
        broken: { lose_gold: 2000, lose_item: 500 },
      },
      maxRollsPerDay: 3,
      gold: 10,
      qi: 10,
      loseGold: 20,
      loseQi: 10,
    },
    alertMargin: 5,
  },
  main: {
    difficultyPoints: { trivial: 1, easy: 2, mid: 4, hard: 8, deadly: 16 },
    effortWeight: { quick: 0.25, session: 1, day: 4, project: 16 },
    qiCurve: [
      [0, 0],
      [1, 1],
      [2, 3],
      [4, 8],
      [8, 20],
      [16, 50],
    ],
    goldPerPoint: 1.25,
    simpleDifficulties: ["trivial", "easy"],
    simpleTaper: {
      qi_condensation: 1,
      foundation_establishment: 1,
      core_formation: 0.5,
      nascent_soul: 0.25,
      spirit_realm: 0.1,
      void_god: 0.1,
      golden_god: 0.1,
      true_god: 0.1,
      sovereign: 0.1,
      immortal: 0.1,
    },
    // Bands (ruling 51): about a day 2-5%, a week 10-20%, a year 30-50%; SIM: the midpoints.
    questBonusCap: [
      [0, 0],
      [1, 0.035],
      [7, 0.15],
      [365, 0.4],
    ],
    dayWeight: 4,
    // SIM: below any tribulation drop, scaled by the same effort bands.
    questDrops: {
      chance: [
        [0, 0],
        [1, 0.02],
        [7, 0.08],
        [365, 0.25],
      ],
      maxRollsPerDay: 2,
    },
    workOn: { capByEffort: { day: 3, project: 30 }, recurringPeriods: ["week", "month", "year"] },
    archiveChurn: { restores: 3, windowDays: 30 },
    repetition: { fullValueWeeks: 4, weeklyLoss: 0.15, floor: 0.25 },
    maxPaidPerNamePerDay: 2,
    maxDeadlineDays: 365,
    maxQuestMembers: 52,
    extension: { windowDays: 3, minPrice: 5 },
    // SIM: tools/sim/src/datemove.ts (ruling 221).
    dateMove: { freeMinutes: 60, goldShare: 0.1, churn: { moves: 3, windowDays: 30 } },
    description: { editMinutes: 60, corrections: 1 },
    stressfulReleaseVictories: 3,
    tax: {
      main: { qi: 5, gold: 5 },
      sideFraction: 0.2,
      graceDays: { main: 3, body: 7, soul: 7 },
      partialPeriods: "fractional",
    },
    // Times the realm factor (ruling 170).
    debtCap: { qi: 50, gold: 50 },
    comeback: { tasks: 3, minDifficulty: "easy", windowDays: 3 },
    questDeadlineAlertHours: [72, 48, 24, 1],
  },
  tribulations: {
    minDeadlineHours: 24,
    maxDeadlineDays: 365,
    // About a week of an honest studier's Main gold (193 a month).
    failure: { gold: 45 },
    freeEditMinutes: 60,
    editQi: 20,
    lateEditFrom: 0.75,
    deleteOpenExtra: 0.02,
    deleteFailedQi: 40,
    addAfterLockQi: 20,
    // The hall of fame keeps at most this many evidence references per tribulation, the claim's included (ruling 237).
    maxEvidence: 30,
    item: { chance: 0.5, cooldownDays: 7 },
    alertHours: [72, 48, 24, 1],
  },
  realms: {
    // Foundation's total stays about 1,050 (3 x 350). Real achievement, not Qi, sets Nascent Soul's pace (ruling 169).
    completionK: 350,
    factor: {
      qi_condensation: 1,
      foundation_establishment: 1,
      core_formation: 2,
      nascent_soul: 4,
      spirit_realm: 8,
      void_god: 16,
      golden_god: 32,
      true_god: 64,
      sovereign: 128,
      immortal: 256,
    },
    // From `pnpm sim:qi-pace` (Dec 6, 2026): the smallest ×0.25 step per realm at which the honest studier with the
    // realm's shop weapon waits under 30 days on average for completion Qi. Immortal's one tribulation a year needs less.
    qiGain: {
      qi_condensation: 1,
      foundation_establishment: 1,
      core_formation: 1,
      nascent_soul: 1,
      spirit_realm: 2.5,
      void_god: 4,
      golden_god: 6.75,
      true_god: 9.75,
      sovereign: 13,
      immortal: 7.25,
    },
    coreShares: [0.3, 0.6, 0.9],
    coreMinSet: 5,
    lockWithinDays: 90,
    failureShare: 0.25,
    prices: { areaChangeQi: 30, foundationSwitchQi: 125, coreChangeQi: 275 },
    legendaryBaseChance: {
      level: 0.02,
      breakthrough: {
        foundation_establishment: 0.05,
        core_formation: 0.1,
        nascent_soul: 0.2,
        spirit_realm: 0.3,
        void_god: 0.4,
        golden_god: 0.5,
        true_god: 0.6,
        sovereign: 0.7,
        immortal: 0.8,
      },
    },
    repent: {
      penalties: [
        { items: 0, gold: 0, qi: 0, death: false },
        { items: 1, gold: 0, qi: 0, death: false },
        { items: 2, gold: 0.25, qi: 0, death: false },
        { items: "all", gold: 0.5, qi: 0.3, death: false },
        { items: "all", gold: 1, qi: 1, death: true },
      ],
      cyclingFlagAfter: 3,
      revivalWorkDays: 7,
    },
    closedDoorFlagHours: 72,
  },
  gear: {
    armor: {
      // Qi doubles per realm like the failure's Qi loss (ruling 171); gold stays flat like the failure's 45 gold.
      robe: {
        foundation_establishment: { qi: 8, gold: 4 },
        core_formation: { qi: 16, gold: 4 },
        nascent_soul: { qi: 32, gold: 4 },
        spirit_realm: { qi: 64, gold: 4 },
        void_god: { qi: 128, gold: 4 },
        golden_god: { qi: 256, gold: 4 },
        true_god: { qi: 512, gold: 4 },
        sovereign: { qi: 1024, gold: 4 },
        immortal: { qi: 2048, gold: 4 },
      },
      shop: {
        foundation_establishment: { qi: 12, gold: 6 },
        core_formation: { qi: 24, gold: 6 },
        nascent_soul: { qi: 48, gold: 6 },
        spirit_realm: { qi: 96, gold: 6 },
        void_god: { qi: 192, gold: 6 },
        golden_god: { qi: 384, gold: 6 },
        true_god: { qi: 768, gold: 6 },
        sovereign: { qi: 1536, gold: 6 },
        immortal: { qi: 3072, gold: 6 },
      },
      legendary: {
        foundation_establishment: { qi: 20, gold: 10 },
        core_formation: { qi: 40, gold: 10 },
        nascent_soul: { qi: 80, gold: 10 },
        spirit_realm: { qi: 160, gold: 10 },
        void_god: { qi: 320, gold: 10 },
        golden_god: { qi: 640, gold: 10 },
        true_god: { qi: 1280, gold: 10 },
        sovereign: { qi: 2560, gold: 10 },
        immortal: { qi: 5120, gold: 10 },
      },
    },
    weapon: {
      // Shop 2, 4, 8, 16% to Spirit Realm, doubling on to Immortal's 512%; legendary 1.5x the shop item (rulings 171, 206).
      shop: {
        foundation_establishment: 0.02,
        core_formation: 0.04,
        nascent_soul: 0.08,
        spirit_realm: 0.16,
        void_god: 0.32,
        golden_god: 0.64,
        true_god: 1.28,
        sovereign: 2.56,
        immortal: 5.12,
      },
      legendary: {
        foundation_establishment: 0.03,
        core_formation: 0.06,
        nascent_soul: 0.12,
        spirit_realm: 0.24,
        void_god: 0.48,
        golden_god: 0.96,
        true_god: 1.92,
        sovereign: 3.84,
        immortal: 7.68,
      },
    },
    shopGold: {
      // Foundation: about 5 and 7 days of physical-practice income (ruling 159); one-time prices double per realm (ruling 172).
      armor: {
        foundation_establishment: 84,
        core_formation: 168,
        nascent_soul: 336,
        spirit_realm: 672,
        void_god: 1344,
        golden_god: 2688,
        true_god: 5376,
        sovereign: 10752,
        immortal: 21504,
      },
      weapon: {
        foundation_establishment: 117,
        core_formation: 234,
        nascent_soul: 468,
        spirit_realm: 936,
        void_god: 1872,
        golden_god: 3744,
        true_god: 7488,
        sovereign: 14976,
        immortal: 29952,
      },
    },
    valueFactor: { robe: 0.5, shop: 1, legendary: 2 },
    sellShare: 0.7,
    // Below a failure's Qi and gold in every realm (the pricing rule).
    repairShare: 0.1,
    unarmoredLossFactor: 2,
    companionDamageBp: { turtle: 500, panda: 300, horse: 200, tiger: 100, lion: 0 },
    failureDamageBp: 2000,
    warnAtBp: 9500,
    careAtBp: 5000,
    riskHours: 72,
    legendaryCapDays: 365,
  },
  // Accepted until a simulator review says otherwise (ruling 302): about 0.5, 1, 2 and 3 days of physical-practice income (ruling 159, 13.5-18.3 gold a
  // day), by the fragment's theme realm: cheap, but some effort.
  scriptures: {
    fragmentGold: {
      "the-first-oath": 8,
      "the-meeting-of-ten-thousand-paths": 18,
      "the-sovereign-who-ascended": 36,
      "the-sovereign-who-burned-the-scriptures": 36,
      "the-nameless-immortal": 54,
    },
  },
  classes: {
    table: {
      bard: { group: "soul", gold: 0.1, qi: 0.02 },
      erudite: { group: "soul", gold: 0.02, qi: 0.1 },
      warrior: { group: "body", gold: 0.1, qi: 0.02 },
      knight: { group: "body", gold: 0.02, qi: 0.1 },
      dancer: { group: "hybrid", gold: 0.01, qi: 0.07 },
      acrobat: { group: "hybrid", gold: 0.07, qi: 0.01 },
      monk: { group: "unique", gold: 0.15, qi: 0.05 },
      sorcerer: { group: "unique", gold: 0.05, qi: 0.15 },
    },
    // About 2.5 months of an honest studier's Main gold.
    changeGold: 500,
    drop: {
      chance: 0.5,
      soulColorBonus: { green: 0.02, blue: 0.04, red: 0.06, golden: 0.08, translucent: 0.1, rainbow: 0.12 },
      tierBonus: { turtle: 0, panda: 0.02, horse: 0.04, tiger: 0.06, lion: 0.08 },
      // Rulings 120, 178: matches the Body and Hybrid wearables' value in days of income per claim (legendary simulator).
      // The Soul group is left out: its wearables' value is the soul color, which income doesn't measure.
      uniqueLegendaryChance: 0.06,
    },
    stepMultiplier: [1, 2, 3, 4, 5, 6, 7],
    wearables: { freezeDays: 7, keepDays: 30, legendary: { share: 0.1, soulDamageBonus: 0.5, keepGoldBonus: 0.05, haloBonus: 0.15 } },
  },
} satisfies RulesConfig);
