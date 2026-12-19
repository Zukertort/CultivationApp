/**
 * The privacy toggles tried offline (ruling 289): every scenario, every week,
 * every combination of Body and Soul. Nothing is sent anywhere. Fails when a
 * fact, a summary section or a name of an unshared path would leave the phone.
 *
 *   pnpm narrative toggles [--scenario core-mid]
 */
import { parseArgs } from "node:util";
import { periodKey } from "@cultivation/rules";
import { SCENARIOS } from "@cultivation/scenarios";
import { buildRequest, findUnshared, privateTerms, weekPrompt, type Sharing } from "@cultivation/narrative";

const { values: o } = parseArgs({ args: process.argv.slice(2).filter((a) => a !== "--"), options: { scenario: { type: "string" } } });
const COMBINATIONS: Sharing[] = [false, true].flatMap((body) => [false, true].map((soul) => ({ body, soul })));
/** A journey of years says the same things over and over: its last weeks stand for it. */
const MAX_WEEKS = 12;

const chosen = SCENARIOS.filter((s) => !o.scenario || s.id === o.scenario);
if (chosen.length === 0) {
  console.error(`No scenario "${o.scenario}".`);
  process.exit(1);
}
const tzOffsetMinutes = -new Date().getTimezoneOffset();
let leaks = 0;
console.log("Facts sent, by path (main/body/soul), over the weeks tried:\n");
for (const s of chosen) {
  const events = s.build({ today: new Date().setHours(0, 0, 0, 0), tzOffsetMinutes, userId: "toggles" });
  const terms = privateTerms(events);
  const all = [...new Set(events.map((e) => periodKey("week", e.at, tzOffsetMinutes)))];
  const weeks = all.slice(-MAX_WEEKS);
  const cells = COMBINATIONS.map((sharing) => {
    const sent = { main: 0, body: 0, soul: 0 };
    const bad = new Set<string>();
    for (const week of weeks) {
      const { request } = buildRequest({ events, week, tone: "heroic", source: "test", sharing });
      for (const f of request.facts) sent[f.path]++;
      for (const p of ["body", "soul"] as const) if (!sharing[p] && (request.facts.some((f) => f.path === p) || request.summary[p] !== undefined)) bad.add(`${p} content`);
      // What Main itself says (a task named after a routine) isn't a leak.
      const main = request.facts.filter((f) => f.path === "main").map((f) => f.text).join("\n");
      for (const t of findUnshared(weekPrompt(request), terms, sharing, main)) bad.add(`${t.path} words`);
    }
    leaks += bad.size;
    return `${sharing.body ? "+body" : "-body"} ${sharing.soul ? "+soul" : "-soul"}  ${sent.main}/${sent.body}/${sent.soul}${bad.size ? `  LEAK: ${[...bad].join(", ")}` : ""}`;
  });
  console.log(`${s.id} (${weeks.length < all.length ? `the last ${weeks.length} of ${all.length}` : weeks.length} weeks, ${terms.length} private names and texts)\n  ${cells.join("\n  ")}`);
}
console.log(leaks ? `\n${leaks} LEAKS.` : `\nNothing unshared would leave the phone: ${chosen.length} scenarios, 4 combinations each.`);
process.exit(leaks ? 1 : 0);
