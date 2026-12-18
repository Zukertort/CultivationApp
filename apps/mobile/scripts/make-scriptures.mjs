// Bundles the scripture texts offline (rulings 268, 278): writes, from
// assets/lore/scriptures,
//
// - src/features/scriptures/texts.ts: the finished texts;
// - src/features/scriptures/filler-texts.ts: the placeholders (the manifest's
//   `filler: true`), required in development builds only, so a release build
//   hides those scriptures and carries none of their text.
//
// After replacing a file with its real text, delete its `filler` line in the
// manifest and run:
//
//   node apps/mobile/scripts/make-scriptures.mjs
//
// `--check` (run by check:release) writes nothing and fails if the modules
// are out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(app, "..", "..", "assets", "lore", "scriptures");
const LANGUAGE = "en";
const PLACEHOLDER = /placeholder scripture text|text to come/i;
const lf = (s) => s.replace(/\r\n/g, "\n");

/** Every scripture in the manifest with its text (the title heading removed). Throws on a broken or mislabeled file. */
export function readScriptures() {
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  return manifest.scriptures.map((x) => {
    const raw = lf(readFileSync(join(dir, LANGUAGE, x.file), "utf8").replace(/^\uFEFF/, "")).trim();
    const text = raw.replace(/^# .*\n+/, "").trim();
    if (!text) throw new Error(`${x.file} has no text`);
    if (!x.filler && PLACEHOLDER.test(text)) throw new Error(`${x.file} is still a placeholder: keep its "filler": true`);
    return { id: x.id, title: x.title, filler: x.filler === true, text };
  });
}

function source(name, items) {
  return [
    "// Written by apps/mobile/scripts/make-scriptures.mjs from assets/lore/scriptures: do not edit by hand.",
    'import type { ScriptureText } from "./types";',
    "",
    `export const ${name}: readonly ScriptureText[] = [`,
    ...items.map((x) => `  { id: ${JSON.stringify(x.id)}, title: ${JSON.stringify(x.title)}, text: ${JSON.stringify(x.text)} },`),
    "];",
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  const all = readScriptures();
  const out = join(app, "src", "features", "scriptures");
  let stale = false;
  for (const [file, name, items] of [
    ["texts.ts", "TEXTS", all.filter((x) => !x.filler)],
    ["filler-texts.ts", "FILLER_TEXTS", all.filter((x) => x.filler)],
  ]) {
    const want = source(name, items);
    if (check) {
      if (lf(readFileSync(join(out, file), "utf8")) !== want) {
        console.error(`scriptures: ${file} is out of date; run node apps/mobile/scripts/make-scriptures.mjs`);
        stale = true;
      }
    } else writeFileSync(join(out, file), want);
  }
  console.log(`scriptures: ${all.filter((x) => !x.filler).length} finished, ${all.filter((x) => x.filler).length} placeholders (development builds only)`);
  if (stale) process.exit(1);
}
