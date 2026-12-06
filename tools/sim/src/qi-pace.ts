/**
 * The realm Qi multiplier search (ruling 212): for each realm from Spirit
 * Realm up, the smallest multiplier on Qi gains (in steps of STEP) at which
 * the honest studier, buying and wearing each realm's shop weapon, waits on
 * average under a month for the Qi to complete a claim, so achievement, not
 * Qi, sets the pace (ruling 169). Realms are searched in order, each with the
 * multipliers already found below it; the completion costs stay as they are
 * (ruling 199). The result goes into `realms.qiGain` in config.ts by hand,
 * and `pnpm sim:ascent` checks it.
 *
 *   pnpm --filter @cultivation/sim qi-pace
 */
import { DAY, REALMS, RULES_V1, type Realm, type RulesConfig } from "@cultivation/rules";
import { Cultivator, routineDay, setupBasic, study, tribulationPlan } from "@cultivation/scenarios";
import { buyAndWear, repairIfDue } from "./shop.js";

/** A realm whose claims waited this long on average for the completion Qi is paced by Qi (ruling 169). */
export const QI_PACED_DAYS = 30;
const STEP = 0.25;
/** Years a run may spend in the searched realm before it counts as stuck. */
const MAX_YEARS_IN_REALM = 20;
/** Years in Immortal to measure its waits (one tribulation a year). */
const IMMORTAL_YEARS = 3;

const SEARCHED = REALMS.slice(REALMS.indexOf("spirit_realm"));

function withGains(gains: Partial<Record<Realm, number>>): RulesConfig {
  return { ...RULES_V1, realms: { ...RULES_V1.realms, qiGain: { ...RULES_V1.realms.qiGain, ...gains } } };
}

/** The honest studier with weapons under `rules`, run until it leaves `realm`; the mean days its claims there waited for completion Qi. */
export function meanWait(rules: RulesConfig, realm: Realm): { days: number | null; reached: boolean } {
  const c = new Cultivator({ rules, idPrefix: "qp" });
  setupBasic(c);
  const plan = tribulationPlan({});
  const next = REALMS[REALMS.indexOf(realm) + 1];
  let from: number | null = null;
  for (let day = 0; day < 80 * 364; day++) {
    repairIfDue(c, c.s, "weapon", c.at(day, 5));
    buyAndWear(c, "weapon", c.at(day, 5));
    routineDay(c, { income: study }, day);
    plan(c, day);
    const here = c.s.main.realm;
    if (here === realm && from === null) from = day;
    if (from === null) continue;
    if (next ? here === next : day - from >= IMMORTAL_YEARS * 364) break;
    if (day - from >= MAX_YEARS_IN_REALM * 364) break;
  }
  const done = Object.values(c.s.tribulations.items).filter((t) => t.realm === realm && t.completedAt !== null && t.passedAt !== null);
  const waits = done.map((t) => (t.completedAt! - t.passedAt!) / DAY);
  return { days: waits.length > 0 ? waits.reduce((a, b) => a + b, 0) / waits.length : null, reached: from !== null };
}

const passes = (w: { days: number | null }) => w.days !== null && w.days < QI_PACED_DAYS;

export function searchQiGains(log: (line: string) => void = console.log): Record<Realm, number> {
  const found: Partial<Record<Realm, number>> = {};
  for (const realm of SEARCHED) {
    const at = (m: number) => {
      const w = meanWait(withGains({ ...found, [realm]: m }), realm);
      log(`${realm}: ×${m} waits ${w.days?.toFixed(1) ?? "—"} days`);
      return passes(w);
    };
    // Double from ×1 until it passes, then halve the gap down to STEP. Invariant: hi passes, lo doesn't.
    let hi = 1;
    let lo = 0;
    while (!at(hi)) {
      lo = hi;
      hi *= 2;
      if (hi > 4096) throw new Error(`${realm}: no multiplier up to ×4096 gets the wait under ${QI_PACED_DAYS} days`);
    }
    while (lo > 0 && hi - lo > STEP) {
      const mid = Math.round((lo + hi) / 2 / STEP) * STEP;
      if (mid <= lo || mid >= hi) break;
      if (at(mid)) hi = mid;
      else lo = mid;
    }
    found[realm] = hi;
    log(`${realm}: smallest ×${hi}`);
  }
  return { ...RULES_V1.realms.qiGain, ...found } as Record<Realm, number>;
}
