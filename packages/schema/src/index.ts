import { z } from "zod";

/**
 * Event schema. Events are immutable facts; every derived number in the game
 * comes from replaying them through @cultivation/rules.
 *
 * Conventions:
 * - `at` is epoch milliseconds (UTC). The rules engine never reads a clock.
 * - Random outcomes are stored in the event (see RouletteSpun.prize), never
 *   re-rolled on replay.
 * - Ids are client-generated (e.g. UUIDv7) so events can be created offline.
 */

const id = z.string().min(1).max(128);
const epochMs = z.number().int().nonnegative();

const base = {
  id,
  userId: id,
  at: epochMs,
};

/**
 * Gear slots (ruling 137). Defined early: a legendary outcome carries the
 * slot the server rolled for it (Roadmap part 4). Events from before part 4
 * have none; the rules engine then picks the slot from a hash of the event id.
 */
export const GearSlot = z.enum(["armor", "weapon"]);

// ---- Onboarding -----------------------------------------------------------

export const OATH_TEXT = "I will not fake my achievements and I will cultivate with all my heart.";

export const CultivatorCreated = z.object({
  ...base,
  type: z.literal("CultivatorCreated"),
  name: z.string().min(1).max(64),
  /** Minutes east of UTC; sets the cultivator's day boundary (Buenos Aires = -180). */
  tzOffsetMinutes: z.number().int().min(-14 * 60).max(14 * 60),
  oath: z.literal(OATH_TEXT),
});

// ---- Body: exercises and routines -----------------------------------------

export const BodyActivityKind = z.enum(["exercise", "routine"]);

/**
 * Raising a task's difficulty means defining a new named version
 * ("Squats" -> "Squats II"), which gets a new activityId and restarts the
 * repetition-decay clock.
 */
export const BodyActivityDefined = z.object({
  ...base,
  type: z.literal("BodyActivityDefined"),
  activityId: id,
  name: z.string().min(1).max(80),
  kind: BodyActivityKind,
});

export const BodyActivityLogged = z.object({
  ...base,
  type: z.literal("BodyActivityLogged"),
  activityId: id,
});

// ---- Body: skills and mastery ----------------------------------------------

export const SkillDefined = z.object({
  ...base,
  type: z.literal("SkillDefined"),
  skillId: id,
  name: z.string().min(1).max(80),
  /** Ordered ranks; the last one is what the cultivator defines as mastery. */
  ranks: z.array(z.string().min(1).max(40)).min(1).max(20),
  /** The Body discipline (the Body area) it was defined under (ruling 259); older events have none. */
  discipline: z.string().min(1).max(200).optional(),
});

export const Evidence = z.object({
  kind: z.enum(["photo", "link"]),
  ref: z.string().min(1).max(2048),
});

export const SkillRankAchieved = z.object({
  ...base,
  type: z.literal("SkillRankAchieved"),
  skillId: id,
  rankIndex: z.number().int().nonnegative(),
  evidence: Evidence.optional(),
});

// ---- Soul: heart demons -------------------------------------------------------

/** A soul task. Its id links it to exactly one demon (ids are unique across demons). */
export const SoulTask = z.object({
  taskId: id,
  name: z.string().min(1).max(80),
});

const demonDefinition = {
  demonId: id,
  /** The thought, feeling, mood or behavior to change. */
  name: z.string().min(1).max(120),
  /** Tasks that counter the demon (damage it). At least one is required. */
  positiveTasks: z.array(SoulTask).min(1).max(20),
  /** Habits that feed the demon (heal it). Optional: not every demon has one. */
  negativeTasks: z.array(SoulTask).max(20).default([]),
};

export const HeartDemonCreated = z.object({
  ...base,
  type: z.literal("HeartDemonCreated"),
  ...demonDefinition,
});

/** Rename an undefeated demon and redefine its tasks (to fight a different demon first). */
export const HeartDemonRenamed = z.object({
  ...base,
  type: z.literal("HeartDemonRenamed"),
  ...demonDefinition,
});

export const HeartDemonDeleted = z.object({
  ...base,
  type: z.literal("HeartDemonDeleted"),
  demonId: id,
});

/**
 * Outcome of a soul drop roll, rolled on the server with
 * `soulDropOutcome(color, polarity, u)`. Positive tasks roll for gains at
 * growth colors; negative tasks roll for losses at weakening colors. Until
 * A common item is a potion of either kind (ruling 58); "legendary" is a
 * legendary armor or weapon (Rainbow only, at most one per 365 days; ruling
 * 176); "lose_item" follows the repent order (ruling 146).
 */
export const SoulDrop = z.enum(["none", "gold", "qi", "gain_potion", "legendary_potion", "legendary", "lose_gold", "lose_qi", "lose_item"]);

/**
 * A soul activity the cultivator practices (ruling 249): meditation, journaling, therapy.
 * Its name and description are Soul content for the privacy filter (opt-in only).
 */
