// Runs the rank-up report alone: pnpm --filter @cultivation/sim exec tsx src/ranks-main.ts
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { runRankScenarios } from "./ranks.js";

const outDir = join(import.meta.dirname, "..", "out");
mkdirSync(outDir, { recursive: true });
runRankScenarios(outDir);
