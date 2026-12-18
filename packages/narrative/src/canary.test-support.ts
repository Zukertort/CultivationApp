/**
 * The canary log: every free text the cultivator can type carries a marker
 * word naming the path it belongs to, every id and evidence link a marker of
 * its own. Whatever marker shows up in a request it shouldn't be in is a leak.
 */
import { CLOSED_DOOR_OATH, OATH_TEXT, REPENT_OATH, TRIBULATION_OATH, type GameEvent, type GameEventType } from "@cultivation/schema";
import { DAY, RuleViolation, applyEvent, type CultivatorState } from "@cultivation/rules";
import { Cultivator, OVERRIDE_DISCIPLINES, SCENARIOS } from "@cultivation/scenarios";

export const MAIN = "mainmark";
export const BODY = "bodymark";
export const SOUL = "soulmark";
export const ID = "idmark";
export const LINK = "linkmark";

const start = Date.UTC(2026, 10, 2, 3);
export const CANARY_TZ = -180;

class Canary {
  readonly log: GameEvent[];
  s: CultivatorState;
  private n = 0;
  constructor(seed: readonly GameEvent[], s: CultivatorState) {
    this.log = [...seed];
    this.s = s;
  }
  add(type: GameEventType, at: number, rest: object): string {
    const id = `${ID}-e${++this.n}`;
    const e = { id, userId: `${ID}-user`, at: Math.max(at, this.s.clock), type, ...rest } as GameEvent;
    try {
      this.s = applyEvent(this.s, e);
    } catch (err) {
      if (err instanceof RuleViolation) throw new Error(`canary fixture: ${type} was rejected: ${err.code} ${err.message}`);
      throw err;
    }
    this.log.push(e);
    return id;
  }
}

const evidence = [{ kind: "link", ref: `https://${LINK}.example/x` }, { kind: "photo", ref: `file:///data/${LINK}.jpg` }];

