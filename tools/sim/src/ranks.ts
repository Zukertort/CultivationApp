/**
 * Rank-up rewards (ruling 253). Each new rank recorded in a skill pays gold, at most one paid rank-up per skill per
 * 7 rolling days and at most 10 ranks a skill. The amount is set in days of physical-practice income (ruling 159:
 * gym five times a week, the price unit). This report measures physical practice's gold a day, then for candidate
 * amounts (in days of that income) the gold a year of:
 *
 * - an honest trainer: physical practice plus one skill (BJJ) ranking up every 90 days;
 * - the rank farmer: physical practice plus `FARMER_SKILLS` skills of 10 ranks each, each recording its next rank
 *   every 7 days (the fastest that pays), the most a skill can pay.
 *
 * The amount is the largest whole number of days at which the rank farmer's first year earns at most `TARGET` times
 * physical practice (the roulette's target, ruling 198): with the cap, a skill pays at most 10 rank-ups ever, so
 * the farmer's extra gold stops once its skills are maxed, and more skills only buy a bounded sum each.
 *
 * Output: a summary on stdout and CSV in tools/sim/out/.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { RULES_V1, type RulesConfig } from "@cultivation/rules";
import { Cultivator, routineDay, setupBasic, study, tribulationPlan } from "@cultivation/scenarios";

const DAYS = 364;
/** The rank farmer may earn at most this many times physical practice's gold in a year (ruling 198's target). */
export const TARGET = 1.5;
export const FARMER_SKILLS = 10;
const GYM = [0, 1, 2, 3, 4];
const CANDIDATE_DAYS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];

interface Plan {
  key: string;
  label: string;
  skills: number;
  /** Days between rank-ups of one skill. */
  every: number;
}

const PHYSICAL: Plan = { key: "physical", label: "physical practice: gym 5x a week (the price unit)", skills: 0, every: 0 };
const PLANS: Plan[] = [
  { key: "honest", label: "honest trainer: physical practice + one skill ranking up every 90 days", skills: 1, every: 90 },
  { key: "farmer", label: `rank farmer: physical practice + ${FARMER_SKILLS} skills of 10 ranks, a rank every 7 days each`, skills: FARMER_SKILLS, every: 7 },
];

function withRankUpGold(gold: number): RulesConfig {
  // From day 0: the simulator's calendar starts before the rule's date.
  return { ...RULES_V1, skills: { ...RULES_V1.skills, rankUpGold: gold, rulesFrom: 0 } };
}

/** Gold a year, rank-ups paid and the gold they paid. */
function run(p: Plan, rules: RulesConfig) {
  const c = new Cultivator({ rollAll: true, trackGold: true, idPrefix: `rk-${p.key}`, seed: 43, rules });
  setupBasic(c);
  const plan = tribulationPlan({});
  // Skills start after the rule's date so its limits apply; the run starts there too.
  for (let k = 0; k < p.skills; k++) {
    const ranks = Array.from({ length: rules.skills.maxRanks }, (_, i) => `rank ${i + 1}`);
    c.ev("SkillDefined", c.at(0, 9), { skillId: `sk${k}`, name: `Skill ${k}`, ranks });
  }
  let paid = 0;
  let rankGold = 0;
  for (let day = 0; day < DAYS; day++) {
    routineDay(c, { income: study, gym: GYM }, day);
    plan(c, day);
    if (p.skills === 0 || day === 0 || day % p.every !== 0) continue;
    for (let k = 0; k < p.skills; k++) {
      const sk = c.s.skills[`sk${k}`]!;
      const next = (sk.rank ?? -1) + 1;
      if (next >= sk.ranks.length) continue;
      const before = c.s.gold;
      const last = sk.rankPaidAt;
      if (!c.now("SkillRankAchieved", c.at(day, 23.95), { skillId: `sk${k}`, rankIndex: next })) continue;
      if (c.s.skills[`sk${k}`]!.rankPaidAt !== last) {
        paid++;
        rankGold += Math.max(0, c.s.gold - before);
      }
    }
  }
  return { goldPerYear: c.goldEarned * (364 / DAYS), paid, rankGold };
}

const f0 = (n: number) => n.toFixed(0);
const f2 = (n: number) => n.toFixed(2);

export function runRankScenarios(outDir: string): void {
  const physical = run(PHYSICAL, withRankUpGold(0)).goldPerYear;
  const perDay = physical / 364;
  console.log(`\nRank-up rewards (ruling 253): physical practice earns ${f0(physical)} gold a year (${f2(perDay)} a day).`);
  const rows = ["days,gold,plan,gold_per_year,ratio,rank_ups_paid,rank_gold"];
  let best: { days: number; gold: number } | null = null;
  for (const days of CANDIDATE_DAYS) {
    const gold = Math.round(days * perDay);
    const rules = withRankUpGold(gold);
    const results = PLANS.map((p) => ({ p, r: run(p, rules) }));
    const line = results.map(({ p, r }) => `${p.key} ${f0(r.goldPerYear)} (${f2(r.goldPerYear / physical)}x, ${r.paid} paid)`).join(", ");
    console.log(`  ${days} days = ${gold} gold: ${line}`);
    for (const { p, r } of results) rows.push(`${days},${gold},${p.key},${f0(r.goldPerYear)},${f2(r.goldPerYear / physical)},${r.paid},${f0(r.rankGold)}`);
    const farmer = results.find(({ p }) => p.key === "farmer")!.r.goldPerYear;
    if (farmer <= TARGET * physical) best = { days, gold };
  }
  for (const p of PLANS) console.log(`  ${p.key}: ${p.label}`);
  console.log(
    best
      ? `  Largest amount with the rank farmer at most ${TARGET}x physical practice: ${best.days} days (${best.gold} gold). Configured: ${RULES_V1.skills.rankUpGold} gold.`
      : `  Even ${CANDIDATE_DAYS[0]} days puts the rank farmer above ${TARGET}x.`,
  );
  writeFileSync(join(outDir, "ranks.csv"), rows.join("\n") + "\n");
}
