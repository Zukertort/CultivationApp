/**
 * Realm scaling (rulings 169-172, 199): the realm factor (1, 1, 2, 4, 8 from
 * Qi Condensation to Spirit Realm, doubling per realm to Immortal's 256) and
 * the completion cost of a claimed tribulation. Every Qi price, the debt cap,
 * gear stats and one-time gear prices scale with the factor; recurring costs
 * (repairs, the unarmored loss, vacations, gain potions) stay a fixed share of
 * a flat income.
 */
import { GEAR_REALMS, REALM_STEP, RULES_V1, type PriceRealm, type Realm, type RulesConfig } from "./config.js";

/** The realm whose gear and shop prices apply: Spirit Realm's above it until every realm has gear. */
export function priceRealm(realm: Realm): PriceRealm {
  if (realm === "qi_condensation" || (GEAR_REALMS as readonly Realm[]).includes(realm)) return realm as PriceRealm;
  return "spirit_realm";
}

export function realmFactor(realm: Realm, rules: RulesConfig = RULES_V1): number {
  return rules.realms.factor[realm];
}

/**
 * The Qi to complete a claimed tribulation of `realm` (rulings 169, 199): K
 * times the realm factor, from Foundation's K to Immortal's 256K. Qi
 * Condensation has none.
 */
export function completionCost(realm: Realm, rules: RulesConfig = RULES_V1): number {
  if (realm === "qi_condensation") return 0;
  return rules.realms.completionK * realmFactor(realm, rules);
}

/** The realm's Qi base for prices (ruling 170): K times the factor, in every realm (Qi Condensation K). */
export function realmQiBase(realm: Realm, rules: RulesConfig = RULES_V1): number {
  return rules.realms.completionK * realmFactor(realm, rules);
}

/** The class's multiplier in a realm's step (ruling 204): 1 in Step 1, 2 in Spirit Realm, up to 7 in Immortal. */
export function classStepMultiplier(realm: Realm, rules: RulesConfig = RULES_V1): number {
  const m = rules.classes.stepMultiplier;
  return m[Math.min(REALM_STEP[realm], m.length) - 1] ?? 1;
}
