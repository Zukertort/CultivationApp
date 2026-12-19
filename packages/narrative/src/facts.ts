/**
 * The week's plain facts: the only thing the storyteller learns about a week
 * (rulings 262, 265). The log is replayed through the rules and each event is
 * told as a sentence tagged with the path it belongs to; a fact whose path
 * isn't shared is dropped before anything leaves the phone.
 *
 * `TELL` names every event type, so a new one fails the typecheck until
 * someone decides what the storyteller may know of it. What an event only
 * touches on another path (a task's cross-credit, a class drop) is a fact of
 * its own, on that path.
 *
 * No Qi or gold amounts are told: a total would give away a hidden path's
 * share. Ids become short references (f1, f2...) numbered after filtering;
 * what they stand for stays on the phone. Evidence is only ever counted.
 */
import type { ClaimEvidence, ClassDrop, EventOf, GameEvent, GameEventType, MainQuestDrop, SoulDrop, TaskSchedule } from "@cultivation/schema";
import { RULES_V1, RuleViolation, SCRIPTURES, advanceTo, applyEvent, initialState, nextRealm, replay, weekBounds, type CultivatorState, type RulesConfig } from "@cultivation/rules";
import { isShared, localDate, readable, realmName, type Path, type Sharing } from "./paths.js";

export interface Fact {
  ref: string;
  /** The local day, YYYY-MM-DD. */
  day: string;
  path: Path;
  text: string;
}

/** What a reference stands for; never leaves the phone. */
export interface FactSource {
  eventId: string | null;
  tribulationId: string | null;
}

export interface WeekFacts {
  facts: Fact[];
  sources: Record<string, FactSource>;
  /** The state as the week ended, unfiltered: never leaves the phone. */
  state: CultivatorState;
}

interface Told {
  path: Path;
  text: string;
  at?: number;
  tribulationId?: string;
}

interface Ctx<T extends GameEventType> {
  e: EventOf<T>;
  before: CultivatorState;
  after: CultivatorState;
  tz: number;
}

type Teller<T extends GameEventType> = (c: Ctx<T>) => Told[];

/** Not told: settings, bookkeeping, or told where its effect shows. */
const NOT_TOLD = (): Told[] => [];
const main = (text: string): Told[] => [{ path: "main", text }];
const body = (text: string): Told[] => [{ path: "body", text }];
const soul = (text: string): Told[] => [{ path: "soul", text }];
/** The cultivator's own words, always marked as theirs. */
const q = (text: string) => `"${text.replace(/\s+/g, " ").trim()}"`;

function schedule(s: TaskSchedule, tz: number): string {
  return s.kind === "once" ? `due ${localDate(s.deadline, tz)}` : `to repeat ${s.count} time${s.count === 1 ? "" : "s"} a ${s.per}`;
}

