/**
 * The MVP image pass (ruling 213, docs/assets-plan.md): every image the
 * avatar, soul and companion can use, by file name (without .png) under the
 * repository's assets/images/. Which of them exist is art-manifest.ts,
 * written by `node apps/mobile/scripts/make-art-manifest.mjs` from the files
 * on disk (Metro needs a static require per file). A missing image falls back
 * to the code placeholder for that piece, so art can arrive a few files at a
 * time.
 */
import type { ImageSourcePropType } from "react-native";
import type { ClassId } from "@cultivation/schema";
import type { GearRealm, SoulColor, Tier } from "@cultivation/rules";
import { ART_FILES } from "./art-manifest";

export const ART_NAMES = [
  "bust_none",
  "bust_bard",
  "bust_erudite",
  "bust_warrior",
  "bust_knight",
  "bust_dancer",
  "bust_acrobat",
  "bust_monk",
  "bust_sorcerer",
  "armor_robe",
  "armor_shop",
  "armor_legendary",
  "weapon_shop",
  "weapon_legendary",
  "aura",
  "soul_orb",
  "damage_broken",
  "damage_black",
  "damage_violet",
  "companion_turtle",
  "companion_panda",
  "companion_horse",
  "companion_tiger",
  "companion_lion",
  "scale",
  "wings",
] as const;

export type ArtName = (typeof ART_NAMES)[number];

export function art(name: ArtName): ImageSourcePropType | null {
  return (ART_FILES as Partial<Record<string, ImageSourcePropType>>)[name] ?? null;
}

/** The image renderer takes over once a bust exists; until then the code placeholder draws everything. */
export const ART_READY = ART_NAMES.some((n) => n.startsWith("bust_") && art(n) !== null);

export const bustOf = (c: ClassId | null): ArtName => (c ? (`bust_${c}` as ArtName) : "bust_none");
export const companionOf = (t: Tier): ArtName => `companion_${t}` as ArtName;
/** The three damaged souls have an overlay over the tinted aura and orb (ruling 213). */
export const damageOf = (c: SoulColor): ArtName | null => (c === "broken" || c === "black" || c === "violet" ? (`damage_${c}` as ArtName) : null);

/**
 * Each realm's tint for its robe, armor and weapons (ruling 213; the robe colors of rulings 139 and 206). Cosmetic
 * defaults: one drawing per piece, colored by realm.
 */
export const REALM_TINT: Record<GearRealm, string> = {
  foundation_establishment: "#f4f1ea",
  core_formation: "#e8c547",
  nascent_soul: "#4a7fd6",
  spirit_realm: "#3fae6a",
  void_god: "#4b3f9e",
  golden_god: "#d4a017",
  true_god: "#b3243a",
  sovereign: "#8a4fc7",
  immortal: "#c9ced6",
};
