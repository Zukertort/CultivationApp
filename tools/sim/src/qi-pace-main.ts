/**
 * The realm Qi multiplier search on its own (`pnpm sim:qi-pace`, ruling 212):
 * prints each realm's smallest multiplier and a line to paste into
 * `realms.qiGain` in packages/rules/src/config.ts. See ./qi-pace.ts.
 */
import { searchQiGains } from "./qi-pace.js";

const t0 = Date.now();
const gains = searchQiGains();
console.log(`\nrealms.qiGain (paste into config.ts, ruling 212):\n${JSON.stringify(gains)}`);
console.log(`\n${((Date.now() - t0) / 60000).toFixed(1)} minutes`);
