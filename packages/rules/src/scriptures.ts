/**
 * Scriptures (rulings 268, 278): pre-authored texts that grant the story only.
 * Canonical ones unlock by themselves, once per journey: at the vow, at each
 * real realm breakthrough and at the first tribulation completed in each
 * realm. Fragments of the Old World are bought with gold, in any realm.
 * Nothing here is ever taken back: repents, death and soul losses leave
 * scriptures alone, and only a new journey (a new log) clears them.
 *
 * The texts and titles live in assets/lore/scriptures; a check keeps its
 * manifest and this catalog equal (apps/mobile/scripts/make-scriptures.mjs).
 */
import type { EventOf } from "@cultivation/schema";
import { GEAR_REALMS, RULES_V1, type Realm, type RulesConfig } from "./config.js";
import type { CultivatorState } from "./engine.js";
import { violate } from "./errors.js";
import { noPurchaseWhileDead } from "./shop.js";

export type ScriptureMoment = "vow" | "breakthrough" | "first_tribulation";

export interface CanonicalScripture {
  id: string;
  kind: "canonical";
  realm: Realm;
  moment: ScriptureMoment;
}

export interface FragmentScripture {
  id: string;
  kind: "fragment";
  /** The theme that sets its price tier; it can be bought in any realm. */
  realm: Realm;
}

export type Scripture = CanonicalScripture | FragmentScripture;

/** A realm's name in scripture ids and titles ("Golden Core" for Core Formation). */
const slug = (r: Realm) => (r === "foundation_establishment" ? "foundation" : r === "core_formation" ? "golden-core" : r.replace(/_/g, "-"));

/** Every scripture, canonical ones first, in the order of the journey. */
export const SCRIPTURES: readonly Scripture[] = [
  { id: "the-vow", kind: "canonical", realm: "qi_condensation", moment: "vow" },
  ...GEAR_REALMS.flatMap((realm): CanonicalScripture[] => [
    { id: `breaking-${slug(realm)}`, kind: "canonical", realm, moment: "breakthrough" },
    { id: `${slug(realm)}-tribulation`, kind: "canonical", realm, moment: "first_tribulation" },
  ]),
  { id: "the-first-oath", kind: "fragment", realm: "qi_condensation" },
  { id: "the-meeting-of-ten-thousand-paths", kind: "fragment", realm: "spirit_realm" },
  { id: "the-sovereign-who-ascended", kind: "fragment", realm: "sovereign" },
  { id: "the-sovereign-who-burned-the-scriptures", kind: "fragment", realm: "sovereign" },
  { id: "the-nameless-immortal", kind: "fragment", realm: "immortal" },
];

export interface ScripturesState {
  /** When each scripture was unlocked (canonical) or bought (fragment). */
  unlocked: Record<string, number>;
  /** When each was first read. */
  read: Record<string, number>;
  /** Gold spent on fragments. */
  spent: number;
}

export function initialScriptures(): ScripturesState {
  return { unlocked: {}, read: {}, spent: 0 };
}

export function findScripture(id: string): Scripture | undefined {
  return SCRIPTURES.find((x) => x.id === id);
}

/** A fragment's price in gold, the same in every realm; null for a canonical scripture, which is never sold. */
export function fragmentPrice(id: string, rules: RulesConfig = RULES_V1): number | null {
  return rules.scriptures.fragmentGold[id] ?? null;
}

/**
 * Unlock what the log has earned so far. Called after every event, so an
 * unlock is dated when it happened and stays after a repent undoes the step.
 * An override is its own kind of step and unlocks nothing.
 */
export function syncScriptures(s: CultivatorState, at: number): void {
  const { unlocked } = s.scriptures;
  for (const x of SCRIPTURES) {
    if (x.kind !== "canonical" || unlocked[x.id] !== undefined) continue;
    const earned =
      x.moment === "vow"
        ? s.created
        : x.moment === "breakthrough"
          ? s.progress.steps.some((p) => p.kind === "breakthrough" && p.realm === x.realm)
          : Object.values(s.tribulations.items).some((t) => t.realm === x.realm && t.completedAt !== null);
    if (earned) unlocked[x.id] = at;
  }
}

export function onScriptureBought(s: CultivatorState, e: EventOf<"ScriptureBought">, rules: RulesConfig): void {
  const price = fragmentPrice(e.scriptureId, rules);
  if (findScripture(e.scriptureId)?.kind !== "fragment" || price === null) violate("not_for_sale", "only a Fragment of the Old World can be bought");
  if (s.scriptures.unlocked[e.scriptureId] !== undefined) violate("already_owned", "this scripture is already yours");
  noPurchaseWhileDead(s);
  if (s.gold < price) violate("insufficient_gold", `this scripture costs ${Math.ceil(price)} gold`);
  s.gold -= price;
  s.scriptures.spent += price;
  s.scriptures.unlocked[e.scriptureId] = e.at;
}

/** The first reading only: rereading logs nothing. */
export function onScriptureRead(s: CultivatorState, e: EventOf<"ScriptureRead">): void {
  if (s.scriptures.unlocked[e.scriptureId] === undefined) violate("scripture_locked", "this scripture isn't unlocked");
  if (s.scriptures.read[e.scriptureId] !== undefined) violate("already_read", "this scripture was already read");
  s.scriptures.read[e.scriptureId] = e.at;
}
