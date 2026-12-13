/**
 * The 12 flat icons of the MVP image pass (rulings 213 and 214) and the pose medals and mastered seal (248), 128 px PNGs
 * in the repository's assets/images/icons/ (SVG sources in
 * tools/art-prep/icons-svg/). Which exist is icons-manifest.ts, written by
 * `node apps/mobile/scripts/make-art-manifest.mjs`. <Icon> draws one, or its
 * text fallback when the file is missing.
 */
import { Image, Text, type ImageStyle, type StyleProp } from "react-native";
import { ICON_FILES } from "./icons-manifest";

export const ICON_NAMES = [
  "nav_trials",
  "nav_body",
  "nav_soul",
  "qi",
  "gold",
  "potion_gain",
  "potion_legendary",
  "golden_ticket",
  "dragon_scale",
  "wearable_soul",
  "wearable_pet_keep",
  "wearable_pet_halo",
  // Drawn in code (ruling 248): tools/art-prep/icons-scripts/.
  "pose_1",
  "pose_2",
  "pose_3",
  "pose_4",
  "pose_5",
  "skill_mastered",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

export function Icon({ name, size = 20, fallback, style }: { name: IconName; size?: number; fallback?: string; style?: StyleProp<ImageStyle> }) {
  const src = ICON_FILES[name];
  if (!src) return fallback ? <Text style={{ fontSize: size * 0.9 }}>{fallback}</Text> : null;
  return <Image accessibilityIgnoresInvertColors source={src} style={[{ width: size, height: size }, style]} resizeMode="contain" />;
}
