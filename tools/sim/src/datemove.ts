/**
 * Date-move fee (ruling 221). Moving a task's or quest's date costs a share
 * of the item's base gold, free within the first hour. The designer's bar:
 * low enough to beat faking or failing, above zero so postponing isn't free.
 *
 * Three personas do the same work, a mid session task every day due in two
 * days and a hard day task every week due in four, and each runs late on
 * every task:
 * - the faker completes it on time anyway (claims what isn't done yet),
 * - the mover pays to move the date two days and completes it then,
 * - the failer lets it expire and buys the one extension.
 * The fee share is the largest in the sweep at which the mover keeps at least
 * `HONEST_SHARE` of the faker's gold and earns more than the failer. A
 * chronic postponer, who moves one task every five days and never does it,
 * shows the cost of postponing and the integrity flags.
 *
 * Output: a summary on stdout and CSV in tools/sim/out/.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { OATH_TEXT, type Difficulty, type Effort, type GameEvent } from "@cultivation/schema";
import { DAY, RULES_V1, applyEvent, advanceTo, goldForPoints, initialState, workPoints, type CultivatorState, type RulesConfig } from "@cultivation/rules";

const T0 = Date.UTC(2026, 10, 2, 3); // Monday 00:00 in Buenos Aires
const H = 60 * 60 * 1000;
const DAYS = 364;
/** The mover keeps at least this share of the faker's gold (default, to review). */
export const HONEST_SHARE = 0.9;
const SHARES = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3];

type Persona = "faker" | "mover" | "failer";

let seq = 0;
const mk = (type: GameEvent["type"], at: number, rest: object): GameEvent => ({ id: `dm${++seq}`, userId: "sim", at, type, ...rest }) as GameEvent;
const endOfDay = (day: number) => T0 + day * DAY + 23 * H + 59 * 60 * 1000;

function withShare(share: number): RulesConfig {
  return { ...RULES_V1, main: { ...RULES_V1.main, dateMove: { ...RULES_V1.main.dateMove, goldShare: share } } };
}

interface Result {
  gold: number;
  fees: number;
  extensions: number;
  flags: number;
}

function apply(s: CultivatorState, e: GameEvent, rules: RulesConfig): CultivatorState {
  return applyEvent(advanceTo(s, e.at, rules), e, rules);
}

/** One year of late work, handled the persona's way. */
function run(persona: Persona, rules: RulesConfig): Result {
  let s = applyEvent(initialState(), mk("CultivatorCreated", T0, { name: persona, tzOffsetMinutes: -180, oath: OATH_TEXT }), rules);
  // The same starting purse for all, so the first fee or extension can be paid; the result counts earnings less costs.
  s = { ...s, gold: 100 };
  const plan: GameEvent[] = [];
  const task = (day: number, name: string, difficulty: Difficulty, effort: Effort, dueIn: number) => {
    const taskId = `${name}-${day}`;
    plan.push(mk("MainTaskDefined", T0 + day * DAY + 8 * H, { taskId, name: `${name} ${day}`, difficulty, effort, schedule: { kind: "once", deadline: endOfDay(day + dueIn) } }));
    if (persona === "faker") plan.push(mk("MainTaskCompleted", T0 + (day + dueIn) * DAY + 20 * H, { taskId }));
    if (persona === "mover") {
      plan.push(mk("MainDateMoved", T0 + (day + dueIn) * DAY + 18 * H, { item: "task", itemId: taskId, deadline: endOfDay(day + dueIn + 2) }));
      plan.push(mk("MainTaskCompleted", T0 + (day + dueIn + 2) * DAY + 20 * H, { taskId }));
    }
    if (persona === "failer") {
      plan.push(mk("MainItemExtended", T0 + (day + dueIn + 1) * DAY + 9 * H, { item: "task", itemId: taskId, until: endOfDay(day + dueIn + 2) }));
      plan.push(mk("MainTaskCompleted", T0 + (day + dueIn + 2) * DAY + 20 * H, { taskId }));
    }
  };
  for (let d = 0; d < DAYS; d++) {
    task(d, "Study", "mid", "session", 2);
    if (d % 7 === 0) task(d, "Project day", "hard", "day", 4);
  }
  plan.sort((a, b) => a.at - b.at);
  let fees = 0;
  let extensions = 0;
  for (const e of plan) {
    const before = s.gold;
    s = apply(s, e, rules);
    if (e.type === "MainDateMoved") fees += before - s.gold;
    if (e.type === "MainItemExtended") extensions += before - s.gold;
  }
  s = advanceTo(s, T0 + (DAYS + 8) * DAY, rules);
  return { gold: s.main.earned.gold - fees - extensions, fees, extensions, flags: s.main.flags.filter((f) => f.code === "date_churn").length };
}