/** About seven weeks holding almost every event type. */
export function canaryLog(): GameEvent[] {
  const fresh = new Cultivator({ start });
  const c = new Canary([], fresh.s);
  const at = (day: number, hour = 12) => start + day * DAY + hour * 3_600_000;
  const id = (x: string) => `${ID}-${x}`;
  const once = (day: number) => ({ kind: "once", deadline: at(day) });
  const declare = (t: string, day: number) => c.add("TribulationDeclared", at(day), { tribulationId: id(t), title: `${MAIN} ${t}`, criteria: `${MAIN} criteria ${t}`, deadline: at(day + 20) });
  const claim = (t: string, day: number, extra: object = {}) => c.add("TribulationClaimed", at(day), { tribulationId: id(t), oath: TRIBULATION_OATH, llmReview: "skipped", ...extra });

  c.add("CultivatorCreated", at(0, 8), { name: "Ricardo", tzOffsetMinutes: CANARY_TZ, oath: OATH_TEXT });
  c.add("InterviewAnswered", at(0, 8), { interests: { main: `${MAIN} interest`, body: `${BODY} interest`, soul: `${SOUL} interest` } });
  c.add("DaoNameSet", at(0, 8), { name: "Silent Crane" });
  c.add("AvatarPicked", at(0, 8), { avatar: "male" });
  c.add("StorytellerSharingSet", at(0, 8), { body: false, soul: false });
  c.add("DailyReminderSet", at(0, 8), { minutes: 600 });
  c.add("QuietHoursSet", at(0, 8), { quiet: { start: 1320, end: 480 } });
  c.add("ScriptureRead", at(0, 8), { scriptureId: "the-vow" });
  for (const [path, mark] of [["main", MAIN], ["body", BODY], ["soul", SOUL]] as const) c.add("AreaDecided", at(0, 9), { path, choice: `${mark} area` });
  c.add("AreasLocked", at(0, 9), {});
  c.add("BodyActivityDefined", at(0), { activityId: id("run"), name: `${BODY} exercise`, kind: "exercise" });
  c.add("BodyActivityLogged", at(0), { activityId: id("run") });
  c.add("SkillDefined", at(0), { skillId: id("skill"), name: `${BODY} skill`, ranks: [`${BODY} first`, `${BODY} last`], discipline: `${BODY} area` });
  c.add("SkillRankAchieved", at(1), { skillId: id("skill"), rankIndex: 0, evidence: evidence[0] });
  const tasks = (x: string) => ({ positiveTasks: [{ taskId: id(`${x}-good`), name: `${SOUL} ${x} counter` }], negativeTasks: [{ taskId: id(`${x}-bad`), name: `${SOUL} ${x} habit` }] });
  c.add("HeartDemonCreated", at(0), { demonId: id("d1"), name: `${SOUL} demon one`, ...tasks("one") });
  c.add("SoulActivityDefined", at(0), { activityId: id("sit"), name: `${SOUL} practice`, description: `${SOUL} practice description` });
  c.add("SoulTaskLogged", at(1), { taskId: id("one-good"), activityId: id("sit"), drop: "gold" });
  c.add("SoulTaskLogged", at(1), { taskId: id("one-bad") });

  // Out of Foundation by override into a Hybrid class, so tasks are credited on both other paths.
  for (let i = 0; i < 4; i++) c.add("RealmOverride", at(1), { class: "dancer", ...OVERRIDE_DISCIPLINES });
  for (let i = 0; i < 6; i++) {
    c.add("MainTaskDefined", at(2), { taskId: id(`gold${i}`), name: `${MAIN} great work ${i}`, difficulty: "deadly", effort: "project", schedule: once(9) });
    c.add("MainTaskCompleted", at(2), { taskId: id(`gold${i}`) });
  }
  const crossed = { alsoBody: true, alsoSoulDemonId: id("d1") };
  c.add("MainTaskDefined", at(3), { taskId: id("cross"), name: `${MAIN} crossed`, difficulty: "hard", effort: "day", description: `${SOUL} crossed description`, stressful: true, schedule: { kind: "recurring", count: 2, per: "day" }, ...crossed });
  c.add("MainTaskCompleted", at(3), { taskId: id("cross") });
  c.add("MainDifficultyCalibrated", at(3), { taskId: id("cross"), difficulty: "mid" });
  c.add("MainStressfulSet", at(3), { taskId: id("cross"), stressful: false });
  c.add("MainTaskArchived", at(4), { taskId: id("cross") });
  c.add("MainTaskRestored", at(4), { taskId: id("cross"), schedule: { kind: "recurring", count: 1, per: "day" } });
  c.add("MainTaskDefined", at(3), { taskId: id("late"), name: `${MAIN} crossed later`, difficulty: "mid", effort: "day", schedule: once(12), alsoSoulDemonId: id("d1") });
  c.add("MainDescriptionAdded", at(3), { item: "task", itemId: id("late"), description: `${SOUL} added description` });
  c.add("MainDescriptionEdited", at(3), { item: "task", itemId: id("late"), description: `${SOUL} edited description` });
  c.add("MainTaskDefined", at(3), { taskId: id("plain"), name: `${MAIN} plain`, difficulty: "mid", effort: "day", description: `${MAIN} plain description`, schedule: once(6) });
  c.add("MainTaskTimeSet", at(3), { taskId: id("plain"), time: { minutes: 700 } });
  c.add("MainTaskWorkedOn", at(3), { taskId: id("plain") });
  c.add("MainTaskDefined", at(3), { taskId: id("weekly"), name: `${MAIN} weekly`, difficulty: "mid", effort: "session", schedule: { kind: "recurring", count: 1, per: "week", weekday: 3 } });
  c.add("MainTaskWeekdaySet", at(3), { taskId: id("weekly"), weekday: 5 });
  c.add("MainDateMoved", at(4), { item: "task", itemId: id("plain"), deadline: at(7) });
  c.add("MainDescriptionCorrected", at(5), { item: "task", itemId: id("late"), description: `${SOUL} corrected description` });
  declare("trib-quest", 4);
  const member = (x: string, extra: object = {}) => ({ taskId: id(x), name: `${MAIN} member ${x}`, difficulty: "mid", effort: "session", ...extra });
  c.add("MainQuestDefined", at(4), {
    questId: id("q"), name: `${MAIN} quest`, description: `${SOUL} quest description`, deadline: at(10), tribulationId: id("trib-quest"),
    tasks: [member("m1", { alsoSoulDemonId: id("d1"), description: `${SOUL} member description` }), member("m2")],
  });
  c.add("MainQuestMemberAdded", at(4), { questId: id("q"), task: member("m3", { alsoSoulDemonId: id("d1"), description: `${SOUL} late member description` }) });
  for (const m of ["m1", "m2", "m3"]) c.add("MainTaskCompleted", at(5), { taskId: id(m) });
  const roll = c.log.at(-1)!.id;
  c.add("MainQuestDropRolled", at(5), { eventId: roll, drop: "gain_potion" });
  c.add("MainQuestDefined", at(5), { questId: id("q2"), name: `${MAIN} second quest`, description: `${MAIN} quest description`, deadline: at(9), tasks: [member("n1"), member("n2")] });
  c.add("MainQuestCancelled", at(6), { questId: id("q2") });
  c.add("MainTaskCancelled", at(6), { taskId: id("plain") });

  // Core Formation, then Nascent Soul and Spirit Realm by override.
  c.add("TribulationEdited", at(5), { tribulationId: id("trib-quest"), criteria: `${MAIN} revised criteria` });
  claim("trib-quest", 6, { evidence, classDrop: "soul_wearable", drop: "gain_potion" });
  c.add("TribulationCompleted", at(6), { tribulationId: id("trib-quest") });
  c.add("TribulationEvidenceAdded", at(6), { tribulationId: id("trib-quest"), evidence });
  declare("trib-two", 6);
  c.add("ClassDropRolled", at(6), { eventId: claim("trib-two", 6), drop: "pet_keep", legendary: true });
  declare("trib-gone", 6);
  c.add("TribulationDeleted", at(6), { tribulationId: id("trib-gone") });
  c.add("WearableUsed", at(7), { wearable: "soul", demonId: id("d1") });
  declare("trib-fails", 7);


  c.add("MainTaskDefined", at(7), { taskId: id("ext"), name: `${MAIN} stretched`, difficulty: "easy", effort: "session", schedule: { kind: "once", deadline: at(8, 8) } });
  c.add("GearBought", at(7), { slot: "weapon", kind: "shop", realm: "foundation_establishment" });
  const weapon = c.log.at(-1)!.id;
  const held = Object.values(c.s.gear.items).find((i) => i.slot === "weapon" && i.realm === "foundation_establishment")?.id ?? weapon;
  if (c.s.gear.worn.weapon !== held) c.add("GearEquipped", at(7), { itemId: held });
  c.add("GearUnequipped", at(7), { slot: "weapon" });
  c.add("GearEquipped", at(7), { itemId: held });
  c.add("GearUnequipped", at(7), { slot: "weapon" });
  c.add("GearSold", at(7), { itemId: held });
  const armor = c.s.gear.worn.armor;
  if (armor && c.s.gear.items[armor]!.damageBp > 0) c.add("GearRepaired", at(8), { itemId: armor });
  c.add("PotionBought", at(8), { potion: "gain" });
  c.add("PotionUsed", at(8), { potion: "gain" });
  c.add("ScriptureBought", at(8), { scriptureId: "the-first-oath" });
  c.add("MainItemExtended", at(8), { item: "task", itemId: id("ext"), until: at(8, 16) });
  c.add("MainTaskCompleted", at(8), { taskId: id("ext") });
  c.add("ClassChosen", at(8), { class: "acrobat" });

  c.add("HeartDemonCreated", at(14), { demonId: id("d2"), name: `${SOUL} demon two`, ...tasks("two") });
  c.add("HeartDemonRenamed", at(14), { demonId: id("d2"), name: `${SOUL} demon renamed`, ...tasks("again") });
  c.add("SoulQuestDefined", at(15), { questId: id("sq"), name: `${SOUL} quest`, demonIds: [id("d1"), id("d2")] });
  c.add("SoulQuestCompleted", at(15), { questId: id("sq"), activityId: id("sit") });
  c.add("SoulDropRolled", at(15), { eventId: c.log.at(-1)!.id, drops: Array(c.s.soul.pendingRolls[c.log.at(-1)!.id]?.count ?? 1).fill("qi") });
  c.add("SoulActivityArchived", at(15), { activityId: id("sit"), archived: true });
  c.add("HeartDemonDeleted", at(22), { demonId: id("d2") });
  c.add("SkillRankAchieved", at(22), { skillId: id("skill"), rankIndex: 1, evidence: evidence[1] });
  c.add("RestStarted", at(23), { kind: "vacation", until: at(25), destination: "lake_of_ten_thousand_stars" });
  c.add("RestEnded", at(24), {});
  // trib-fails ran out on day 27 (plus the rest).
  c.add("TribulationRescheduled", at(32), { tribulationId: id("trib-fails"), deadline: at(45) });
  c.add("RestStarted", at(33), { kind: "closed_door", oath: CLOSED_DOOR_OATH, until: at(35) });
  for (let i = 0; i < 8 && c.s.main.realm !== "nascent_soul"; i++) c.add("RealmOverride", at(36), OVERRIDE_DISCIPLINES);
  for (const t of ["n1", "n2", "n3", "n4", "n5"]) declare(`nascent-${t}`, 36);
  c.add("NascentSoulLocked", at(36), {});
  for (let i = 0; i < 8 && c.s.main.realm !== "spirit_realm"; i++) c.add("RealmOverride", at(37), OVERRIDE_DISCIPLINES);
  c.add("DisciplinesStudied", at(37), { disciplines: [`${MAIN} studied`] });
  c.add("OwnDisciplineNamed", at(37), { name: `${MAIN} own`, description: `${MAIN} own description` });
  c.add("OwnDisciplineDescribed", at(37), { description: `${MAIN} own described again` });
  c.add("Repented", at(38), { oath: REPENT_OATH, faked: [] });
  c.add("ChapterWritten", at(38), { week: "2026-11-02", tone: "heroic", toneFrom: "rolled", eventIds: [roll], tribulationIds: [id("trib-quest")], bibleHash: "a".repeat(64), provider: "fake", model: `${ID}-model` });
  return c.log;
}

/** The Lion's events, which the canary log doesn't reach. */
export function lionLog(): GameEvent[] {
  const events = SCENARIOS.find((x) => x.id === "golden-tickets")!.build({ today: start + 365 * DAY, tzOffsetMinutes: CANARY_TZ, userId: `${ID}-user` });
  const c = new Canary(events, events.reduce((s, e) => applyEvent(s, e), new Cultivator({ start }).s));
  c.add("CompanionPetted", c.s.clock + 60_000, {});
  c.add("RouletteSpun", c.s.clock + 60_000, { prize: "scale" });
  return c.log;
}