export const SoulActivityDefined = z.object({
  ...base,
  type: z.literal("SoulActivityDefined"),
  activityId: id,
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(2000).optional(),
});

/** Archives a soul activity, or restores it (ruling 249); history keeps its name. */
export const SoulActivityArchived = z.object({
  ...base,
  type: z.literal("SoulActivityArchived"),
  activityId: id,
  archived: z.boolean(),
});

/** A completed positive task or a logged negative task; the polarity comes from the demon's definition. */
export const SoulTaskLogged = z.object({
  ...base,
  type: z.literal("SoulTaskLogged"),
  taskId: id,
  /**
   * The roll's outcome when the server rolled it at logging time. Omitted when
   * logged offline: the server appends a SoulDropRolled on sync instead.
   */
  drop: SoulDrop.optional(),
  /** The slot the server rolled for a "legendary" drop (ruling 176). */
  legendarySlot: GearSlot.optional(),
  /** The soul activity of this session (ruling 249); no effect on damage, rewards or rolls. */
  activityId: id.optional(),
});

/** A soul quest attacks several demons at once (one meditation session against several demons). */
export const SoulQuestDefined = z.object({
  ...base,
  type: z.literal("SoulQuestDefined"),
  questId: id,
  name: z.string().min(1).max(80),
  demonIds: z.array(id).min(2).max(20),
});

/**
 * Completing a quest damages every linked demon once and rolls once per demon
 * hit, under the daily roll cap. A quest completes once.
 */
export const SoulQuestCompleted = z.object({
  ...base,
  type: z.literal("SoulQuestCompleted"),
  questId: id,
  /** Outcomes when rolled at logging time; omitted when logged offline (see SoulDropRolled). */
  drops: z.array(SoulDrop).max(20).optional(),
  /** The slots rolled for its "legendary" drops, in order (ruling 176). */
  legendarySlots: z.array(GearSlot).max(20).optional(),
  /** The soul activity of this session (ruling 249); no effect on damage, rewards or rolls. */
  activityId: id.optional(),
});

/**
 * Appended by the server on sync for a task or quest event whose earned rolls
 * have no recorded outcome, so logging offline can't skip a roll.
 */
export const SoulDropRolled = z.object({
  ...base,
  type: z.literal("SoulDropRolled"),
  /** The SoulTaskLogged or SoulQuestCompleted event the rolls belong to. */
  eventId: id,
  drops: z.array(SoulDrop).min(1).max(20),
  /** The slots rolled for its "legendary" drops, in order (ruling 176). */
  legendarySlots: z.array(GearSlot).max(20).optional(),
});

// ---- Main: interview, tasks and quests --------------------------------------

/**
 * The Qi Condensation interview, answered at the early level. It starts the
 * procrastination-tax clocks of all three paths at once (ruling 44). An
 * interest may be empty while the cultivator is still undecided.
 */
export const InterviewAnswered = z.object({
  ...base,
  type: z.literal("InterviewAnswered"),
  interests: z.object({
    main: z.string().max(500),
    body: z.string().max(500),
    soul: z.string().max(500),
  }),
});

/** Self-rated relative to the cultivator's current abilities. */
export const Difficulty = z.enum(["trivial", "easy", "mid", "hard", "deadly"]);
/** Self-rated and locked at creation: quick (<30 min), session (~1-2 h), day, project (several days). */
export const Effort = z.enum(["quick", "session", "day", "project"]);
/** Local day, ISO week (from Monday), calendar month or calendar year. */
export const Period = z.enum(["day", "week", "month", "year"]);

/** Most completions a recurring task can ask for in a period (at most 2 a day). */
export const MAX_PER_PERIOD = { day: 2, week: 14, month: 62, year: 732 } as const;

/** 1 = Monday to 7 = Sunday. */
const isoWeekday = z.number().int().min(1).max(7);

const OnceSchedule = z.object({
  kind: z.literal("once"),
  deadline: epochMs,
});

const RecurringSchedule = z
  .object({
    kind: z.literal("recurring"),
    /** Completions per period; also the payout cap. */
    count: z.number().int().min(1),
    per: Period,
    /** Optional end date; after it the task counts as archived. */
    endsAt: epochMs.optional(),
    /** A weekly task's day (ISO, 1 = Monday), Monday when left out (ruling 291): scheduling only, changed by MainTaskWeekdaySet. */
    weekday: isoWeekday.optional(),
  })
  .superRefine((s, ctx) => {
    if (s.weekday !== undefined && s.per !== "week") ctx.addIssue({ code: z.ZodIssueCode.custom, message: "only a weekly task has a weekday" });
    if (s.count > MAX_PER_PERIOD[s.per]) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `at most ${MAX_PER_PERIOD[s.per]} per ${s.per}` });
    }
  });

