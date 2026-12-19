/**
 * Where the cultivator stands as the week ends, filtered by path (rulings 262,
 * 265). What comes from an unshared path is absent, not marked as hidden.
 * Golden tickets, scales and wings count as Body: only the Lion's tickets
 * bring them.
 */
import { SCRIPTURES, classGroup, hallOfFame, periodKey, poseStatus, RULES_V1, type CultivatorState, type RulesConfig } from "@cultivation/rules";
import { scriptureTitle } from "./facts.js";
import { localDate, readable, realmName, type Sharing } from "./paths.js";

export interface Summary {
  realm: string;
  level: string | null;
  dead: boolean;
  resting: "vacation" | "closed-door cultivation" | null;
  qiDeviation: boolean;
  class: { name: string; group: string } | null;
  /** The chosen area or core discipline. */
  discipline: string | null;
  studied: string[];
  ownDiscipline: { name: string; description: string | null } | null;
  openTribulations: { title: string; criteria: string; due: string | null; failures: number; status: "open" | "failed, not yet retried" | "passed, awaiting completion" }[];
  openQuests: { name: string; due: string }[];
  /** The Hall of Fame, oldest first. */
  conquered: { title: string; realm: string; completed: string }[];
  wearing: string[];
  body?: {
    area: string | null;
    companion: string;
    pose: string;
    masteries: number;
    skills: { name: string; rank: string | null; mastered: boolean }[];
    goldenScales: number;
    wings: boolean;
  };
  soul?: {
    area: string | null;
    color: string;
    demons: { name: string; state: "defeated" | "weakened" | "strong" }[];
    practices: string[];
  };
}

/** The most conquered tribulations sent, latest kept: enough for callbacks, bounded for years of Immortal tallies. */
export const MAX_CONQUERED = 60;

export function summarize(s: CultivatorState, sharing: Sharing, rules: RulesConfig = RULES_V1): Summary {
  const tz = s.tzOffsetMinutes;
  const group = classGroup(s, rules);
  const worn = Object.values(s.gear.worn).flatMap((id) => (id !== null && s.gear.items[id] ? [s.gear.items[id]] : []));
  const out: Summary = {
    realm: realmName(s.main.realm),
    level: s.progress.level === null ? null : readable(s.progress.level),
    dead: s.progress.diedAt !== null,
    resting: s.rest === null ? null : s.rest.kind === "vacation" ? "vacation" : "closed-door cultivation",
    qiDeviation: s.main.deviation !== null,
    class: s.class.id && group ? { name: s.class.id, group } : null,
    discipline: s.progress.areas.main,
    studied: [...s.progress.studied],
    ownDiscipline: s.progress.ownDiscipline === null ? null : { name: s.progress.ownDiscipline, description: s.progress.ownDescription },
    openTribulations: Object.values(s.tribulations.items)
      .filter((t) => t.closedAt === null && (t.status === "open" || t.status === "failed" || (t.status === "passed" && t.completedAt === null)))
      .map((t) => ({
        title: t.title,
        criteria: t.criteria,
        due: t.due ? localDate(t.due.deadline, tz) : null,
        failures: t.failures,
        status: t.status === "passed" ? "passed, awaiting completion" : t.status === "failed" ? "failed, not yet retried" : "open",
      })),
    openQuests: Object.values(s.main.quests)
      .filter((x) => x.completedAt === null && x.cancelledAt === null)
      .map((x) => ({ name: x.name, due: localDate(x.due.deadline, tz) })),
    conquered: hallOfFame(s)
      .entries.slice(0, MAX_CONQUERED)
      .reverse()
      .map((t) => ({ title: t.title, realm: realmName(t.realm), completed: localDate(t.completedAt, tz) })),
    wearing: worn.map((i) => (i.kind === "legendary" ? `${i.name ?? "a legendary piece"} (legendary ${i.slot})` : `${realmName(i.realm)} ${i.kind === "robe" ? "robe" : i.slot}`)),
  };
  if (sharing.body) {
    out.body = {
      area: s.progress.areas.body,
      companion: s.companion.tier,
      pose: poseStatus(s, rules).name,
      masteries: s.masteries.length,
      skills: Object.values(s.skills).map((k) => ({ name: k.name, rank: k.rank === null ? null : (k.ranks[k.rank] ?? null), mastered: k.rank === k.ranks.length - 1 })),
      goldenScales: s.inventory.scales,
      wings: s.inventory.wings,
    };
  }
  if (sharing.soul) {
    out.soul = {
      area: s.progress.areas.soul,
      color: readable(s.soul.color),
      demons: Object.values(s.soul.demons).map((d) => ({ name: d.name, state: d.defeated ? "defeated" : d.hp < 70 ? "weakened" : "strong" })),
      practices: Object.values(s.soul.activities).filter((a) => !a.archived).map((a) => a.name),
    };
  }
  return out;
}

/**
 * The Nascent Soul tribulation the spirit quotes (rulings 96, 267): in the week of the first breakthrough into Spirit
 * Realm, the last one conquered in Nascent Soul; null in every other week. Found here, not left for the LLM to notice.
 */
export function spiritQuote(s: CultivatorState, week: number): string | null {
  const entry = s.progress.steps.find((x) => x.kind === "breakthrough" && x.realm === "spirit_realm");
  if (!entry || entry.repented || periodKey("week", entry.at, s.tzOffsetMinutes) !== week) return null;
  return hallOfFame(s).entries.find((t) => t.realm === "nascent_soul")?.title ?? null;
}

export interface ScriptureStatus {
  title: string;
  /** Locked ones are named only, so the storyteller can keep their secrets. */
  status: "locked" | "unlocked" | "read";
}

export function scriptureStatus(s: CultivatorState): ScriptureStatus[] {
  return SCRIPTURES.map((x) => ({
    title: scriptureTitle(x.id),
    status: s.scriptures.read[x.id] !== undefined ? "read" : s.scriptures.unlocked[x.id] !== undefined ? "unlocked" : "locked",
  }));
}