function evidence(list: readonly ClaimEvidence[] | undefined): string {
  if (!list?.length) return "without evidence";
  const kinds = new Map<string, number>();
  for (const x of list) kinds.set(x.kind, (kinds.get(x.kind) ?? 0) + 1);
  return `with evidence (${[...kinds].map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`).join(", ")})`;
}

const taskName = (s: CultivatorState, id: string) => q(s.main.tasks[id]?.name ?? "a task");
const questName = (s: CultivatorState, id: string) => q(s.main.quests[id]?.name ?? "a quest");
const itemName = (s: CultivatorState, item: "task" | "quest", id: string) => `the ${item} ${item === "task" ? taskName(s, id) : questName(s, id)}`;
const demonName = (s: CultivatorState, id: string) => q(s.soul.demons[id]?.name ?? "a heart demon");
const tribulation = (s: CultivatorState, id: string) => q(s.tribulations.items[id]?.title ?? "a tribulation");
const gear = (i: { kind: string; slot: string; realm: string; name?: string | undefined }) =>
  i.kind === "legendary" ? `the legendary ${i.slot} ${i.name ?? ""}`.trim() : i.kind === "robe" ? `the ${realmName(i.realm)} robe` : `the ${realmName(i.realm)} ${i.slot}`;
const gearById = (s: CultivatorState, id: string) => (s.gear.items[id] ? gear(s.gear.items[id]) : "a piece of gear");

/** A task's or quest's description is Soul content when it, or any of the quest's members, is tagged to strike a demon. */
export function describesSoul(s: CultivatorState, item: "task" | "quest", id: string): boolean {
  if (item === "task") {
    const t = s.main.tasks[id];
    return t?.crossSoulDemonId != null;
  }
  return (s.main.quests[id]?.taskIds ?? []).some((t) => s.main.tasks[t]?.crossSoulDemonId != null);
}

interface TaskInput {
  name: string;
  description?: string | undefined;
  stressful?: boolean | undefined;
  alsoBody?: boolean | undefined;
  alsoSoulDemonId?: string | undefined;
}

/** What a new task says beyond its first sentence: its description on its own path, its cross-path tags on theirs. */
function taskExtras(s: CultivatorState, t: TaskInput): Told[] {
  const out: Told[] = [];
  if (t.description) out.push({ path: t.alsoSoulDemonId ? "soul" : "main", text: `The task ${q(t.name)} is described as: ${q(t.description)}` });
  if (t.alsoBody) out.push({ path: "body", text: `The task ${q(t.name)} also trains the body: done, it counts as a routine.` });
  if (t.alsoSoulDemonId) out.push({ path: "soul", text: `The task ${q(t.name)} also fights the heart demon ${demonName(s, t.alsoSoulDemonId)}.` });
  return out;
}

const potion = (d: MainQuestDrop | undefined): Told[] => (d === undefined || d === "none" ? [] : main(`Fortune gave a ${readable(d)} for it.`));

function classDrop(s: CultivatorState, d: ClassDrop | undefined, legendary: boolean | undefined): Told[] {
  const rare = legendary ? "legendary " : "";
  if (d === "soul_wearable") return soul(`Class fortune gave a ${rare}soul wearable, which can freeze a heart demon's growth.`);
  if (d === "pet_keep") return body(`Class fortune gave a ${rare}companion wearable that keeps the companion's tier for a time.`);
  if (d === "pet_halo") return body(`Class fortune gave a ${rare}companion wearable that grants a halo ticket.`);
  if (d === "legendary") return main(`Class fortune gave ${newLegendary(s)}.`);
  return [];
}

function newLegendary(s: CultivatorState): string {
  const last = s.gear.legendary.at(-1);
  return last?.itemId ? gearById(s, last.itemId) : "a reward in place of a legendary item";
}

const SOUL_DROP: Record<Exclude<SoulDrop, "none">, string> = {
  gold: "gave gold",
  qi: "gave Qi",
  gain_potion: "gave a gain potion",
  legendary_potion: "gave a legendary potion",
  legendary: "gave a legendary item",
  lose_gold: "cost some gold",
  lose_qi: "cost some Qi",
  lose_item: "cost an item",
};
const soulDrops = (list: readonly SoulDrop[] | undefined): Told[] =>
  (list ?? []).flatMap((d) => (d === "none" ? [] : soul(`The state of the soul ${SOUL_DROP[d]}.`)));

/** Demons this event struck or fed, from their HP. */
function demonHits(before: CultivatorState, after: CultivatorState): Told[] {
  const out: Told[] = [];
  for (const [id, d] of Object.entries(after.soul.demons)) {
    const was = before.soul.demons[id];
    if (was && d.hp < was.hp && !d.defeated) out.push({ path: "soul", text: `The heart demon ${q(d.name)} was weakened.` });
  }
  return out;
}

const session = (s: CultivatorState, id: string | undefined) => (id && s.soul.activities[id] ? ` through the practice ${q(s.soul.activities[id].name)}` : "");