/** One-time (deadline, expires, one paid extension) or recurring (frequency, never expires). */
export const TaskSchedule = z.union([OnceSchedule, RecurringSchedule]);

/** Minutes after local midnight, 0-1439. */
const localMinutes = z.number().int().min(0).max(1439);

/**
 * A task's notification time (ruling 225): only a notification, never a
 * deadline. A one-time task is notified on its deadline's date; a daily task
 * every day; a weekly one on its day (ruling 291) and a monthly one on
 * `monthDay` (the month's last day when shorter), none without it. `weekday`
 * is how events before ruling 291 set the weekly task's day; it still does.
 * `ignoreQuiet` (ruling 243): notify at the exact time even inside quiet
 * hours, an exception for this task only.
 */
export const TaskTime = z.object({
  minutes: localMinutes,
  weekday: isoWeekday.optional(),
  monthDay: z.number().int().min(1).max(31).optional(),
  ignoreQuiet: z.boolean().optional(),
});

/** An optional description (ruling 224); on a Soul-tagged task it is Soul content for the privacy filter. */
const description = z.string().min(1).max(2000);

const mainTaskFields = {
  taskId: id,
  /** Repetition is tracked by name: "Math exercise II" starts fresh. */
  name: z.string().min(1).max(120),
  difficulty: Difficulty,
  effort: Effort,
  description: description.optional(),
  /** "This task is stressful" (ruling 226): no reward change, a System message on completion. Changed later by MainStressfulSet (ruling 247). */
  stressful: z.boolean().optional(),
  time: TaskTime.optional(),
  /** Cross-path tags (rulings 116-117): a paying completion also counts as a Body routine, as the class group allows. */
  alsoBody: z.boolean().optional(),
  /** Cross-path tags: a paying completion also damages this heart demon, as the class group allows. */
  alsoSoulDemonId: id.optional(),
};

export const MainTaskDefined = z.object({
  ...base,
  type: z.literal("MainTaskDefined"),
  ...mainTaskFields,
  schedule: TaskSchedule,
  /**
   * A new version of this recurring task (e.g. "Math exercise II" replacing
   * "Math exercise"). The old task is archived if still open, and the new one
   * takes over its count for the current period (ruling 55).
   */
  replaces: id.optional(),
});

/** A quest member: a one-time task, with its own deadline on or before the quest's (a milestone; ruling 50). */
const QuestMember = z.object({ ...mainTaskFields, deadline: epochMs.optional() });

/**
 * A quest bundles 2-52 new one-time tasks (52: weekly milestones for a year;
 * ruling 54). A member without a deadline shares the quest's; one with its
 * own deadline (on or before the quest's) is a milestone (ruling 50).
 */
export const MainQuestDefined = z.object({
  ...base,
  type: z.literal("MainQuestDefined"),
  questId: id,
  name: z.string().min(1).max(120),
  description: description.optional(),
  deadline: epochMs,
  tasks: z.array(QuestMember).min(2).max(52),
  /** The tribulation this quest prepares for: display only, no reward effect (ruling 132). */
  tribulationId: id.optional(),
});

/** Outcome of a completed quest's item roll, rolled on the server with `questDropOutcome(chance, u)`. An item is a potion until Roadmap part 4 adds legendary items. */
export const MainQuestDrop = z.enum(["none", "gain_potion", "legendary_potion"]);

export const MainTaskCompleted = z.object({
  ...base,
  type: z.literal("MainTaskCompleted"),
  taskId: id,
  /**
   * When this completion completes a quest: the item roll's outcome, if the
   * server rolled it at logging time. Omitted when logged offline: the server
   * appends a MainQuestDropRolled on sync instead.
   */
  questDrop: MainQuestDrop.optional(),
});

/** Appended by the server on sync for a quest-completing event whose earned roll has no recorded outcome. */
export const MainQuestDropRolled = z.object({
  ...base,
  type: z.literal("MainQuestDropRolled"),
  /** The MainTaskCompleted event that completed the quest. */
  eventId: id,
  drop: MainQuestDrop,
});

/**
 * "Work on this task today" (ruling 49): for one-time tasks of day or project
 * effort and recurring tasks per week or longer. Counts as Main activity for
 * the idle tax and pays nothing.
 */
export const MainTaskWorkedOn = z.object({
  ...base,
  type: z.literal("MainTaskWorkedOn"),
  taskId: id,
});

/** Deleting a one-time task cancels it: it pays nothing, and its name keeps its history. */
export const MainTaskCancelled = z.object({
  ...base,
  type: z.literal("MainTaskCancelled"),
  taskId: id,
});

/** Deleting a recurring task archives it; its decay age pauses until it is restored. */
export const MainTaskArchived = z.object({
  ...base,
  type: z.literal("MainTaskArchived"),
  taskId: id,
});

/** Restores an archived (or ended) task with its history, under a new schedule. */
export const MainTaskRestored = z.object({
  ...base,
  type: z.literal("MainTaskRestored"),
  taskId: id,
  schedule: TaskSchedule,
});

