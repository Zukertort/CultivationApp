/**
 * The climb through Immortal on its own (`pnpm sim:ascent`): about 11 minutes,
 * so it stays out of `pnpm sim`. See ./ascent.ts.
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runAscentScenarios } from "./ascent.js";

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "out");
mkdirSync(outDir, { recursive: true });
runAscentScenarios(outDir);
console.log(`\nCSV written to ${outDir}`);
