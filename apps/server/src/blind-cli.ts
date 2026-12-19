/**
 * One week, every finalist, blind (rulings 273, 289, 297).
 *
 *   pnpm blind <log.json | --scenario core-mid>
 *     [--week 2026-12-07]   the week's Monday; the last finished week by default
 *     [--tone heroic]       pep_talk, heroic or mocking
 *     [--share body,soul]   instead of the log's own toggles
 *     [--only grok-4.7,…]   some of the finalists, by model
 *     [--samples 2]         chapters from each, 1 by default
 *     [--efforts low,medium]  Grok only, in place of --samples: one chapter for each
 *     [--send]              without it nothing is sent: it says what would be
 *
 * The keys come from apps/server/.dev.vars; a finalist without one is left
 * out. Chapters go to apps/server/out/blind/<run>/A.md, B.md…, and who wrote
 * which to apps/server/out/blind-keys/<run>.json: read that one last.
 */
import { randomInt } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Agent, fetch as patientFetch } from "undici";
import { ChapterTone } from "@cultivation/schema";
import { periodKey, weekFromMonday } from "@cultivation/rules";
import { SCENARIOS } from "@cultivation/scenarios";
import { buildRequest, privateTerms, readExport } from "@cultivation/narrative";
import { loadBible } from "./bible.js";
import { NotApproved, runBlind, type Finalist } from "./blind.js";
import { EFFORTS, FINALISTS, type LlmEnv } from "./llm.js";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { values: o, positionals } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  allowPositionals: true,
  options: {
    scenario: { type: "string" },
    week: { type: "string" },
    tone: { type: "string", default: "heroic" },
    share: { type: "string" },
    only: { type: "string" },
    efforts: { type: "string" },
    samples: { type: "string", default: "1" },
    send: { type: "boolean", default: false },
  },
});
const scenario = o.scenario ? (SCENARIOS.find((s) => s.id === o.scenario) ?? fail(`No scenario "${o.scenario}".`)) : null;
const { events, source } = scenario
  ? { events: [...scenario.build({ today: new Date().setHours(0, 0, 0, 0), tzOffsetMinutes: -new Date().getTimezoneOffset(), userId: "blind" })], source: "test" as const }
  : readExport(JSON.parse(readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), positionals[0] ?? fail("Give an exported log or --scenario <id>.")), "utf8")));
const created = events.find((e) => e.type === "CultivatorCreated");
if (created?.type !== "CultivatorCreated") fail("The log has no cultivator.");
const week = o.week ? (weekFromMonday(o.week) ?? fail("--week is a Monday, YYYY-MM-DD.")) : periodKey("week", Date.now(), created.tzOffsetMinutes) - 1;
const shares = o.share?.split(",").map((x) => x.trim()).filter(Boolean);
for (const s of shares ?? []) if (!["main", "body", "soul"].includes(s)) fail(`--share takes main, body and soul, not "${s}".`);
const { request } = buildRequest({
  events,
  week,
  source,
  tone: ChapterTone.safeParse(o.tone).data ?? fail("--tone is pep_talk, heroic or mocking."),
  ...(shares ? { sharing: { body: shares.includes("body"), soul: shares.includes("soul") } } : {}),
});

const samples = Number(o.samples);
if (![1, 2, 3].includes(samples)) fail("--samples is 1, 2 or 3.");
const efforts = o.efforts?.split(",").map((x) => EFFORTS.find((e) => e === x.trim()) ?? fail(`--efforts takes ${EFFORTS.join(", ")}.`));
const only = o.only?.split(",").map((x) => x.trim());
for (const m of only ?? []) if (!FINALISTS.some((f) => f.model === m)) fail(`No finalist "${m}". Known: ${FINALISTS.map((f) => f.model).join(", ")}`);
const asked = FINALISTS.filter((f) => !only || only.includes(f.model));
const keys: LlmEnv = Object.fromEntries(FINALISTS.flatMap((f) => (process.env[f.key] ? [[f.key, process.env[f.key]]] : [])));
const ready = asked.filter((f) => keys[f.key]);
if (efforts && asked.some((f) => f.provider !== "xai")) fail("--efforts is Grok's: add --only grok-4.7.");
const shared = ["main", ...(request.shared.body ? ["body"] : []), ...(request.shared.soul ? ["soul"] : [])].join(", ");
console.log(`${source === "test" ? "Test" : "REAL"} log, week of ${request.week}, ${request.facts.length} facts, shared: ${shared}.`);
for (const f of asked) console.log(`  ${f.name}: ${keys[f.key] ? "ready" : `left out, no ${f.key} in apps/server/.dev.vars`}`);
if (!o.send) {
  console.log("Nothing was sent. Add --send to have them write it.");
  process.exit(0);
}
if (ready.length === 0) fail("Nobody to ask.");

const bible = await loadBible(readFileSync(new URL("../../../assets/lore/lore-bible.md", import.meta.url), "utf8"));
const writers: Finalist[] = ready.flatMap((f) => (efforts ? efforts.map((effort) => ({ ...f, effort })) : Array.from({ length: samples }, () => f)));
/** Node's own fetch gives up after 300 seconds without an answer, before the server does. */
const patient = new Agent({ headersTimeout: 0, bodyTimeout: 0 });
/** What a provider says of its own retention, where it says it (Grok's header). */
const retention = new Set<string>();
const fetcher: typeof fetch = async (...a) => {
  const res = (await patientFetch(a[0] as string, { ...(a[1] as object), dispatcher: patient })) as unknown as Response;
  const zdr = res.headers.get("x-zero-data-retention");
  if (zdr !== null) retention.add(`Zero Data Retention: ${zdr === "true" ? "on" : "off, kept for the standard 30 days"}.`);
  return res;
};
try {
  const { chapters, key } = await runBlind({ request, terms: privateTerms(events), finalists: writers, keys, bible, fetcher, roll: (n) => randomInt(n) });
  const run = `${request.week}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;
  const out = new URL("../out/", import.meta.url);
  const dir = new URL(`blind/${run}/`, out);
  mkdirSync(dir, { recursive: true });
  mkdirSync(new URL("blind-keys/", out), { recursive: true });
  for (const c of chapters) writeFileSync(new URL(`${c.label}.md`, dir), c.text);
  const keyFile = new URL(`blind-keys/${run}.json`, out);
  writeFileSync(keyFile, JSON.stringify({ week: request.week, tone: request.tone, source, bibleHash: bible.hash, finalists: key }, null, 2));
  console.log(`\n${chapters.length} of ${writers.length} chapters written: ${fileURLToPath(dir)}\nWho wrote which, what went wrong and what it cost, to read last: ${fileURLToPath(keyFile)}`);
  for (const r of retention) console.log(r);
} catch (e) {
  fail(e instanceof NotApproved ? e.message : "The blind test failed.");
}