/** The one paid extension of an expired one-time task or quest. */
export const MainItemExtended = z.object({
  ...base,
  type: z.literal("MainItemExtended"),
  item: z.enum(["task", "quest"]),
  itemId: id,
  /** The new deadline. */
  until: epochMs,
});

/**
 * Moves a date (ruling 221): a one-time task's deadline, a quest's deadline,
 * or a quest member's own date (added when it had none). Free within the
 * first hour after creation; otherwise a small gold fee. Never past a year
 * out; a member stays within its quest's deadline.
 */
export const MainDateMoved = z.object({
  ...base,
  type: z.literal("MainDateMoved"),
  item: z.enum(["task", "quest"]),
  itemId: id,
  deadline: epochMs,
});

/** Sets, changes or clears a task's notification time (ruling 225): free, any number of times. */
export const MainTaskTimeSet = z.object({
  ...base,
  type: z.literal("MainTaskTimeSet"),
  taskId: id,
  time: TaskTime.nullable(),
});

/** Changes a weekly task's day (ruling 291): free, any number of times; scheduling only. */
export const MainTaskWeekdaySet = z.object({
  ...base,
  type: z.literal("MainTaskWeekdaySet"),
  taskId: id,
  weekday: isoWeekday,
});

/**
 * Corrects a task's difficulty after a completion (ruling 222): the payout
 * made stays; the rating applies from the next completion, decay continuing.
 */
export const MainDifficultyCalibrated = z.object({
  ...base,
  type: z.literal("MainDifficultyCalibrated"),
  taskId: id,
  difficulty: Difficulty,
});

/** Cancels a whole quest (ruling 223): no bonus or item roll; stages already paid are kept; postponed tax is charged. */
export const MainQuestCancelled = z.object({
  ...base,
  type: z.literal("MainQuestCancelled"),
  questId: id,
});

/** Adds the description a task or quest was created without, once (ruling 224). */
export const MainDescriptionAdded = z.object({
  ...base,
  type: z.literal("MainDescriptionAdded"),
  item: z.enum(["task", "quest"]),
  itemId: id,
  description,
});

/**
 * Edits or clears a description added later (ruling 246, amends 224): free within the
 * edit window after MainDescriptionAdded, then it locks. A cleared description can be
 * added again later, as if it had been left empty.
 */
export const MainDescriptionEdited = z.object({
  ...base,
  type: z.literal("MainDescriptionEdited"),
  item: z.enum(["task", "quest"]),
  itemId: id,
  description: description.nullable(),
});

/**
 * Replaces a locked description, once per journey (ruling 246: the designer's one-time
 * fix for a member's description put on its quest). The old text stays in the log; the
 * integrity log records the correction.
 */
export const MainDescriptionCorrected = z.object({
  ...base,
  type: z.literal("MainDescriptionCorrected"),
  item: z.enum(["task", "quest"]),
  itemId: id,
  description,
});

/**
 * Turns "This task is stressful" on or off on an open task (ruling 247, amends 220 and 226):
 * free, from the next completion on; past completions keep the flag they had.
 */
export const MainStressfulSet = z.object({
  ...base,
  type: z.literal("MainStressfulSet"),
  taskId: id,
  stressful: z.boolean(),
});

/** Adds a member to an open quest (ruling 227). */
export const MainQuestMemberAdded = z.object({
  ...base,
  type: z.literal("MainQuestMemberAdded"),
  questId: id,
  task: QuestMember,
});

// ---- Tribulations -----------------------------------------------------------

/** The claim oath (ruling 69). */
export const TRIBULATION_OATH = "I solemnly swear I have passed this tribulation.";

const tribulationText = {
  title: z.string().min(1).max(120),
  /** The specific, checkable result, written before starting. */
  criteria: z.string().min(1).max(2000),
};

/** Declares a tribulation: criteria plus a deadline at least 24 hours and at most 365 days out (ruling 66). */
export const TribulationDeclared = z.object({
  ...base,
  type: z.literal("TribulationDeclared"),
  tribulationId: id,
  ...tribulationText,
  deadline: epochMs,
});

/** Edits the title or criteria (at least one); the deadline is never edited. Priced by ruling 67. */
export const TribulationEdited = z.object({
  ...base,
  type: z.literal("TribulationEdited"),
  tribulationId: id,
  title: tribulationText.title.optional(),
  criteria: tribulationText.criteria.optional(),
});

/** Deletes an open or failed tribulation; priced by ruling 67. */
export const TribulationDeleted = z.object({
  ...base,
  type: z.literal("TribulationDeleted"),
  tribulationId: id,
});

/** Sets a new deadline for a failed tribulation (free; ruling 66). */
export const TribulationRescheduled = z.object({
  ...base,
  type: z.literal("TribulationRescheduled"),
  tribulationId: id,
  deadline: epochMs,
});

