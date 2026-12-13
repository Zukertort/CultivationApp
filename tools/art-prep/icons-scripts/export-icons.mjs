// Exports icon SVGs from tools/art-prep/icons-svg/ as 128 px PNGs in
// assets/images/icons/ (ruling 248), with resvg (no system tools needed):
//
//   pnpm --filter @cultivation/art-prep export-icons [name ...]
//
// With no names it exports the icons drawn in code here: the five pose medals
// and the mastered seal (their sources are written by icons-scripts/medals.py).
// The 12 delivered icons came as PNGs and are left alone unless named.
// Then refresh the app's manifest: node apps/mobile/scripts/make-art-manifest.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "icons-svg");
const out = join(here, "..", "..", "..", "assets", "images", "icons");
const DEFAULT = ["pose_1", "pose_2", "pose_3", "pose_4", "pose_5", "skill_mastered"];
const names = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;

for (const name of names) {
  const svg = readFileSync(join(src, `${name}.svg`), "utf8");
  const png = new Resvg(svg, { fitTo: { mode: "width", value: 128 }, background: "rgba(0,0,0,0)" }).render().asPng();
  writeFileSync(join(out, `${name}.png`), png);
  console.log(`${name}.png (${png.length} bytes)`);
}
