/**
 * The whole climb (MVP item 7, rulings 199-205): honest personas through
 * every realm to Immortal, with the shared honest plan (Step 2+ sets of four
 * tribulations due in 6-12 months, locked after 30 days; in Immortal one
 * tribulation a year). Reports the year each realm is entered, years per
 * realm, months per completed tribulation, and how long claims waited for
 * the Qi to complete them. A realm is flagged when Qi, not achievement, sets
 * its pace (ruling 169): its claims waited on average more than a month for
 * the completion cost. Nothing is retuned here.
 *
 * Output: a summary on stdout and CSV in tools/sim/out/.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAY, REALMS, completionCost, immortalTally, type Realm } from "@cultivation/rules";
import { Cultivator, T0, both, routineDay, setupBasic, study, tribulationPlan, weeklyMilestones, weeklyProject, type Income } from "@cultivation/scenarios";

const MAX_YEARS = 60;
/** Years in Immortal after entering it, to measure its tally. */
const IMMORTAL_YEARS = 3;
const YEAR = 365.25;
const MONTH = YEAR / 12;
/** A realm whose claims waited this long on average for the completion Qi is paced by Qi (ruling 169). */
const QI_PACED_DAYS = 30;

interface Persona {
  label: string;
  income: Income;
}

const PERSONAS: Persona[] = [
  { label: "honest studier", income: study },
  { label: "weekly project", income: weeklyProject },
  { label: "study + weekly project", income: both },
  { label: "reference: weekly hard milestones", income: weeklyMilestones },
];

const CLIMB = REALMS.filter((r) => r !== "qi_condensation");

interface RealmRow {
  realm: Realm;
  enteredYear: number | null;
  years: number | null;
  completed: number;
  monthsPerTribulation: number | null;
  meanQiWaitDays: number | null;
  qiPaced: boolean;
}

function simulate(p: Persona) {
  const c = new Cultivator();
  setupBasic(c);
  const plan = tribulationPlan({});
  let immortalFrom: number | null = null;
  let day = 0;
  for (; day < MAX_YEARS * 364; day++) {
    routineDay(c, { income: p.income }, day);
    plan(c, day);
    if (c.s.main.realm === "immortal" && immortalFrom === null) immortalFrom = day;
    if (immortalFrom !== null && day - immortalFrom >= IMMORTAL_YEARS * 364) break;
  }
  const s = c.s;
  const yearOf = (at: number) => (at - T0) / DAY / YEAR;
  const entered = new Map<Realm, number>();
  for (const x of s.progress.steps) if ((x.kind === "breakthrough" || x.kind === "override") && !x.repented && !entered.has(x.realm)) entered.set(x.realm, x.at);
  const end = c.at(day, 0);
  const rows: RealmRow[] = CLIMB.map((realm, i) => {
    const from = entered.get(realm) ?? null;
    const next = CLIMB[i + 1];
    const to = next ? (entered.get(next) ?? null) : null;
    const done = Object.values(s.tribulations.items).filter((t) => t.realm === realm && t.completedAt !== null && t.passedAt !== null);
    const span = from === null ? null : ((to ?? end) - from) / DAY;
    const waits = done.map((t) => (t.completedAt! - t.passedAt!) / DAY);
    const meanWait = waits.length > 0 ? waits.reduce((a, b) => a + b, 0) / waits.length : null;
    return {
      realm,
      enteredYear: from === null ? null : yearOf(from),
      years: to === null || from === null ? null : (to - from) / DAY / YEAR,
      completed: done.length,
      monthsPerTribulation: span !== null && done.length > 0 ? span / MONTH / done.length : null,
      meanQiWaitDays: meanWait,
      qiPaced: meanWait !== null && meanWait > QI_PACED_DAYS,
    };
  });
  return { label: p.label, rows, end: s.main.realm, years: day / 364, tally: immortalTally(s) };
}

const f1 = (n: number | null) => (n === null ? "—" : n.toFixed(1));

export function runAscentScenarios(outDir: string): void {
  const header = ["persona", "realm", "entered (year)", "years there", "completed", "months per tribulation", "completion cost (Qi)", "mean wait for completion Qi (days)", "Qi sets the pace"];
  const rows: string[][] = [];
  const flags: string[] = [];
  const summaries: string[] = [];
  for (const p of PERSONAS) {
    const r = simulate(p);
    for (const x of r.rows) {
      rows.push([r.label, x.realm, f1(x.enteredYear), f1(x.years), String(x.completed), f1(x.monthsPerTribulation), String(completionCost(x.realm)), f1(x.meanQiWaitDays), x.qiPaced ? "yes" : ""]);
      if (x.qiPaced) flags.push(`${r.label}: ${x.realm} (claims waited ${f1(x.meanQiWaitDays)} days for Qi)`);
    }
    summaries.push(`${r.label}: ends in ${r.end} after ${r.years.toFixed(1)} years${r.end === "immortal" ? `, Immortal tally ${r.tally}` : ""}`);
  }
  console.log(`\nThe climb through Immortal (honest plan; up to ${MAX_YEARS} years, ${IMMORTAL_YEARS} more in Immortal)\n`);
  console.log(header.join("\t"));
  for (const r of rows) console.log(r.join("\t"));
  for (const x of summaries) console.log(x);
  console.log(flags.length === 0 ? "No realm is paced by Qi." : `Qi, not achievement, sets the pace (ruling 169) in:\n  ${flags.join("\n  ")}`);
  writeFileSync(join(outDir, "ascent.csv"), [header.join(","), ...rows.map((r) => r.map((x) => `"${x}"`).join(","))].join("\n"));
}