/** A reference to claim evidence; the rules engine never reads its content. */
export const ClaimEvidence = z.object({
  kind: z.enum(["file", "link", "photo"]),
  ref: z.string().min(1).max(2048),
});

/**
 * Claims a tribulation as passed, up to its deadline (ruling 69). `drop` is
 * the item roll's outcome when the server rolled it at claim time; offline,
 * the server appends a TribulationDropRolled on sync instead.
 */
export const TribulationClaimed = z.object({
  ...base,
  type: z.literal("TribulationClaimed"),
  tribulationId: id,
  oath: z.literal(TRIBULATION_OATH),
  evidence: z.array(ClaimEvidence).max(10).optional(),
  /** No LLM yet: always "skipped" for now. */
  llmReview: z.enum(["skipped", "done"]),
  drop: MainQuestDrop.optional(),
  /** The class drop's outcome (rulings 119-120), if the server rolled it at logging time. */
  classDrop: z.lazy(() => ClassDrop).optional(),
  /** A wearable class drop that is legendary (ruling 177), rolled with it. */
  classDropLegendary: z.boolean().optional(),
  /** The slot rolled for a Unique class's legendary item (ruling 176). */
  classDropSlot: GearSlot.optional(),
});

/**
 * Adds evidence to a passed tribulation later, for the hall of fame (ruling
 * 237): photos stay on the phone as local references, links are kept for a
 * future social check. A record only: it never pays, never completes a claim
 * (no Foundation fast track) and changes no reward.
 */
export const TribulationEvidenceAdded = z.object({
  ...base,
  type: z.literal("TribulationEvidenceAdded"),
  tribulationId: id,
  evidence: z.array(ClaimEvidence).min(1).max(10),
});

/** Appended by the server on sync for a claim whose earned item roll has no recorded outcome. */
export const TribulationDropRolled = z.object({
  ...base,
  type: z.literal("TribulationDropRolled"),
  /** The TribulationClaimed event the roll belongs to. */
  eventId: id,
  drop: MainQuestDrop,
});

// ---- Realms and levels ------------------------------------------------------

/**
 * Decides (or changes) the Main, Body or Soul area (ruling 75). Each area's
 * first decision raises Qi Condensation one level. Changes are free until
 * Qi Condensation's breakthrough, then cost Qi (rulings 88, 90, 91).
 */
export const AreaDecided = z.object({
  ...base,
  type: z.literal("AreaDecided"),
  path: z.enum(["main", "body", "soul"]),
  choice: z.string().min(1).max(200),
});

// ---- Classes ----------------------------------------------------------------

export const ClassId = z.enum(["bard", "erudite", "warrior", "knight", "dancer", "acrobat", "monk", "sorcerer"]);

/**
 * A passed tribulation's class drop (rulings 119-120): a soul wearable, a pet
 * wearable of either kind, or for Unique classes a legendary item. A
 * wearable may be legendary (ruling 177), stored with it.
 */
export const ClassDrop = z.enum(["none", "soul_wearable", "pet_keep", "pet_halo", "legendary"]);

/** At the end of Foundation, forms a core in the chosen discipline and picks the class, both for free (rulings 74, 90, 113). */
export const CoreFormed = z.object({
  ...base,
  type: z.literal("CoreFormed"),
  choice: z.string().min(1).max(200),
  class: ClassId,
});

/** Picks the class when none was chosen (free), or changes it for gold (rulings 113-114, 123). */
export const ClassChosen = z.object({
  ...base,
  type: z.literal("ClassChosen"),
  class: ClassId,
});

/** Appended by the server on sync for a claim whose earned class drop has no recorded outcome. */
export const ClassDropRolled = z.object({
  ...base,
  type: z.literal("ClassDropRolled"),
  /** The TribulationClaimed event the roll belongs to. */
  eventId: id,
  drop: ClassDrop,
  /** A wearable drop that is legendary (ruling 177); absent means ordinary. */
  legendary: z.boolean().optional(),
  /** The slot rolled for a Unique class's legendary item (ruling 176). */
  slot: GearSlot.optional(),
});

/** Wears a class wearable (ruling 118): a soul wearable on a demon, or a pet wearable. */
export const WearableUsed = z.object({
  ...base,
  type: z.literal("WearableUsed"),
  wearable: z.enum(["soul", "pet_keep", "pet_halo"]),
  /** The demon a soul wearable freezes. */
  demonId: id.optional(),
  /** Wear a legendary one of that kind (ruling 177). */
  legendary: z.boolean().optional(),
});

/** Locks Nascent Soul's tribulation set, within 90 days of entering (ruling 79). Logs from rules 1.30.0 on use TribulationSetLocked. */
export const NascentSoulLocked = z.object({
  ...base,
  type: z.literal("NascentSoulLocked"),
});

