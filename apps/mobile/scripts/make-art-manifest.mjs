// Writes src/features/avatar/art-manifest.ts: one static require per image in
// the repository's assets/images/ whose name is in ART_NAMES (ruling 213).
// Metro bundles only what is required by a literal path, so after adding,
// renaming or removing art, run:
//
//   node apps/mobile/scripts/make-art-manifest.mjs
//
// Unknown file names are listed and left out, so a typo shows up here instead
// of as missing art.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(app, "..", "..", "assets", "images");
const artTs = readFileSync(join(app, "src", "features", "avatar", "art.ts"), "utf8");
const names = new Set([...artTs.slice(artTs.indexOf("ART_NAMES"), artTs.indexOf("] as const")).matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));

const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".png")) : [];
const known = files.filter((f) => names.has(f.slice(0, -4))).sort();
const unknown = files.filter((f) => !names.has(f.slice(0, -4)));

const lines = [
  "// Written by apps/mobile/scripts/make-art-manifest.mjs from assets/images/: do not edit by hand.",
  ...(known.length ? ["/* eslint-disable @typescript-eslint/no-require-imports */"] : []),
  'import type { ImageSourcePropType } from "react-native";',
  "",
  "export const ART_FILES: Record<string, ImageSourcePropType> = {",
  ...known.map((f) => `  ${f.slice(0, -4)}: require("../../../../../assets/images/${f}"),`),
  "};",
  "",
];
writeFileSync(join(app, "src", "features", "avatar", "art-manifest.ts"), lines.join("\n"));
console.log(`art manifest: ${known.length} of ${names.size} images${known.length ? `: ${known.join(", ")}` : ""}`);
if (unknown.length) console.log(`not in ART_NAMES, left out: ${unknown.join(", ")}`);
const missing = [...names].filter((n) => !known.includes(`${n}.png`));
if (missing.length && known.length) console.log(`still missing (drawn in code): ${missing.join(", ")}`);
