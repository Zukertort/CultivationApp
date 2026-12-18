/**
 * Shows exactly what would leave the phone for one week's chapter (rulings
 * 275, 282). Offline unless --send is given.
 *
 *   pnpm narrative preview <log.json | --scenario core-mid>
 *     [--week 2026-12-07]      the week's Monday; the last finished week by default
 *     [--share body,soul]      instead of the log's own toggles
 *     [--tone heroic]          pep_talk, heroic or mocking
 *     [--prompt]               the full prompt, contract and bible included
 *     [--records <folder>]     earlier *.record.json files; --send adds its own there
 *     [--send <url>]           ask a server for the chapter, check it and print it
 *
 * Whether the log is test or real comes from the export itself; a real one is
 * never sent to a test-only provider.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { ChapterTone, parseEvent, type GameEvent } from "@cultivation/schema";
import { periodKey, weekFromMonday } from "@cultivation/rules";
import { SCENARIOS } from "@cultivation/scenarios";
import { ChapterRecord, buildRequest, chapterFiles, checkAnswer, isCpuLimit, logSource, privateTerms, systemPrompt, weekPrompt } from "@cultivation/narrative";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { values: o, positionals } = parseArgs({
  // pnpm passes the caller's "--" through.
  args: process.argv.slice(2).filter((a) => a !== "--"),
  allowPositionals: true,
  options: {
    scenario: { type: "string" },
    week: { type: "string" },
    share: { type: "string" },
    tone: { type: "string", default: "heroic" },
    prompt: { type: "boolean", default: false },
    records: { type: "string" },
    send: { type: "string" },
  },
});
// Paths are relative to where the command was typed, not to this package.
const path = (p: string) => resolve(process.env.INIT_CWD ?? process.cwd(), p);

function load(): { events: GameEvent[]; source: "test" | "real" } {
  if (o.scenario) {
    const scenario = SCENARIOS.find((s) => s.id === o.scenario) ?? fail(`No scenario "${o.scenario}". Known: ${SCENARIOS.map((s) => s.id).join(", ")}`);
    const tzOffsetMinutes = -new Date().getTimezoneOffset();
    return { events: [...scenario.build({ today: new Date().setHours(0, 0, 0, 0), tzOffsetMinutes, userId: "preview" })], source: "test" };
  }
  const file = JSON.parse(readFileSync(path(positionals[0] ?? fail("Give an exported log or --scenario <id>.")), "utf8")) as { database?: string; events?: unknown[] } | unknown[];
  const list = Array.isArray(file) ? file : (file.events ?? fail("Not a cultivation log."));
  // An export without a database name counts as real.
  return { events: list.map(parseEvent), source: Array.isArray(file) ? "real" : logSource(file.database ?? "") };
}

const { events, source } = load();
const created = events.find((e) => e.type === "CultivatorCreated");
if (created?.type !== "CultivatorCreated") fail("The log has no cultivator.");
const week = o.week ? (weekFromMonday(o.week) ?? fail("--week is a Monday, YYYY-MM-DD.")) : periodKey("week", Date.now(), created.tzOffsetMinutes) - 1;
const shares = o.share?.split(",").map((x) => x.trim()).filter(Boolean);
for (const s of shares ?? []) if (!["main", "body", "soul"].includes(s)) fail(`--share takes main, body and soul, not "${s}".`);
const records = o.records && existsSync(path(o.records))
  ? readdirSync(path(o.records)).filter((f) => f.endsWith(".record.json")).map((f) => ChapterRecord.parse(JSON.parse(readFileSync(join(path(o.records!), f), "utf8"))))
  : [];

const { request } = buildRequest({
  events, week, source, records,
  tone: ChapterTone.safeParse(o.tone).data ?? fail("--tone is pep_talk, heroic or mocking."),
  ...(shares ? { sharing: { body: shares.includes("body"), soul: shares.includes("soul") } } : {}),
});

const system = systemPrompt(readFileSync(new URL("../../../assets/lore/lore-bible.md", import.meta.url), "utf8").replace(/\r\n/g, "\n"));
const user = weekPrompt(request);
const tokens = (t: string) => `about ${Math.ceil(t.length / 4).toLocaleString("en")} tokens`;
console.log(o.prompt ? `${system}\n\n${"=".repeat(80)}\n\n${user}` : user);
console.log(`\n${"=".repeat(80)}\n${source === "test" ? "Test" : "REAL"} log, week of ${request.week}. Leaves the phone: ${tokens(JSON.stringify(request))}. Added by the server (contract and bible): ${tokens(system)}. Estimates at 4 characters a token.`);

if (o.send) {
  const base = o.send.replace(/\/+$/, "");
  const token = process.env.SERVER_TOKEN ?? fail("SERVER_TOKEN isn't set (apps/server/.dev.vars).");
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  /** The body, unless Cloudflare stopped the Worker for its CPU: that goes in a log, status only (ruling 287). */
  const read = async (res: Response): Promise<string> => {
    const body = await res.text();
    if (!isCpuLimit(res.status, body)) return body;
    const out = new URL("../out/", import.meta.url);
    mkdirSync(out, { recursive: true });
    appendFileSync(new URL("cpu-limit.log", out), `${new Date().toISOString()} ${res.status}\n`);
    return fail(`The server hit its CPU limit (${res.status}); noted in tools/narrative/out/cpu-limit.log.`);
  };
  const info = await fetch(`${base}/v1/provider`, { headers });
  const about = await read(info);
  if (!info.ok) fail(`The server answered ${info.status}.`);
  const p = JSON.parse(about) as { provider: string; model: string; testOnly: boolean };
  if (p.testOnly && source !== "test") fail(`Not sent: ${p.provider} is test-only and this is a real log.`);
  console.log(`Asking ${p.provider} (${p.model})...\n`);
  const start = Date.now();
  const res = await fetch(`${base}/v1/chapter`, { method: "POST", headers, body: JSON.stringify(request) });
  const body = await read(res);
  if (!res.ok) fail(`The server answered ${res.status}: ${body.slice(0, 200)}`);
  const out = JSON.parse(body) as { answer: string; usage: object };
  const checked = checkAnswer({ answer: out.answer, request, terms: privateTerms(events) });
  console.log(checked.ok ? `${checked.chapter}\n\n${JSON.stringify(checked.record, null, 1)}` : out.answer);
  console.log(`\n${((Date.now() - start) / 1000).toFixed(1)} s, ${JSON.stringify(out.usage)}`);
  if (!checked.ok) fail(`REFUSED by the phone's check: ${checked.problems.map((x) => `${x.code} (${x.detail})`).join("; ")}`);
  console.log("Passed the phone's check.");
  if (o.records) {
    mkdirSync(path(o.records), { recursive: true });
    const files = chapterFiles(request.week);
    writeFileSync(join(path(o.records), files.chapter), checked.chapter);
    writeFileSync(join(path(o.records), files.record), JSON.stringify(checked.record, null, 2));
  }
}