const TELL: { [T in GameEventType]: Teller<T> } = {
  CultivatorCreated: () => main("Swore the Oath of Truth and began the journey of cultivation."),
  InterviewAnswered: ({ e }) =>
    (["main", "body", "soul"] as const).flatMap((path) => (e.interests[path].trim() ? [{ path, text: `Asked what draws them on the ${path} path, answered: ${q(e.interests[path])}` }] : [])),

  // Body
  BodyActivityDefined: ({ e }) => body(`Took up the ${e.kind} ${q(e.name)}.`),
  BodyActivityLogged: ({ e, after }) => body(`Completed the ${after.activities[e.activityId]?.kind ?? "exercise"} ${q(after.activities[e.activityId]?.name ?? "training")}.`),
  SkillDefined: ({ e }) => body(`Set out to master the skill ${q(e.name)}, with the ranks ${e.ranks.map(q).join(", ")}.`),
  SkillRankAchieved: ({ e, after }) => {
    const k = after.skills[e.skillId];
    if (!k) return [];
    const mastered = e.rankIndex === k.ranks.length - 1;
    return body(`Reached the rank ${q(k.ranks[e.rankIndex] ?? "")} in the skill ${q(k.name)}${mastered ? ", its mastery" : ""}, ${evidence(e.evidence ? [e.evidence] : [])}.`);
  },
  CompanionPetted: () => body("Spent a moment petting the companion."),
  RouletteSpun: ({ e, after }) =>
    body(`Spent a golden ticket on the Wheel of Fortune, which revealed ${e.prize === "legendary" ? newLegendary(after) : e.prize === "scale" ? "a golden dragon scale" : e.prize === "gold" ? "gold" : e.prize === "qi" ? "Qi" : `a ${readable(e.prize)}`}.`),

  // Soul
  HeartDemonCreated: ({ e }) =>
    soul(`Named the heart demon ${q(e.name)}, countered by ${e.positiveTasks.map((t) => q(t.name)).join(", ")}${e.negativeTasks.length ? `, fed by ${e.negativeTasks.map((t) => q(t.name)).join(", ")}` : ""}.`),
  HeartDemonRenamed: ({ e, before }) => soul(`The heart demon ${demonName(before, e.demonId)} was redefined as ${q(e.name)}.`),
  HeartDemonDeleted: ({ e, before }) => soul(`Let go of the heart demon ${demonName(before, e.demonId)} without defeating it.`),
  SoulActivityDefined: ({ e }) => soul(`Took up the soul practice ${q(e.name)}${e.description ? `, described as: ${q(e.description)}` : ""}.`),
  SoulActivityArchived: ({ e, after }) => soul(`${e.archived ? "Set aside" : "Took up again"} the soul practice ${q(after.soul.activities[e.activityId]?.name ?? "")}.`),
  SoulTaskLogged: ({ e, after }) => {
    for (const d of Object.values(after.soul.demons)) {
      const good = d.positiveTasks.find((t) => t.taskId === e.taskId);
      if (good) return [...soul(`Countered the heart demon ${q(d.name)} with ${q(good.name)}${session(after, e.activityId)}.`), ...soulDrops(e.drop ? [e.drop] : [])];
      const bad = d.negativeTasks.find((t) => t.taskId === e.taskId);
      if (bad) return [...soul(`Fed the heart demon ${q(d.name)} with ${q(bad.name)}.`), ...soulDrops(e.drop ? [e.drop] : [])];
    }
    return [];
  },
  SoulQuestDefined: ({ e, after }) => soul(`Set the soul quest ${q(e.name)} against the heart demons ${e.demonIds.map((d) => demonName(after, d)).join(", ")}.`),
  SoulQuestCompleted: ({ e, after }) => {
    const quest = after.soul.quests[e.questId];
    return [...soul(`Completed the soul quest ${q(quest?.name ?? "")}${session(after, e.activityId)}, against ${(quest?.demonIds ?? []).map((d) => demonName(after, d)).join(", ")}.`), ...soulDrops(e.drops)];
  },
  SoulDropRolled: ({ e }) => soulDrops(e.drops),

  // Main
  MainTaskDefined: ({ e, after, tz }) => [
    ...main(`Set the ${e.difficulty} task ${q(e.name)} (effort: ${e.effort}), ${schedule(e.schedule, tz)}${e.replaces ? `, a harder version of ${taskName(after, e.replaces)}` : ""}${e.stressful ? "; it feels stressful" : ""}.`),
    ...taskExtras(after, e),
  ],
  MainQuestDefined: ({ e, after, tz }) => [
    ...main(
      `Set out on the quest ${q(e.name)}, due ${localDate(e.deadline, tz)}, made of ${e.tasks.map((t) => q(t.name)).join(", ")}${e.tribulationId ? `, in preparation for the tribulation ${tribulation(after, e.tribulationId)}` : ""}.`,
    ),
    ...(e.description ? [{ path: describesSoul(after, "quest", e.questId) ? ("soul" as const) : ("main" as const), text: `The quest ${q(e.name)} is described as: ${q(e.description)}` }] : []),
    ...e.tasks.flatMap((t) => taskExtras(after, t)),
  ],
  MainQuestMemberAdded: ({ e, after }) => [...main(`Added the task ${q(e.task.name)} to the quest ${questName(after, e.questId)}.`), ...taskExtras(after, e.task)],
  MainTaskCompleted: ({ e, before, after }) => {
    const t = after.main.tasks[e.taskId];
    const credited = after.companion.routinesToday > before.companion.routinesToday || after.companion.food > before.companion.food;
    return [
      ...main(`Completed the ${t?.difficulty ?? ""} task ${taskName(after, e.taskId)}${t?.stressful ? ", one that felt stressful" : ""}.`),
      ...(t?.crossBody && credited ? body(`Completing ${taskName(after, e.taskId)} also counted as a routine for the body.`) : []),
      ...(t?.crossSoulDemonId ? demonHits(before, after) : []),
      ...potion(e.questDrop),
    ];
  },
  MainQuestDropRolled: ({ e }) => (e.drop === "none" ? [] : main(`Fortune gave a ${readable(e.drop)} for a completed quest.`)),
  MainTaskWorkedOn: ({ e, after }) => main(`Worked on the task ${taskName(after, e.taskId)} without finishing it.`),
  MainTaskCancelled: ({ e, after }) => main(`Gave up the task ${taskName(after, e.taskId)}.`),
  MainQuestCancelled: ({ e, after }) => main(`Gave up the quest ${questName(after, e.questId)}.`),
  MainTaskArchived: ({ e, after }) => main(`Set aside the recurring task ${taskName(after, e.taskId)}.`),
  MainTaskRestored: ({ e, after, tz }) => main(`Took up the task ${taskName(after, e.taskId)} again, ${schedule(e.schedule, tz)}.`),
  MainItemExtended: ({ e, after, tz }) => main(`Extended ${itemName(after, e.item, e.itemId)} to ${localDate(e.until, tz)}.`),
  MainDateMoved: ({ e, after, tz }) => main(`Moved ${itemName(after, e.item, e.itemId)} to ${localDate(e.deadline, tz)}.`),
  MainTaskTimeSet: NOT_TOLD,
  MainTaskWeekdaySet: NOT_TOLD,
  MainDifficultyCalibrated: ({ e, after }) => main(`Judged the task ${taskName(after, e.taskId)} to be ${e.difficulty} in truth.`),
  MainDescriptionAdded: ({ e, after }) => [{ path: describesSoul(after, e.item, e.itemId) ? "soul" : "main", text: `Described ${itemName(after, e.item, e.itemId)}: ${q(e.description)}` }],
  MainDescriptionEdited: ({ e, after }) =>
    e.description === null ? [] : [{ path: describesSoul(after, e.item, e.itemId) ? "soul" : "main", text: `Rewrote the description of ${itemName(after, e.item, e.itemId)}: ${q(e.description)}` }],
  MainDescriptionCorrected: ({ e, after }) => [
    { path: describesSoul(after, e.item, e.itemId) ? "soul" : "main", text: `Corrected the description of ${itemName(after, e.item, e.itemId)}: ${q(e.description)}` },
  ],
  MainStressfulSet: ({ e, after }) => main(`The task ${taskName(after, e.taskId)} ${e.stressful ? "now feels" : "no longer feels"} stressful.`),

  // Tribulations
  TribulationDeclared: ({ e, tz }) => [{ path: "main", tribulationId: e.tribulationId, text: `Declared the tribulation ${q(e.title)}, due ${localDate(e.deadline, tz)}. To pass it: ${q(e.criteria)}` }],
  TribulationEdited: ({ e, after }) => [{ path: "main", tribulationId: e.tribulationId, text: `Revised the tribulation ${tribulation(after, e.tribulationId)}. To pass it: ${q(after.tribulations.items[e.tribulationId]?.criteria ?? "")}` }],
  TribulationDeleted: ({ e, before, after }) => {
    const faked = after.main.flags.slice(before.main.flags.length).some((f) => f.code === "tribulation_faked" && f.id === e.tribulationId);
    return [{ path: "main", tribulationId: e.tribulationId, text: `${faked ? "Admitted as faked, and struck out," : "Abandoned"} the tribulation ${tribulation(before, e.tribulationId)}.` }];
  },
  TribulationRescheduled: ({ e, after, tz }) => [{ path: "main", tribulationId: e.tribulationId, text: `Faced the failed tribulation ${tribulation(after, e.tribulationId)} again, now due ${localDate(e.deadline, tz)}.` }],
  TribulationClaimed: ({ e, after }) => [
    {
      path: "main",
      tribulationId: e.tribulationId,
      text: `Swore to have passed the tribulation ${tribulation(after, e.tribulationId)}, ${evidence(e.evidence)}${after.tribulations.items[e.tribulationId]?.completedAt == null ? "; it still awaits its completion in Qi" : "; it is completed"}.`,
    },
    ...potion(e.drop),
    ...classDrop(after, e.classDrop, e.classDropLegendary),
  ],
  TribulationEvidenceAdded: ({ e, after }) => [{ path: "main", tribulationId: e.tribulationId, text: `Added proof to the conquered tribulation ${tribulation(after, e.tribulationId)}, ${evidence(e.evidence)}.` }],
  TribulationDropRolled: ({ e }) => (e.drop === "none" ? [] : main(`Fortune gave a ${readable(e.drop)} for a passed tribulation.`)),
  TribulationCompleted: ({ e, after }) => [{ path: "main", tribulationId: e.tribulationId, text: `Completed the passed tribulation ${tribulation(after, e.tribulationId)} by paying its Qi.` }],
  NascentSoulLocked: ({ after }) => main(`Sealed the set of tribulations of the ${realmName(after.main.realm)} realm.`),
  TribulationSetLocked: ({ after }) => main(`Sealed the set of tribulations of the ${realmName(after.main.realm)} realm.`),

  // Realm, disciplines and class
  AreaDecided: ({ e }) => [{ path: e.path, text: `Chose the area of the ${e.path} path: ${q(e.choice)}.` }],
  AreasLocked: () => main("Sealed the chosen areas of cultivation."),
  CoreFormed: ({ e }) => main(`Chose ${q(e.choice)} as the discipline to refine into a core, and the class ${e.class}.`),
  ClassChosen: ({ e }) => main(`Took the class ${e.class}.`),
  ClassDropRolled: ({ e, after }) => classDrop(after, e.drop, e.legendary),
  WearableUsed: ({ e, after }) =>
    e.wearable === "soul"
      ? soul(`Wore a ${e.legendary ? "legendary " : ""}soul wearable, freezing the growth of the heart demon ${e.demonId ? demonName(after, e.demonId) : ""}.`)
      : body(`Put a ${e.legendary ? "legendary " : ""}wearable on the companion, ${e.wearable === "pet_keep" ? "keeping its tier for a time" : "which granted a halo ticket"}.`),
  DisciplinesStudied: ({ e }) => main(`Named the disciplines studied beside the core: ${e.disciplines.map(q).join(", ")}.`),
  OwnDisciplineNamed: ({ e }) => main(`Named a discipline of their own: ${q(e.name)}${e.description ? `, described as: ${q(e.description)}` : ""}.`),
  OwnDisciplineDescribed: ({ e }) => main(`Described their own discipline: ${q(e.description)}`),
  Repented: ({ e, before, after }) =>
    main(`Repented${e.faked.length ? `, admitting as faked ${e.faked.map((id) => tribulation(before, id)).join(", ")}` : ""}, and now stands in ${realmName(after.main.realm)}.`),
  RealmOverride: ({ after }) => main(`By an administrative override, not an achievement, now stands in ${realmName(after.main.realm)}${after.progress.level ? `, ${readable(after.progress.level)}` : ""}.`),
  BreakthroughRolled: ({ e, after }) => (e.item === "legendary" ? main(`The advance brought ${newLegendary(after)}.`) : []),

  // Rest
  RestStarted: ({ e, tz }) =>
    main(
      e.kind === "vacation"
        ? `Left on a vacation until ${localDate(e.until, tz)}, ${e.destination ? `to ${DESTINATIONS[e.destination]}` : "with no destination named"}.`
        : `Entered closed-door cultivation until ${localDate(e.until, tz)}, for real illness or exhaustion.`,
    ),
  RestEnded: () => main("Ended the rest early."),

  // The Store, gear and scriptures
  PotionBought: () => main("Bought a gain potion."),
  PotionUsed: ({ e }) => main(`Drank a ${e.potion} potion.`),
  GearBought: ({ e, after }) => main(`Bought ${gear({ kind: e.kind ?? "shop", slot: e.slot, realm: e.realm ?? after.main.realm })}.`),
  GearEquipped: ({ e, after }) => main(`Put on ${gearById(after, e.itemId)}.`),
  GearUnequipped: ({ e, before }) => {
    const id = before.gear.worn[e.slot];
    return id ? main(`Took off ${gearById(before, id)}.`) : [];
  },
  GearSold: ({ e, before }) => main(`Sold ${gearById(before, e.itemId)}.`),
  GearRepaired: ({ e, after }) => main(`Repaired ${gearById(after, e.itemId)}.`),
  ScriptureBought: ({ e }) => main(`Bought the Fragment of the Old World ${scriptureTitle(e.scriptureId)}.`),
  ScriptureRead: ({ e }) => main(`Read the scripture ${scriptureTitle(e.scriptureId)} for the first time.`),

  // Settings and bookkeeping: the request carries their effect where the storyteller needs it.
  DailyReminderSet: NOT_TOLD,
  QuietHoursSet: NOT_TOLD,
  StorytellerSharingSet: NOT_TOLD,
  DaoNameSet: NOT_TOLD,
  AvatarPicked: NOT_TOLD,
  ChapterWritten: NOT_TOLD,
};

