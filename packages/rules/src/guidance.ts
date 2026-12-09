/**
 * The Cultivator Guidance box on Home (ruling 229): the situations worth a
 * word from the avatar, derived from the state (no events), most urgent
 * first. The advisor (ruling 184) turns them into first-person lines; the
 * static one uses fixed text, a later LLM one may rephrase. "Now" is the
 * state's clock: the app advances it before asking.
 */
import { REALM_STEP, RULES_V1, type Realm, type RulesConfig } from "./config.js";
import type { CultivatorState } from "./engine.js";
import { gearWarnings } from "./gear.js";
import { armorAtRisk, armorCare } from "./gear-alerts.js";
import { mainQuestStatus, mainTaskStatus, staleTasks, taskTimeAlerts } from "./main.js";
import { nextStep, ownDisciplineDecided, stepAhead, type Level } from "./realm.js";
import { awaitingCompletion, openTribulationDeadlines, tribulationStatus } from "./tribulation.js";
import { MINUTE, nextLocalMidnight } from "./time.js";

export type GuidanceSituation =
  | { kind: "discipline_missing"; which: "studied" | "own" }
  | { kind: "tribulation_near"; tribulationId: string; title: string; deadline: number }
  | { kind: "gear_breaking" }
  | { kind: "no_demon" }
  | { kind: "demon_rising"; demonId: string; name: string; hp: number; defeated: boolean }
  | { kind: "companion_hungry"; tier: CultivatorState["companion"]["tier"] }
  | { kind: "claim_ready"; tribulationId: string; title: string }
  | { kind: "step_ahead"; step: "level" | "breakthrough"; realm: Realm; level: Level | null }
  | { kind: "no_tribulations" }
  | { kind: "no_tasks" }
  | { kind: "paths_undecided" }
  | { kind: "stale_task"; taskId: string; name: string; multiplier: number }
  | { kind: "armor_care" }
  | { kind: "timed_task"; taskId: string; name: string; at: number };

const HOUR = 60 * MINUTE;

/** Every situation that holds now, in the ruling's priority order; one entry per item where several hold (two near tribulations, two stale tasks). */
export function guidanceSituations(state: CultivatorState, rules: RulesConfig = RULES_V1): GuidanceSituation[] {
  const g = rules.guidance;
  const now = state.clock;
  const out: GuidanceSituation[] = [];
  const realm = state.main.realm;

  // Before anything else in the realm (rulings 241, 242): what it assumes, after an override or with the set done.
  const step = REALM_STEP[realm];
  if (step >= 2 && state.progress.studied.length === 0) out.push({ kind: "discipline_missing", which: "studied" });
  else if ((step >= 3 && !ownDisciplineDecided(state)) || nextStep(state, rules)?.missing === "discipline") out.push({ kind: "discipline_missing", which: "own" });

  for (const { tribulationId, deadline } of openTribulationDeadlines(state)) {
    if (deadline >= now && deadline - now <= g.tribulationHours * HOUR) out.push({ kind: "tribulation_near", tribulationId, title: state.tribulations.items[tribulationId]!.title, deadline });
  }

  if (gearWarnings(state, rules).length > 0 || armorAtRisk(state, rules) !== null) out.push({ kind: "gear_breaking" });

  const demons = Object.entries(state.soul.demons);
  if (demons.length === 0) out.push({ kind: "no_demon" });
  const rising = demons
    .filter(([, d]) => (d.defeated ? d.hp >= rules.soul.reviveHp - g.demonMarginHp : d.hp >= rules.soul.weakening.violet - g.demonMarginHp))
    .sort(([, a], [, b]) => b.hp - a.hp);
  for (const [demonId, d] of rising) out.push({ kind: "demon_rising", demonId, name: d.name, hp: d.hp, defeated: d.defeated });

  const c = state.companion;
  if (c.food <= rules.tiers[c.tier].capacity * g.companionFraction) out.push({ kind: "companion_hungry", tier: c.tier });

  for (const a of awaitingCompletion(state, rules)) if (a.ready) out.push({ kind: "claim_ready", tribulationId: a.tribulationId, title: a.title });
  // The next completion levels up or breaks through (ruling 240), at the same priority as a claim ready to complete.
  const ahead = stepAhead(state, rules);
  if (ahead && ahead.completionsLeft === 1) out.push({ kind: "step_ahead", step: ahead.kind, realm: ahead.realm, level: ahead.level });

  if (realm !== "qi_condensation") {
    const active = Object.keys(state.tribulations.items).some((id) => {
      const st = tribulationStatus(state, id);
      return st === "open" || st === "failed";
    });
    if (!active && awaitingCompletion(state, rules).length === 0) out.push({ kind: "no_tribulations" });
  }

  const liveTask = Object.keys(state.main.tasks).some((id) => mainTaskStatus(state, id, rules) === "open");
  const liveQuest = Object.keys(state.main.quests).some((id) => mainQuestStatus(state, id, rules) === "open");
  if (!liveTask && !liveQuest) out.push({ kind: "no_tasks" });

  if (realm === "qi_condensation" && (Object.values(state.progress.areas).some((a) => a === null) || state.progress.areasLockedAt === null)) out.push({ kind: "paths_undecided" });

  for (const s of staleTasks(state, rules)) out.push({ kind: "stale_task", taskId: s.taskId, name: s.name, multiplier: s.multiplier });

  if (armorCare(state, rules)) out.push({ kind: "armor_care" });

  const midnight = nextLocalMidnight(now, state.tzOffsetMinutes);
  for (const a of taskTimeAlerts(state, now, midnight - 1, rules).sort((x, y) => x.at - y.at)) {
    out.push({ kind: "timed_task", taskId: a.taskId, name: state.main.tasks[a.taskId]!.name, at: a.at });
  }
  return out;
}
