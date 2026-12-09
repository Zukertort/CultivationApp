// Web smoke test: loads the app in headless Chromium with a fresh profile,
// reloads it, and opens a second tab, failing on any uncaught error (or a
// console error) in the first tab. The second tab must show the readable
// "open in another tab" message, never crash. Then, in the second tab, a
// journey end to end (ruling 188): the oath, the interview, Settings, the log
// export (a dated debug bundle) and "Start a new journey" back to the oath.
//
//   node scripts/web-smoke.mjs <url> [--reloads N] [--headed]
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const url = process.argv[2];
if (!url) {
  console.error("Usage: node scripts/web-smoke.mjs <url> [--reloads N]");
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const reloads = Number(arg("--reloads", "3"));
const headed = process.argv.includes("--headed");

/** Text the app shows once it has opened its database: the oath screen (fresh profile) or a tab bar. */
const READY = /Before the path opens, swear it|Tasks|Realm/;
/** The message a second tab must show instead of crashing. */
const OTHER_TAB = /open in another tab/i;
/** Console noise that isn't an app error. */
const IGNORED = [/Download the React DevTools/, /favicon/i];

const profile = mkdtempSync(join(tmpdir(), "cultivation-web-smoke-"));
const failures = [];
const context = await chromium.launchPersistentContext(profile, { headless: !headed, acceptDownloads: true });

/** Oath, interview, Settings, export, new journey; returns what failed. */
async function journey(page) {
  const OATH = "I will not fake my achievements and I will cultivate with all my heart.";
  const type = async (nth, text) => {
    await page.locator("input, textarea").nth(nth).click();
    await page.keyboard.type(text);
  };
  try {
    await page.getByText("Before the path opens").waitFor({ timeout: 30_000 });
    await type(0, "Smoke");
    await type(1, OATH);
    await page.getByRole("button", { name: "I swear it" }).click();
    await page.getByText("QI CONDENSATION").waitFor({ timeout: 30_000 });
    await type(0, "math");
    await page.getByRole("button", { name: "Answer" }).click();
    await page.getByRole("button", { name: "Decide later" }).click();
    await page.getByText("Settings", { exact: true }).first().click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export the log" }).click()]);
    const bundle = JSON.parse(readFileSync(await download.path(), "utf8"));
    if (!/^cultivation-log-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename())) return [`journey: export named ${download.suggestedFilename()}`];
    if (bundle.format !== "cultivation-log" || bundle.events.length !== bundle.eventCount || bundle.eventCount < 2) return ["journey: the export isn't a full debug bundle"];
    await page.getByRole("button", { name: "Start a new journey…" }).click();
    // Before an export the buttons keep their plain text; after "Export the log first" they change (ruling 238).
    if (!(await page.getByRole("button", { name: "Continue without exporting" }).isVisible())) return ["journey: no \"Continue without exporting\" before an export"];
    await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export the log first" }).click()]);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const del = page.getByRole("button", { name: "Delete my past and start a new journey" });
    if (await del.isEnabled()) return ["journey: delete enabled before NEW JOURNEY was typed"];
    await page.locator("input, textarea").last().fill("NEW JOURNEY");
    await del.click();
    await page.getByText("Before the path opens").waitFor({ timeout: 15_000 });
    await page.reload();
    await page.getByText("Before the path opens").waitFor({ timeout: 30_000 });
    return [];
  } catch (e) {
    return [`journey: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`];
  }
}
try {
  const watch = (page, label) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(`${label}: uncaught ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !IGNORED.some((r) => r.test(m.text()))) errors.push(`${label}: console error ${m.text()}`);
    });
    return errors;
  };
  const ready = async (page, label, pattern = READY) => {
    try {
      await page.getByText(pattern).first().waitFor({ timeout: 60_000 });
    } catch {
      failures.push(`${label}: never showed ${pattern} (body: ${(await page.locator("body").innerText()).slice(0, 300)})`);
    }
  };

  const page = context.pages()[0] ?? (await context.newPage());
  const errors = watch(page, "tab 1");
  await page.goto(url);
  await ready(page, "fresh load");
  for (let i = 1; i <= reloads; i++) {
    await page.reload();
    await ready(page, `reload ${i}`);
  }
  failures.push(...errors);

  // A second tab: the first holds the database, so it must say so, not crash.
  const second = await context.newPage();
  const secondErrors = watch(second, "tab 2");
  await second.goto(url);
  await ready(second, "second tab", OTHER_TAB);
  failures.push(...secondErrors.filter((e) => e.includes("uncaught")));

  // Closing the first tab frees the database: a reload of the second opens it.
  await page.close();
  await second.reload();
  await ready(second, "second tab after the first closed");
  failures.push(...(await journey(second)));
  failures.push(...secondErrors.filter((e) => e.includes("uncaught")));
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}

const unique = [...new Set(failures)];
if (unique.length > 0) {
  console.error(`web smoke: ${unique.length} problem(s)\n${unique.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log(`web smoke: fresh load, ${reloads} reloads and a second tab, a journey through export and a new journey, no uncaught errors`);
