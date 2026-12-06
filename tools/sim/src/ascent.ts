/**
 * The whole climb (MVP item 7, rulings 199-205): honest personas through
 * every realm to Immortal, with the shared honest plan (Step 2+ sets of four
 * tribulations due in 6-12 months, locked after 30 days; in Immortal one
 * tribulation a year). Reports the year each realm is entered, years per
 * realm, months per completed tribulation, and how long claims waited for
 * the Qi to complete them. A realm is flagged when Qi, not achievement, sets
 * its pace (ruling 169): its claims waited on average more than a month for
 * the completion cost. A second run of each persona buys and wears every
 * realm's shop weapon as soon as it can (rulings 143, 206), for the weapon's
 * payback in days saved, and one-time gear prices are shown in days of the
 * persona's own gold income in each realm. Nothing is retuned here; the
 * realm Qi multiplier (ruling 212) comes from `pnpm sim:qi-pace`, and the
 * check below confirms the honest studier with weapons waits under a month
 * in every realm from Spirit Realm up.
 *
 * Output: a summary on stdout and CSV in tools/sim/out/.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAY, REALMS, RULES_V1, completionCost, immortalTally, shopPrice, wornItem, type GearRealm, type Realm } from "@cultivation/rules";
import { buyAndWear, repairIfDue } from "./shop.js";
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
  /** Days spent in the realm (to the next realm's entry, or to the end). */
  days: number | null;
  goldPerDay: number | null;
}

function simulate(p: Persona, weapon = false) {
  const c = new Cultivator({ trackGold: true, idPrefix: weapon ? "asw" : "as" });
  setupBasic(c);
  const goldIn = new Map<Realm, number>();
  const plan = tribulationPlan({});
  let immortalFrom: number | null = null;
  let day = 0;
  for (; day < MAX_YEARS * 364; day++) {
    if (weapon) {
      repairIfDue(c, c.s, "weapon", c.at(day, 5));
      buyAndWear(c, "weapon", c.at(day, 5));
    }
    const realm = c.s.main.realm;
    const before = c.goldEarned;
    routineDay(c, { income: p.income }, day);
    plan(c, day);
    goldIn.set(realm, (goldIn.get(realm) ?? 0) + c.goldEarned - before);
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
      days: span,
      goldPerDay: span !== null && span > 0 ? (goldIn.get(realm) ?? 0) / span : null,
    };
  });
  return { label: p.label, rows, end: s.main.realm, years: day / 364, tally: immortalTally(s), weaponWorn: wornItem(s, "weapon")?.realm ?? null };
}

const f1 = (n: number | null) => (n === null || !Number.isFinite(n) ? "—" : n.toFixed(1));
const f0 = (n: number | null) => (n === null || !Number.isFinite(n) ? "—" : n.toFixed(0));

export function runAscentScenarios(outDir: string): void {
  const header = [
    "persona",
    "realm",
    "entered (year)",
    "years there",
    "completed",
    "months per tribulation",
    "completion cost (Qi)",
    "mean wait for completion Qi (days)",
    "Qi sets the pace",
    "with weapons: entered (year)",
    "with weapons: years there",
    "with weapons: mean wait (days)",
    "days saved by the weapon",
    "gold/day there",
    "shop weapon (bonus, gold, days of income)",
    "shop armor (gold, days)",
    "robe (gold, days)",
  ];
  const rows: string[][] = [];
  const flags: string[] = [];
  const summaries: string[] = [];
  const checks: string[] = [];
  let byAchievement = true;
  for (const p of PERSONAS) {
    const r = simulate(p);
    const w = simulate(p, true);
    r.rows.forEach((x, i) => {
      const wx = w.rows[i]!;
      const g = x.realm as GearRealm;
      const d = (gold: number) => f1(x.goldPerDay ? gold / x.goldPerDay : null);
      const saved = x.days !== null && wx.days !== null && x.years !== null && wx.years !== null ? x.days - wx.days : null;
      rows.push([
        r.label,
        x.realm,
        f1(x.enteredYear),
        f1(x.years),
        String(x.completed),
        f1(x.monthsPerTribulation),
        String(completionCost(x.realm)),
        f1(x.meanQiWaitDays),
        x.qiPaced ? "yes" : "",
        f1(wx.enteredYear),
        f1(wx.years),
        f1(wx.meanQiWaitDays),
        f0(saved),
        f1(x.goldPerDay),
        `+${Math.round(RULES_V1.gear.weapon.shop[g] * 100)}%, ${shopPrice("weapon", g)}, ${d(shopPrice("weapon", g))} d`,
        `${shopPrice("armor", g)}, ${d(shopPrice("armor", g))} d`,
        `${shopPrice("armor", g, RULES_V1, "robe")}, ${d(shopPrice("armor", g, RULES_V1, "robe"))} d`,
      ]);
      if (r.label === "honest studier" && REALMS.indexOf(x.realm) >= REALMS.indexOf("spirit_realm"))
      {
        const under = wx.meanQiWaitDays !== null && wx.meanQiWaitDays < QI_PACED_DAYS;
        if (!under) byAchievement = false;
        checks.push(`${x.realm} ${f1(wx.meanQiWaitDays)}${under ? "" : " (a month or more)"}`);
      }
      if (x.qiPaced) flags.push(`${r.label}: ${x.realm} (claims waited ${f1(x.meanQiWaitDays)} days for Qi)`);
    });
    summaries.push(`${r.label}: ends in ${r.end} after ${r.years.toFixed(1)} years${r.end === "immortal" ? `, Immortal tally ${r.tally}` : ""}; buying weapons, ${w.end} after ${w.years.toFixed(1)} years${w.end === "immortal" ? `, tally ${w.tally}` : ""} (last weapon worn: ${w.weaponWorn ?? "none"})`);
  }
  console.log(`\nThe climb through Immortal (honest plan; up to ${MAX_YEARS} years, ${IMMORTAL_YEARS} more in Immortal)\n`);
  console.log(header.join("\t"));
  for (const r of rows) console.log(r.join("\t"));
  for (const x of summaries) console.log(x);
  console.log(`The honest studier with weapons waits under a month for completion Qi from Spirit Realm up (ruling 212)	${byAchievement ? "PASS" : "FAIL"}	${checks.join(", ")}`);
  console.log(flags.length === 0 ? "No realm is paced by Qi." : `Qi, not achievement, sets the pace (ruling 169) in:\n  ${flags.join("\n  ")}`);
  writeFileSync(join(outDir, "ascent.csv"), [header.join(","), ...rows.map((r) => r.map((x) => `"${x}"`).join(","))].join("\n"));
}
