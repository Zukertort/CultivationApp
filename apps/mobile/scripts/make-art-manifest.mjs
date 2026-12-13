// Writes the two image manifests, one static require per file whose name is
// known (rulings 213 and 214):
//
// - src/features/avatar/art-manifest.ts from assets/images/*.png, the names
//   in ART_NAMES (src/features/avatar/art.ts);
// - src/lib/icons-manifest.ts from assets/images/icons/*.png, the names in
//   ICON_NAMES (src/lib/icons.tsx).
//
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
const images = join(app, "..", "..", "assets", "images");

function namesIn(file, marker) {
  const src = readFileSync(file, "utf8");
  return new Set([...src.slice(src.indexOf(marker), src.indexOf("] as const", src.indexOf(marker))).matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]));
}

function write({ label, dir, namesFile, marker, out, exportName, requirePrefix }) {
  const names = namesIn(namesFile, marker);
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".png")) : [];
  const known = files.filter((f) => names.has(f.slice(0, -4))).sort();
  const unknown = files.filter((f) => !names.has(f.slice(0, -4)));
  const lines = [
    `// Written by apps/mobile/scripts/make-art-manifest.mjs from ${requirePrefix.replace(/^(\.\.\/)+/, "")}: do not edit by hand.`,
    'import type { ImageSourcePropType } from "react-native";',
    "",
    `export const ${exportName}: Record<string, ImageSourcePropType> = {`,
    ...known.map((f) => `  ${f.slice(0, -4)}: require("${requirePrefix}${f}"),`),
    "};",
    "",
  ];
  writeFileSync(out, lines.join("\n"));
  console.log(`${label}: ${known.length} of ${names.size}`);
  if (unknown.length) console.log(`  not in ${marker}, left out: ${unknown.join(", ")}`);
  const missing = [...names].filter((n) => !known.includes(`${n}.png`));
  if (missing.length) console.log(`  still missing (drawn in code): ${missing.join(", ")}`);
}

write({
  label: "avatar images",
  dir: images,
  namesFile: join(app, "src", "features", "avatar", "art.ts"),
  marker: "ART_NAMES",
  out: join(app, "src", "features", "avatar", "art-manifest.ts"),
  exportName: "ART_FILES",
  requirePrefix: "../../../../../assets/images/",
});
write({
  label: "icons",
  dir: join(images, "icons"),
  namesFile: join(app, "src", "lib", "icons.tsx"),
  marker: "ICON_NAMES",
  out: join(app, "src", "lib", "icons-manifest.ts"),
  exportName: "ICON_FILES",
  requirePrefix: "../../../../assets/images/icons/",
});
