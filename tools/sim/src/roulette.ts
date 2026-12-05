/**
 * Roulette income (MVP item 6). Shop prices are set in days of
 * physical-practice income (ruling 159: gym five times a week, no spins).
 * A Lion trainer who spins every golden ticket earns far more gold, almost
 * all from the roulette's gold prize. This report measures gold income per
 * year for physical practice and for the trainers, across roulette gold
 * prizes, and finds the largest prize at which the reference trainer
 * (physical practice spinning its own tickets) earns at most `TARGET` times
 * physical practice without spinning (ruling 198). Only the gold prize
 * changes; every prize's odds stay (ruling 176's legendary cap pays the same
 * gold prize). The cap trainer (2 routines every day) is reported, not
 * targeted: its training alone earns more than `TARGET` times.
 *
 * Output: a summary on stdout and CSV in tools/sim/out/.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { RULES_V1, rouletteOutcome, rouletteSlot, type RulesConfig } from "@cultivation/rules";
import { Cultivator, rng, routineDay, setupBasic, study, tribulationPlan } from "@cultivation/scenarios";

const YEARS = 4;
const DAYS = YEARS * 364;
/** The reference trainer may earn at most this many times physical practice's gold (ruling 198, default to review). */
export const TARGET = 1.5;

interface Trainer {
  key: string;
  label: string;
  gym: readonly number[];
  /** A second routine on gym days (the cap is 2 a day). */
  twice?: boolean;
  spins: boolean;
}

const PHYSICAL: Trainer = { key: "physical", label: "physical practice: gym 5x a week, no spins (the price unit)", gym: [0, 1, 2, 3, 4], spins: false };
/** The trainer the gold prize is set against (ruling 198). */
const REFERENCE = "physical-spins";
const TRAINERS: Trainer[] = [
  { key: "lion4", label: "Lion trainer: gym 4x a week, spins every ticket", gym: [0, 1, 3, 5], spins: true },
  { key: "physical-spins", label: "physical practice spinning its tickets: gym 5x a week", gym: [0, 1, 2, 3, 4], spins: true },
  { key: "max", label: "heaviest trainer: 2 routines every day (the cap), spins every ticket", gym: [0, 1, 2, 3, 4, 5, 6], twice: true, spins: true },
];

function withGoldPrize(goldPrize: number): RulesConfig {
  return { ...RULES_V1, roulette: { ...RULES_V1.roulette, goldPrize } };
}

/** Gold income per year, spins per year and the roulette's share of the gold. */
function run(t: Trainer, rules: RulesConfig) {
  const c = new Cultivator({ rollAll: true, trackGold: true, idPrefix: `rt-${t.key}`, seed: 41, rules });
  const roll = rng(97);
  setupBasic(c);
  const plan = tribulationPlan({});
  let spins = 0;
  let rouletteGold = 0;
  for (let day = 0; day < DAYS; day++) {
    routineDay(c, { income: study, gym: t.gym }, day);
    if (t.twice && t.gym.includes(day % 7)) {
      const v = Math.floor(day / 28) + 1;
      c.now("BodyActivityLogged", c.at(day, 7), { activityId: `gym-${v}` });
    }
    plan(c, day);
    if (!t.spins) continue;
    for (let guard = 0; guard < 10 && c.s.goldenTickets > 0; guard++) {
      const u = roll();
      const slot = rouletteSlot(u, rules);
      const before = c.s.gold;
      if (!c.now("RouletteSpun", c.at(day, 23.5), { prize: rouletteOutcome(u, rules), ...(slot ? { slot } : {}) })) break;
      spins++;
      rouletteGold += Math.max(0, c.s.gold - before);
    }
  }
  return { goldPerYear: c.goldEarned / YEARS, spinsPerYear: spins / YEARS, rouletteGoldPerYear: rouletteGold / YEARS, tier: c.s.companion.tier };
}

const f0 = (n: number) => n.toFixed(0);
const f2 = (n: number) => n.toFixed(2);

export function runRouletteScenarios(outDir: string): void {
  const physical = run(PHYSICAL, RULES_V1).goldPerYear;
  const prizes = [...new Set([100, 20, 15, 12, 10, 9, RULES_V1.roulette.goldPrize, 8, 7, 6, 5])].sort((a, b) => b - a);
  const noSpin = Object.fromEntries(TRAINERS.map((t) => [t.key, run({ ...t, spins: false }, RULES_V1).goldPerYear]));
  const rows: string[][] = [];
  let pick: number | null = null;
  for (const prize of prizes) {
    const rules = withGoldPrize(prize);
    const results = TRAINERS.map((t) => ({ t, r: run(t, rules) }));
    const ref = results.find((x) => x.t.key === REFERENCE)!.r.goldPerYear;
    if (pick === null && ref <= TARGET * physical) pick = prize;
    for (const { t, r } of results) {
      rows.push([String(prize), t.label, f0(r.goldPerYear), f2(r.goldPerYear / physical), f0(r.spinsPerYear), f0(r.rouletteGoldPerYear), `${f0((100 * r.rouletteGoldPerYear) / r.goldPerYear)}%`, r.tier]);
    }
  }
  const header = ["gold prize", "persona", "gold/yr", "x physical", "spins/yr", "roulette gold/yr", "roulette share", "final tier"];
  console.log(`\nRoulette income (${YEARS} years; physical practice earns ${f0(physical)} gold a year without spinning; target: physical practice spinning its tickets at most ${TARGET}x)\n`);
  console.log(header.join("\t"));
  for (const r of rows) console.log(r.join("\t"));
  console.log(pick === null ? `No prize in the sweep meets ${TARGET}x.` : `Largest gold prize keeping the reference trainer at ${TARGET}x or less: ${pick} (the config has ${RULES_V1.roulette.goldPrize}).`);
  console.log(`Without spinning: ${TRAINERS.map((t) => `${t.key} ${f0(noSpin[t.key]!)} (${f2(noSpin[t.key]! / physical)}x)`).join(", ")}.`);
  writeFileSync(join(outDir, "roulette.csv"), [header.join(","), ...rows.map((r) => r.map((x) => `"${x}"`).join(","))].join("\n"));
}