export const DESTINATIONS = {
  stairway_above_the_clouds: "the Stairway Above the Clouds",
  lake_of_ten_thousand_stars: "the Lake of Ten Thousand Stars",
  tree_of_a_thousand_autumns: "the Tree of a Thousand Autumns",
  silent_city_of_white_jade: "the Silent City of White Jade",
  pavilion_of_a_thousand_melodies: "the Pavilion of a Thousand Melodies",
  sea_of_golden_sands: "the Sea of Golden Sands",
  forest_of_ten_thousand_spirits: "the Forest of Ten Thousand Spirits",
  pavilion_of_unanswered_questions: "the Pavilion of Unanswered Questions",
  temple_of_the_silent_bell: "the Temple of the Silent Bell",
} as const satisfies Record<NonNullable<EventOf<"RestStarted">["destination"]>, string>;

/** "breaking-golden-core" -> "Breaking Golden Core": the ids are the titles (the manifest's, checked by a test). */
export function scriptureTitle(id: string): string {
  if (!SCRIPTURES.some((x) => x.id === id)) return "of an unknown name";
  return id.split("-").map((w, i) => (i > 0 && ["of", "the"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}

/** What happened without an event of its own: levels, breakthroughs, missed deadlines, deaths, demons rising, broken gear. */
function changes(before: CultivatorState, after: CultivatorState, e: GameEvent | null): Told[] {
  const out: Told[] = [];
  const add = (path: Path, text: string, at?: number, tribulationId?: string) => out.push({ path, text, ...(at === undefined ? {} : { at }), ...(tribulationId ? { tribulationId } : {}) });

  for (const step of after.progress.steps.slice(before.progress.steps.length)) {
    // An override and a repent are told by their events.
    if (step.kind === "level") add("main", `Advanced to ${realmName(step.realm)}${step.level ? `, ${readable(step.level)}` : ""}.`, step.at);
    if (step.kind === "breakthrough") add("main", `Broke through to the ${realmName(step.realm)} realm${nextRealm(step.realm) ? "" : ", the last one"}.`, step.at);
    if (step.kind === "tally") add("main", "Another Immortal tribulation entered the endless tally.", step.at);
    if (step.kind === "restart") add("main", `Began the ${realmName(step.realm)} realm again from its start.`, step.at);
  }
  if (after.progress.diedAt !== null && before.progress.diedAt === null) add("main", "Died: the weight of repeated repentance was too much.", after.progress.diedAt);
  if (after.progress.diedAt === null && before.progress.diedAt !== null) add("main", "Returned to life.");
  if (after.main.deviation && !before.main.deviation) add("main", "Fell into Qi deviation after a long neglect of cultivation.", after.main.deviation.since);
  if (!after.main.deviation && before.main.deviation) add("main", "Recovered from the Qi deviation.");

  for (const [id, t] of Object.entries(after.tribulations.items)) {
    const was = before.tribulations.items[id];
    if (t.failures > (was?.failures ?? 0)) add("main", `Failed the tribulation ${q(t.title)}: its deadline passed.`, t.failedAt ?? undefined, id);
    if (t.status === "closed" && was && was.status !== "closed") add("main", `Left the tribulation ${q(t.title)} behind, unresolved.`, t.closedAt ?? undefined, id);
  }
  for (const [id, t] of Object.entries(after.main.tasks)) {
    if (t.failedAt !== null && before.main.tasks[id]?.failedAt == null) add("main", `The task ${q(t.name)} ran past its deadline and was lost.`, t.failedAt);
  }
  for (const [id, quest] of Object.entries(after.main.quests)) {
    if (quest.completedAt === null || before.main.quests[id]?.completedAt != null || quest.cancelledAt !== null) continue;
    add("main", quest.forfeited ? `The quest ${q(quest.name)} ended with part of it undone.` : `Completed the whole quest ${q(quest.name)}.`, quest.completedAt);
  }
  for (const loss of after.gear.lost.slice(before.gear.lost.length)) {
    if (loss.reason === "broken") add("main", `Lost ${gear(loss.item)}: it broke.`, loss.at);
    if (loss.reason === "soul") add("soul", `The weakened soul cost ${gear(loss.item)}.`, loss.at);
  }

  for (const t of after.tierHistory.slice(before.tierHistory.length)) if (t.from !== null && t.from !== t.to) add("body", `The spiritual companion changed from ${t.from} to ${t.to}.`, t.at);
  for (const c of after.soul.colorHistory.slice(before.soul.colorHistory.length)) add("soul", `The soul turned from ${c.from} to ${c.to}.`, c.at);
  for (const h of after.soul.demonHistory.slice(before.soul.demonHistory.length)) {
    const name = q(after.soul.demons[h.demonId]?.name ?? before.soul.demons[h.demonId]?.name ?? "");
    if (h.kind === "defeated") add("soul", `Defeated the heart demon ${name}.`, h.at);
    if (h.kind === "revived") add("soul", `The heart demon ${name} rose again.`, h.at);
  }
  // A step reached by an override is already told as one.
  return e?.type === "RealmOverride" ? out.filter((x) => !x.text.startsWith("Advanced to") && !x.text.startsWith("Broke through")) : out;
}

function tell<T extends GameEventType>(c: Ctx<T>): Told[] {
  return (TELL[c.e.type] as unknown as Teller<T>)(c);
}

/** Every fact of a local ISO week (a `periodKey("week")`), on every path: for the phone only. */
export function allWeekFacts(events: readonly GameEvent[], week: number, rules: RulesConfig = RULES_V1): WeekFacts {
  const created = events.find((e) => e.type === "CultivatorCreated");
  const tz = created?.type === "CultivatorCreated" ? created.tzOffsetMinutes : 0;
  const { start, end } = weekBounds(week, tz);
  const ordered = [...events].sort((a, b) => a.at - b.at);
  const past = ordered.filter((e) => e.at < start);
  let s = past.length > 0 ? replay(past, rules, start) : initialState(rules);
  if (s.created && s.clock < start) s = advanceTo(s, start, rules);

  const told: (Told & { at: number; eventId: string | null })[] = [];
  for (const e of ordered.filter((x) => x.at >= start && x.at < end)) {
    let after: CultivatorState;
    try {
      after = applyEvent(s, e, rules);
    } catch (err) {
      // An event the current rules reject didn't happen (as in replay).
      if (err instanceof RuleViolation) continue;
      throw err;
    }
    const direct = tell({ e, before: s, after, tz } as Ctx<GameEventType>);
    for (const x of [...direct, ...changes(s, after, e)]) told.push({ ...x, at: Math.max(start, x.at ?? e.at), eventId: e.id });
    s = after;
  }
  if (s.created && s.clock < end) {
    // Through the closing midnight: what it settles (a missed deadline, the soul's color) belongs to the day it ends,
    // and the next week starts from after it.
    const after = advanceTo(s, end, rules);
    for (const x of changes(s, after, null)) told.push({ ...x, at: Math.min(end - 1, Math.max(start, x.at ?? end - 1)), eventId: null });
    s = after;
  }

  told.sort((a, b) => a.at - b.at);
  const facts: Fact[] = [];
  const sources: Record<string, FactSource> = {};
  for (const x of told) {
    const ref = `f${facts.length + 1}`;
    facts.push({ ref, day: localDate(x.at, tz), path: x.path, text: x.text });
    sources[ref] = { eventId: x.eventId, tribulationId: x.tribulationId ?? null };
  }
  return { facts, sources, state: s };
}

/** The week's shared facts, renumbered so that the gaps don't show how much was held back. */
export function weekFacts(events: readonly GameEvent[], week: number, sharing: Sharing, rules: RulesConfig = RULES_V1): WeekFacts {
  const all = allWeekFacts(events, week, rules);
  const facts: Fact[] = [];
  const sources: Record<string, FactSource> = {};
  for (const f of all.facts) {
    if (!isShared(f.path, sharing)) continue;
    const ref = `f${facts.length + 1}`;
    facts.push({ ...f, ref });
    sources[ref] = all.sources[f.ref]!;
  }
  return { facts, sources, state: all.state };
}