/** A task moved every five days for a year and never done: what postponing costs. */
function postponer(rules: RulesConfig): { fees: number; moves: number; flags: number } {
  let s = applyEvent(initialState(), mk("CultivatorCreated", T0, { name: "postponer", tzOffsetMinutes: -180, oath: OATH_TEXT }), rules);
  s = { ...s, gold: 1_000 };
  s = apply(s, mk("MainTaskDefined", T0 + 8 * H, { taskId: "p", name: "Tax return", difficulty: "hard", effort: "day", schedule: { kind: "once", deadline: endOfDay(5) } }), rules);
  let moves = 0;
  for (let d = 5; d + 5 < DAYS; d += 5) {
    s = apply(s, mk("MainDateMoved", T0 + d * DAY + 18 * H, { item: "task", itemId: "p", deadline: endOfDay(d + 5) }), rules);
    moves += 1;
  }
  return { fees: 1_000 - s.gold, moves, flags: s.main.flags.filter((f) => f.code === "date_churn").length };
}

const f1 = (x: number) => x.toFixed(1);
const f2 = (x: number) => x.toFixed(2);

export function runDateMoveScenarios(outDir: string): void {
  const header = ["gold share", "faker gold/yr", "mover gold/yr", "mover fees/yr", "mover / faker", "failer gold/yr", "failer extensions/yr", "postponer fees/yr", "postponer moves", "postponer churn flags"];
  const rows: string[][] = [];
  let pick: number | null = null;
  const faker = run("faker", RULES_V1);
  const failer = run("failer", RULES_V1);
  for (const share of SHARES) {
    const rules = withShare(share);
    const mover = run("mover", rules);
    const p = postponer(rules);
    const ratio = mover.gold / faker.gold;
    if (ratio >= HONEST_SHARE && mover.gold > failer.gold && mover.fees > 0) pick = share;
    rows.push([String(share), f1(faker.gold), f1(mover.gold), f1(mover.fees), f2(ratio), f1(failer.gold), f1(failer.extensions), f1(p.fees), String(p.moves), String(p.flags)]);
  }
  console.log(`\nDate moves (ruling 221): one year of late work, a mid session task a day and a hard day task a week; the fee is a share of the item's base gold, free in the first hour`);
  console.log(header.join("\t"));
  for (const r of rows) console.log(r.join("\t"));
  const table = (["trivial", "easy", "mid", "hard", "deadly"] as Difficulty[]).flatMap((d) =>
    (["quick", "session", "day", "project"] as Effort[]).map((e) => {
      const gold = goldForPoints(workPoints(d, e));
      return `${d} ${e}: pays ${f2(gold)}, extension ${f2(Math.max(RULES_V1.main.extension.minPrice, gold))}, move ${f2(gold * RULES_V1.main.dateMove.goldShare)}`;
    }),
  );
  console.log(`Fees at the config's share (${RULES_V1.main.dateMove.goldShare}), base gold before bonuses: ${table.join("; ")}`);
  console.log(
    pick === null
      ? `No share in the sweep keeps the mover at ${HONEST_SHARE} of the faker's gold and above the failer.`
      : `Largest share keeping the mover at ${HONEST_SHARE} of the faker's gold or more and above the failer: ${pick} (the config has ${RULES_V1.main.dateMove.goldShare}).`,
  );
  writeFileSync(join(outDir, "datemove.csv"), [header.join(","), ...rows.map((r) => r.join(","))].join("\n"));
}
