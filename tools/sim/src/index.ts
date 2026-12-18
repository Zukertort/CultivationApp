/**
 * Economy simulator: the Body food economy here, the Soul scenario in ./soul.ts,
 * the Main path (tasks, quests and tax) in ./main.ts.
 *
 * Food-economy simulator. Runs synthetic cultivators through the real rules
 * engine (no reimplementation) and reports how long each tier takes to reach,
 * whether each tier holds at its target cadence, and what repetition decay
 * does to a cultivator who never varies their routine.
 *
 * Output: a summary on stdout and weekly CSV rows in tools/sim/out/.
 *
 * The sections share nothing, so each runs in its own process, a few at a
 * time, and their output is printed in order. `--section <name>` runs one.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OATH_TEXT, type GameEvent } from "@cultivation/schema";
import { DAY, RULES_V1, TIERS, WEEK, advanceTo, applyEvent, initialState, type CultivatorState, type Tier } from "@cultivation/rules";
import { runSoulScenarios } from "./soul.js";
import { runMainScenarios } from "./main.js";
import { runTribulationScenarios } from "./tribulation.js";
import { runRealmScenarios } from "./realm.js";
import { runClassScenarios } from "./classes.js";
import { runCadenceScenarios } from "./cadence.js";
import { runGearScenarios } from "./gear.js";
import { runShopScenarios } from "./shop.js";
import { runScalingScenarios } from "./scaling.js";
import { runLegendaryScenarios } from "./legendary.js";
import { runSoulCadenceScenarios } from "./soulcadence.js";
import { runRouletteScenarios } from "./roulette.js";
import { runRankScenarios } from "./ranks.js";
import { runDateMoveScenarios } from "./datemove.js";

const T0 = Date.UTC(2026, 10, 2, 3); // Monday 00:00 in Buenos Aires
const TRAINING_HOUR = 19 * 60 * 60 * 1000;
const WEEKS = 52;

/** Training days spread across the week for a given cadence. */
const SCHEDULES: Record<number, number[]> = {
  0: [],
  1: [2],
  2: [1, 4],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 3, 4],
};

type Variety = "levels up" | "never";

interface Run {
  label: string;
  firstReached: Partial<Record<Tier, number>>;
  rows: string[];
  final: CultivatorState;
  demotions: number;
}

let seq = 0;
const mk = (type: GameEvent["type"], at: number, rest: object): GameEvent =>
  ({ id: `s${++seq}`, userId: "sim", at, type, ...rest }) as GameEvent;

/**
 * "levels up": the cultivator defines a new version of the routine every
 * `fullValueWeeks` weeks (e.g. "BJJ" -> "BJJ II" each month), so decay never bites.
 * "never": one routine version forever (the stagnant case decay targets).
 */
function simulate(perWeek: number, variety: Variety, start: Tier = "turtle", weeks = WEEKS): Run {
  let s = applyEvent(initialState(), mk("CultivatorCreated", T0, { name: "sim", tzOffsetMinutes: -180, oath: OATH_TEXT }));
  if (start !== "turtle") {
    s = { ...s, companion: { ...s.companion, tier: start, food: RULES_V1.tiers[start].capacity * RULES_V1.tierStartFraction } };
  }
  let version = 0;
  let definedAt = T0;
  const define = (at: number) => {
    version += 1;
    definedAt = at;
    s = applyEvent(s, mk("BodyActivityDefined", at, { activityId: `routine-${version}`, name: `Routine ${version}`, kind: "routine" }));
  };
  define(T0);

  const firstReached: Partial<Record<Tier, number>> = { [start]: 0 };
  const rows: string[] = [];
  for (let w = 0; w < weeks; w++) {
    for (const d of SCHEDULES[perWeek] ?? []) {
      const at = T0 + w * WEEK + d * DAY + TRAINING_HOUR;
      if (variety === "levels up" && at - definedAt >= RULES_V1.repetition.fullValueWeeks * WEEK) define(at - 1);
      s = applyEvent(s, mk("BodyActivityLogged", at, { activityId: `routine-${version}` }));
      firstReached[s.companion.tier] ??= (at - T0) / WEEK;
    }
    s = advanceTo(s, T0 + (w + 1) * WEEK);
    firstReached[s.companion.tier] ??= w + 1;
    rows.push([w + 1, s.companion.tier, s.companion.food.toFixed(1), s.gold.toFixed(1), s.goldenTickets].join(","));
  }
  return {
    label: `${perWeek}/week ${variety} from ${start}`,
    firstReached,
    rows,
    final: s,
    demotions: s.tierHistory.filter((c) => c.reason === "demoted").length,
  };
}