/** Locks the current realm's tribulation set, within 90 days of entering: Nascent Soul through Sovereign (rulings 79, 199). */
export const TribulationSetLocked = z.object({
  ...base,
  type: z.literal("TribulationSetLocked"),
});

const disciplineName = z.string().min(1).max(200);
/** What the own discipline is and its scope (ruling 241). */
const disciplineDescription = z.string().min(1).max(2000);

/**
 * From Nascent Soul on, names new disciplines studied beside the core
 * (rulings 201, 241): at least one before Spirit Realm's tribulations; more
 * can be added later.
 */
export const DisciplinesStudied = z.object({
  ...base,
  type: z.literal("DisciplinesStudied"),
  disciplines: z.array(disciplineName).min(1).max(20),
});

/**
 * From Spirit Realm on, names (or renames) the cultivator's own discipline
 * (rulings 201, 241): named and described before Spirit Realm's breakthrough,
 * so Void God starts with it decided. Older logs carry no description.
 */
export const OwnDisciplineNamed = z.object({
  ...base,
  type: z.literal("OwnDisciplineNamed"),
  name: disciplineName,
  description: disciplineDescription.optional(),
});

/** Defines, widens or narrows the own discipline's description (ruling 241); free, and a change is logged in the integrity log. */
export const OwnDisciplineDescribed = z.object({
  ...base,
  type: z.literal("OwnDisciplineDescribed"),
  description: disciplineDescription,
});

/**
 * Completes a claimed tribulation (ruling 169): the cultivator confirms
 * spending its realm's completion cost in Qi from the balance.
 */
export const TribulationCompleted = z.object({
  ...base,
  type: z.literal("TribulationCompleted"),
  tribulationId: id,
});

/** Entering closed-door rest carries this oath (ruling 173); the app requires a checkbox. */
export const CLOSED_DOOR_OATH = "I solemnly swear I am not faking illness or burnout.";

export const REPENT_OATH = "I acknowledge that at least one of my tribulations was faked and I solemnly swear I will not do it again.";

/**
 * From Nascent Soul upward, admits that tribulations of the previous realm
 * were faked and drops back to it (rulings 101-107). `faked` may be empty
 * only when the current realm was entered by an override.
 */
export const Repented = z.object({
  ...base,
  type: z.literal("Repented"),
  oath: z.literal(REPENT_OATH),
  faked: z.array(id).max(200),
});

/** Confirms "Lock these areas and break through?" once all three are decided (ruling 133). */
export const AreasLocked = z.object({
  ...base,
  type: z.literal("AreasLocked"),
});

/** Advances one level or realm, ignoring Qi and tribulations; logged (ruling 84). */
export const RealmOverride = z.object({
  /** Required on the override out of Foundation, which picks the class (ruling 113); ignored on the others. */
  class: ClassId.optional(),
  /** Required on an override into Spirit Realm or above when no studied discipline is named yet (ruling 242); ignored otherwise. */
  studied: z.array(disciplineName).min(1).max(20).optional(),
  /** Required on an override into Void God or above when the own discipline isn't named and described yet (ruling 242); ignored otherwise. */
  ownDiscipline: z.object({ name: disciplineName, description: disciplineDescription }).optional(),
  ...base,
  type: z.literal("RealmOverride"),
});

/**
 * Appended by the server for a level-up or breakthrough's legendary-item roll
 * (ruling 83). Level-ups are derived, so the roll names the progression step
 * it belongs to; the server rolls it with `breakthroughRollOutcome(chance, u)`.
 */
export const BreakthroughRolled = z.object({
  ...base,
  type: z.literal("BreakthroughRolled"),
  step: z.number().int().min(1),
  item: z.enum(["none", "legendary"]),
  /** The slot rolled for a legendary item (ruling 176). */
  slot: GearSlot.optional(),
});

// ---- Rest -------------------------------------------------------------------

/** The Nine Marvels of the Mortal Lands (the lore bible; ruling 270), in the bible's order. */
export const NineMarvel = z.enum([
  "stairway_above_the_clouds",
  "lake_of_ten_thousand_stars",
  "tree_of_a_thousand_autumns",
  "silent_city_of_white_jade",
  "pavilion_of_a_thousand_melodies",
  "sea_of_golden_sands",
  "forest_of_ten_thousand_spirits",
  "pavilion_of_unanswered_questions",
  "temple_of_the_silent_bell",
]);

export const RestStarted = z.object({
  ...base,
  type: z.literal("RestStarted"),
  kind: z.enum(["vacation", "closed_door"]),
  /** Planned end (epoch ms). Rest ends at the earlier of this and RestEnded. */
  until: epochMs,
  /** Closed-door rest only, required under the current rules (ruling 173). */
  oath: z.literal(CLOSED_DOOR_OATH).optional(),
  /** Vacations only (ruling 270); with none, the storyteller picks one. */
  destination: NineMarvel.optional(),
});

