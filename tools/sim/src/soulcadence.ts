/**
 * Soul cadence (Roadmap part 5, no retuning): soul practice logged as
 * sessions (one soul quest hitting every demon, ruling 14; the app's "Log a
 * session"), with a new demon about every 6 weeks or only when the Soul
 * screen's new-demon prompt appears (ruling 183), against the old reference
 * that stops at 7 demons. After Golden the middle loop is finding new demons.
 *
 * Reports, per persona over 4 years: the week each top color is first
 * reached, the demons and defeats, and the gaps between Soul payoffs after
 * Golden is first reached. A payoff is a color step up or a demon defeated.
 *
 * Output: a summary on stdout and CSV in tools/sim/out/.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAY, RULES_V1, SOUL_COLORS, WEEK, newDemonPrompt, type SoulColor } from "@cultivation/rules";
import { Cultivator, routineDay, setupBasic, study } from "@cultivation/scenarios";

const YEARS = 4;
const DAYS = YEARS * 364;

interface Persona {
  label: string;
  /** Session days of the week (day % 7). */
  sessions: readonly number[];
  /** A new demon every this many days, or "prompt": only when the Soul screen's new-demon prompt appears (every demon
   * defeated, at most one a week; rulings 4, 183). */
  everyDays: number | "prompt";
  /** Stop adding demons at this many (Infinity: never). */
  maxDemons: number;
}

const PERSONAS: Persona[] = [
  { label: "sessions 2x a week, a new demon every 6 weeks", sessions: [2, 6], everyDays: 42, maxDemons: Infinity },
  { label: "sessions 3x a week, a new demon every 6 weeks", sessions: [1, 3, 5], everyDays: 42, maxDemons: Infinity },
  { label: "sessions 1x a week, a new demon every 6 weeks", sessions: [3], everyDays: 42, maxDemons: Infinity },
  { label: "sessions 2x a week, a new demon only when prompted", sessions: [2, 6], everyDays: "prompt", maxDemons: Infinity },
  { label: "sessions 3x a week, a new demon only when prompted", sessions: [1, 3, 5], everyDays: "prompt", maxDemons: Infinity },
  { label: "reference: sessions 2x a week, a new demon every 2 weeks up to 7", sessions: [2, 6], everyDays: 14, maxDemons: 7 },
  { label: "reference: sessions 3x a week, a new demon every 2 weeks up to 7", sessions: [1, 3, 5], everyDays: 14, maxDemons: 7 },
];

const rank = (c: SoulColor) => SOUL_COLORS.indexOf(c);

function simulate(p: Persona) {
  const c = new Cultivator({ rollAll: true, idPrefix: "sc", seed: 61 });
  setupBasic(c, { demon: false });
  const demons: string[] = [];
  for (let day = 0; day < DAYS; day++) {
    const due =
      p.everyDays === "prompt"
        ? demons.length === 0 || newDemonPrompt(c.s.soul, c.at(day, 6), RULES_V1)?.nextAllowedAt === null
        : day % p.everyDays === 0;
    if (due && demons.length < p.maxDemons) {
      const id = `d${demons.length}`;
      if (c.now("HeartDemonCreated", c.at(day, 6), { demonId: id, name: id, positiveTasks: [{ taskId: `${id}+`, name: "Practice" }], negativeTasks: [] })) demons.push(id);
    }
    routineDay(c, { income: study, breathe: [] }, day);
    if (p.sessions.includes(day % 7) && demons.length > 0) {
      if (demons.length >= 2) {
        c.now("SoulQuestDefined", c.at(day, 21), { questId: `q${day}`, name: "Session", demonIds: [...demons] });
        c.now("SoulQuestCompleted", c.at(day, 21), { questId: `q${day}` });
      } else c.now("SoulTaskLogged", c.at(day, 21), { taskId: `${demons[0]}+` });
    }
  }
  // Advance to the end so the last midnight's evaluation counts.
  c.now("BodyActivityDefined", c.at(DAYS, 1), { activityId: "end", name: "End", kind: "exercise" });
  const s = c.s.soul;
  const week = (at: number) => (at - c.start) / WEEK;
  // First reached at or above a color: a new demon's defeat can jump Red straight to Translucent, since the Golden
  // clock kept running (ruling 2).
  const first = (color: SoulColor) => s.colorHistory.find((x) => rank(x.to) >= rank(color));
  const golden = first("golden");
  const payoffs = [
    ...s.colorHistory.filter((x) => rank(x.to) > rank(x.from)).map((x) => x.at),
    ...s.demonHistory.filter((x) => x.kind === "defeated").map((x) => x.at),
  ].sort((a, b) => a - b);
  const after = golden ? payoffs.filter((t) => t >= golden.at) : [];
  const end = c.start + DAYS * DAY;
  const gaps = after.length > 0 ? [...after.slice(1).map((t, i) => t - after[i]!), end - after.at(-1)!].map((ms) => ms / WEEK) : [];
  // Weeks at Golden or better, from the color history.
  let topMs = 0;
  let cur: SoulColor = "broken";
  let since = c.start;
  for (const x of s.colorHistory) {
    if (rank(cur) >= rank("golden")) topMs += x.at - since;
    cur = x.to;
    since = x.at;
  }
  if (rank(cur) >= rank("golden")) topMs += end - since;
  const sorted = [...gaps].sort((a, b) => a - b);
  return {
    label: p.label,
    golden: golden ? `${week(golden.at).toFixed(1)}${golden.to !== "golden" ? ` (${golden.to})` : ""}` : "—",
    translucent: first("translucent") ? week(first("translucent")!.at).toFixed(1) : "—",
    rainbow: first("rainbow") ? week(first("rainbow")!.at).toFixed(1) : "—",
    demons: Object.keys(s.demons).length,
    defeats: s.demonHistory.filter((x) => x.kind === "defeated").length,
    revivals: s.demonHistory.filter((x) => x.kind === "revived").length,
    payoffsAfterGolden: after.length,
    longestGap: sorted.length ? sorted.at(-1)!.toFixed(1) : "—",
    medianGap: sorted.length ? sorted[Math.floor(sorted.length / 2)]!.toFixed(1) : "—",
    topShare: `${((100 * topMs) / (end - c.start)).toFixed(0)}%`,
    final: s.color,
  };
}

export function runSoulCadenceScenarios(outDir: string): void {
  const header = [
    "persona",
    "Golden or better (week)",
    "Translucent",
    "Rainbow",
    "demons",
    "defeats",
    "revivals",
    "payoffs after Golden",
    "longest gap after Golden (weeks)",
    "median gap",
    "time at Golden or better",
    "final color",
  ];
  const rows = PERSONAS.map(simulate).map((r) => [
    r.label,
    r.golden,
    r.translucent,
    r.rainbow,
    String(r.demons),
    String(r.defeats),
    String(r.revivals),
    String(r.payoffsAfterGolden),
    r.longestGap,
    r.medianGap,
    r.topShare,
    r.final,
  ]);
  console.log(`\nSoul cadence: sessions as soul quests, new demons after Golden (${YEARS} years; a payoff is a color step up or a defeat)\n`);
  console.log(header.join("\t"));
  for (const r of rows) console.log(r.join("\t"));
  writeFileSync(join(outDir, "soul-cadence.csv"), [header.join(","), ...rows.map((r) => r.map((x) => `"${x}"`).join(","))].join("\n"));
}