function fmtWeeks(w: number | undefined): string {
  return w === undefined ? "—" : w.toFixed(1);
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "out");
mkdirSync(outDir, { recursive: true });

function runFoodScenarios(): void {
  // 1. Climb: how long from a new Turtle to each tier.
  console.log(`\nClimb from a new Turtle (weeks to first reach each tier, ${WEEKS}-week horizon)\n`);
  console.log(["cadence", "variety", ...TIERS, "final tier", "demotions", "golden tickets", "gold"].join("\t"));
  for (const variety of ["levels up", "never"] as const) {
    for (const perWeek of [1, 2, 3, 4, 5]) {
      const r = simulate(perWeek, variety);
      writeFileSync(join(outDir, `climb-${perWeek}pw-${variety.replace(" ", "-")}.csv`), ["week,tier,food,gold,golden_tickets", ...r.rows].join("\n"));
      console.log(
        [`${perWeek}/wk`, variety, ...TIERS.map((t) => fmtWeeks(r.firstReached[t])), r.final.companion.tier, r.demotions, r.final.goldenTickets, r.final.gold.toFixed(0)].join("\t"),
      );
    }
  }

  // 2. Maintenance: start each tier at 50% and train at a fixed cadence for 12 weeks.
  console.log(`\nHold test: start at 50% of each tier, 12 weeks, leveling up monthly (tier after 12 weeks)\n`);
  console.log(["start", ...[0, 1, 2, 3, 4].map((k) => `${k}/wk`)].join("\t"));
  for (const tier of TIERS) {
    const cells = [0, 1, 2, 3, 4].map((k) => {
      const r = simulate(k, "levels up", tier, 12);
      const end = r.final.companion.tier;
      const di = TIERS.indexOf(end) - TIERS.indexOf(tier);
      return di === 0 ? "holds" : di > 0 ? `up→${end}` : `down→${end}`;
    });
    console.log([tier, ...cells].join("\t"));
  }
}

const SECTIONS: Record<string, (outDir: string) => void> = {
  food: runFoodScenarios,
  // Heart demons and soul color under different habits.
  soul: runSoulScenarios,
  // Tasks, quests, repetition decay and the procrastination tax.
  main: runMainScenarios,
  // Failure, edit and deletion costs, item rolls, closed-door delay.
  tribulation: runTribulationScenarios,
  // Time through Step 1, Qi waits and failure losses.
  realm: runRealmScenarios,
  classes: runClassScenarios,
  cadence: runCadenceScenarios,
  // Durability, repairs, armor and weapons.
  gear: runGearScenarios,
  shop: runShopScenarios,
  scaling: runScalingScenarios,
  // Per year by source, the cap, the ladder, the goblin and the Unique chance.
  legendary: runLegendaryScenarios,
  // Sessions as quests and new demons after Golden (Roadmap part 5).
  "soul-cadence": runSoulCadenceScenarios,
  // Roulette income against physical practice, across gold prizes (MVP item 6).
  roulette: runRouletteScenarios,
  "date-move": runDateMoveScenarios,
  // Rank-up rewards against physical practice, and the rank farmer (ruling 253).
  ranks: runRankScenarios,
};

/** One section in its own process: what it printed and whether it passed. */
function runApart(name: string): Promise<{ text: string; ok: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "--section", name], { stdio: ["ignore", "pipe", "pipe"] });
    const parts: Buffer[] = [];
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (d: Buffer) => parts.push(d));
    child.on("error", (e) => resolve({ text: String(e), ok: false }));
    child.on("close", (code) => resolve({ text: Buffer.concat(parts).toString("utf8"), ok: code === 0 }));
  });
}

const at = process.argv.indexOf("--section");
if (at > 0) {
  const section = SECTIONS[process.argv[at + 1] ?? ""];
  if (!section) throw new Error(`Sections: ${Object.keys(SECTIONS).join(", ")}`);
  section(outDir);
} else {
  const names = Object.keys(SECTIONS);
  const results = new Map<string, { text: string; ok: boolean }>();
  const waiting = [...names];
  const worker = async () => {
    for (let name = waiting.shift(); name !== undefined; name = waiting.shift()) results.set(name, await runApart(name));
  };
  // Half the machine at most: the gate runs other checks beside this.
  await Promise.all(Array.from({ length: Math.min(8, Math.max(1, availableParallelism() >> 1)) }, worker));
  for (const name of names) process.stdout.write(results.get(name)!.text);
  const failed = names.filter((n) => !results.get(n)!.ok);
  if (failed.length) {
    console.error(`\nFailed: ${failed.join(", ")}`);
    process.exit(1);
  }
  console.log(`\nCSV written to ${outDir}`);
}