export const RestEnded = z.object({
  ...base,
  type: z.literal("RestEnded"),
});

// ---- Golden ticket roulette -------------------------------------------------

export const RoulettePrize = z.enum(["gold", "qi", "gain_potion", "legendary_potion", "legendary", "scale"]);

/** Pets the Lion once a local day for a little Qi (ruling 127). */
export const CompanionPetted = z.object({
  ...base,
  type: z.literal("CompanionPetted"),
});

/** The daily reminder's local time (ruling 128); 9:00 until set. */
export const DailyReminderSet = z.object({
  ...base,
  type: z.literal("DailyReminderSet"),
  minutes: localMinutes,
});

/**
 * Quiet hours (ruling 129), in local minutes; the window may wrap past
 * midnight (22:00-07:00). Null turns them off.
 */
export const QuietHoursSet = z.object({
  ...base,
  type: z.literal("QuietHoursSet"),
  quiet: z.object({ start: localMinutes, end: localMinutes }).refine((q) => q.start !== q.end, "an empty window").nullable(),
});

/**
 * Drinks a stored potion. A gain potion: +10% gold and Qi for 24 hours, one
 * active at a time (ruling 58). A legendary potion: armed for the next realm
 * breakthrough's legendary roll (+5%), one armed at a time (ruling 151).
 */
/**
 * Buys a gain potion in the shop at the current realm's price (ruling 160),
 * Qi Condensation included. Legendary potions are never sold: gold doesn't
 * buy legendary chance.
 */
export const PotionBought = z.object({
  ...base,
  type: z.literal("PotionBought"),
  potion: z.literal("gain"),
});

export const PotionUsed = z.object({
  ...base,
  type: z.literal("PotionUsed"),
  potion: z.enum(["gain", "legendary"]),
});

/** Buys a Fragment of the Old World with gold (ruling 268): the story only, never an advantage. */
export const ScriptureBought = z.object({
  ...base,
  type: z.literal("ScriptureBought"),
  scriptureId: id,
});

/** The first reading of an unlocked scripture (ruling 278); rereading logs nothing. */
export const ScriptureRead = z.object({
  ...base,
  type: z.literal("ScriptureRead"),
  scriptureId: id,
});

// ---- The storyteller (rulings 261-266, 275) -----------------------------------

/** What the storyteller may read besides Main, which is always shared (ruling 265). Both start off. */
export const StorytellerSharingSet = z.object({
  ...base,
  type: z.literal("StorytellerSharingSet"),
  body: z.boolean(),
  soul: z.boolean(),
});

/** The name the novel uses (ruling 266); null goes back to the name given at creation. */
export const DaoNameSet = z.object({
  ...base,
  type: z.literal("DaoNameSet"),
  name: z.string().trim().min(1).max(64).nullable(),
});

/** "Pick your desired avatar" (ruling 266): sets the narration's pronouns; "none" is told without any. */
export const AvatarChoice = z.enum(["male", "female", "none"]);
export const AvatarPicked = z.object({
  ...base,
  type: z.literal("AvatarPicked"),
  avatar: AvatarChoice,
});

export const ChapterTone = z.enum(["pep_talk", "heroic", "mocking"]);

/**
 * A weekly chapter was generated and saved on the phone (rulings 261, 262,
 * 275): metadata only, never its text or its continuity record.
 */
export const ChapterWritten = z.object({
  ...base,
  type: z.literal("ChapterWritten"),
  /** The Monday of the local week it tells, YYYY-MM-DD. */
  week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tone: ChapterTone,
  /** The cultivator's pick, or the stored roll when none was picked. */
  toneFrom: z.enum(["picked", "rolled"]),
  /** The events and tribulations the chapter tells. */
  eventIds: z.array(id).max(2000),
  tribulationIds: z.array(id).max(200),
  /** The lore bible's content hash (SHA-256, hex). */
  bibleHash: z.string().regex(/^[0-9a-f]{64}$/),
  provider: z.string().min(1).max(40),
  model: z.string().min(1).max(80),
});

/** Rolled on the server with `rouletteOutcome(u)` and stored here. */
export const RouletteSpun = z.object({
  ...base,
  type: z.literal("RouletteSpun"),
  prize: RoulettePrize,
  /** The slot rolled for a legendary prize (ruling 176). */
  slot: GearSlot.optional(),
});

// ---- Gear (rulings 137-145) -------------------------------------------------

/**
 * Buys the current realm's gear for a slot (ruling 140): its shop gear, or
 * (`kind: "robe"`, armor only) its robe at the robe's value, the cheap way
 * back into armor (ruling 157). The new item's id is this event's id; it is
 * worn if the slot is empty, else it goes to the stash. Provisional prices
 * until the shop (Roadmap part 3).
 */
export const GearBought = z.object({
  ...base,
  type: z.literal("GearBought"),
  slot: GearSlot,
  kind: z.enum(["shop", "robe"]).optional(),
  /**
   * The realm whose gear it is (ruling 165): any realm's, bought in any realm,
   * Qi Condensation included, and kept in the stash until it can be worn.
   * Defaults to the current realm (required in Qi Condensation).
   */
  realm: z.enum(["foundation_establishment", "core_formation", "nascent_soul", "spirit_realm", "void_god", "golden_god", "true_god", "sovereign", "immortal"]).optional(),
});

/** Wears an item from the stash; the item worn in its slot goes to the stash. */
export const GearEquipped = z.object({
  ...base,
  type: z.literal("GearEquipped"),
  itemId: id,
});

/** Takes off the item worn in a slot, into the stash. */
export const GearUnequipped = z.object({
  ...base,
  type: z.literal("GearUnequipped"),
  slot: GearSlot,
});

/** Sells an item from the stash for gold (provisional price; trading comes with social). */
export const GearSold = z.object({
  ...base,
  type: z.literal("GearSold"),
  itemId: id,
});

/** Repairs an item, worn or in the stash, fully, for gold scaled by its damage. */
export const GearRepaired = z.object({
  ...base,
  type: z.literal("GearRepaired"),
  itemId: id,
});

// ---- Union --------------------------------------------------------------------

export const GameEvent = z.discriminatedUnion("type", [
  CultivatorCreated,
  BodyActivityDefined,
  BodyActivityLogged,
  SkillDefined,
  SkillRankAchieved,
  HeartDemonCreated,
  HeartDemonRenamed,
  HeartDemonDeleted,
  SoulActivityDefined,
  SoulActivityArchived,
  SoulTaskLogged,
  SoulQuestDefined,
  SoulQuestCompleted,
  SoulDropRolled,
  RestStarted,
  RestEnded,
  RouletteSpun,
  PotionBought,
  PotionUsed,
  ScriptureBought,
  ScriptureRead,
  StorytellerSharingSet,
  DaoNameSet,
  AvatarPicked,
  ChapterWritten,
  CompanionPetted,
  DailyReminderSet,
  QuietHoursSet,
  InterviewAnswered,
  MainTaskDefined,
  MainQuestDefined,
  MainTaskCompleted,
  MainTaskCancelled,
  MainTaskArchived,
  MainTaskRestored,
  MainItemExtended,
  MainTaskWorkedOn,
  MainQuestDropRolled,
  MainDateMoved,
  MainTaskTimeSet,
  MainTaskWeekdaySet,
  MainDifficultyCalibrated,
  MainQuestCancelled,
  MainDescriptionAdded,
  MainDescriptionEdited,
  MainDescriptionCorrected,
  MainStressfulSet,
  MainQuestMemberAdded,
  TribulationDeclared,
  TribulationEdited,
  TribulationDeleted,
  TribulationRescheduled,
  TribulationClaimed,
  TribulationCompleted,
  TribulationEvidenceAdded,
  TribulationDropRolled,
  AreaDecided,
  CoreFormed,
  AreasLocked,
  ClassChosen,
  ClassDropRolled,
  WearableUsed,
  NascentSoulLocked,
  TribulationSetLocked,
  DisciplinesStudied,
  OwnDisciplineNamed,
  OwnDisciplineDescribed,
  Repented,
  RealmOverride,
  BreakthroughRolled,
  GearBought,
  GearEquipped,
  GearUnequipped,
  GearSold,
  GearRepaired,
]);

export type GameEvent = z.infer<typeof GameEvent>;
export type GameEventType = GameEvent["type"];
export type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;
export type BodyActivityKind = z.infer<typeof BodyActivityKind>;
export type RoulettePrize = z.infer<typeof RoulettePrize>;
export type Evidence = z.infer<typeof Evidence>;
export type SoulTask = z.infer<typeof SoulTask>;
export type SoulDrop = z.infer<typeof SoulDrop>;
export type Difficulty = z.infer<typeof Difficulty>;
export type Effort = z.infer<typeof Effort>;
export type Period = z.infer<typeof Period>;
export type TaskSchedule = z.infer<typeof TaskSchedule>;
export type TaskTime = z.infer<typeof TaskTime>;
export type MainQuestDrop = z.infer<typeof MainQuestDrop>;
export type ClaimEvidence = z.infer<typeof ClaimEvidence>;
export type ClassId = z.infer<typeof ClassId>;
export type ClassDrop = z.infer<typeof ClassDrop>;
export type GearSlot = z.infer<typeof GearSlot>;
export type NineMarvel = z.infer<typeof NineMarvel>;
export type AvatarChoice = z.infer<typeof AvatarChoice>;
export type ChapterTone = z.infer<typeof ChapterTone>;

/** Validate untrusted input (sync payloads, local DB rows) into a typed event. */
export function parseEvent(input: unknown): GameEvent {
  return GameEvent.parse(input);
}
