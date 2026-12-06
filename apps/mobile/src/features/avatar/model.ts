/**
 * The avatar's model (ruling 189): everything the art shows, derived from the
 * state, and the core animations it plays when the model changes (a level-up,
 * a realm breakthrough, a tier change, a soul color change). A renderer draws
 * a model and plays an event; it never reads the state itself, so the
 * placeholder renderer and the Rive one (docs/rive-contract.md) take the same
 * input.
 */
import {
  LEVELS,
  REALMS,
  RULES_V1,
  SOUL_COLORS,
  TIERS,
  haloVisible,
  pose,
  wornItem,
  type CultivatorState,
  type GearItem,
  type Realm,
  type SoulColor,
  type Tier,
} from "@cultivation/rules";
import type { ClassId } from "@cultivation/schema";

export interface AvatarGear {
  kind: GearItem["kind"];
  realm: GearItem["realm"];
  /** A legendary item's cosmetic pool name. */
  name: string | null;
}

export interface AvatarModel {
  name: string;
  realm: Realm;
  level: string | null;
  classId: ClassId | null;
  pose: string;
  soulColor: SoulColor;
  halo: boolean;
  armor: AvatarGear | null;
  weapon: AvatarGear | null;
  scales: number;
  wings: boolean;
  dead: boolean;
  resting: "vacation" | "closed_door" | null;
  tier: Tier;
  /** The companion's food meter, 0 to 1. */
  food: number;
}

export type AvatarEvent =
  | { kind: "breakthrough"; realm: Realm }
  | { kind: "level_up"; level: string }
  | { kind: "tier_change"; from: Tier; to: Tier }
  | { kind: "color_change"; from: SoulColor; to: SoulColor };

const gear = (state: CultivatorState, slot: "armor" | "weapon"): AvatarGear | null => {
  const i = wornItem(state, slot);
  return i ? { kind: i.kind, realm: i.realm, name: i.name ?? null } : null;
};

export function avatarModel(state: CultivatorState, now: number): AvatarModel {
  const c = state.companion;
  return {
    name: state.name,
    realm: state.main.realm,
    level: state.progress.level,
    classId: state.class.id,
    pose: pose(state),
    soulColor: state.soul.color,
    halo: haloVisible(state, now),
    armor: gear(state, "armor"),
    weapon: gear(state, "weapon"),
    scales: state.inventory.scales,
    wings: state.inventory.wings,
    dead: state.progress.diedAt !== null,
    resting: state.rest && now < state.rest.end ? state.rest.kind : null,
    tier: c.tier,
    food: Math.max(0, Math.min(1, c.food / RULES_V1.tiers[c.tier].capacity)),
  };
}

/**
 * The animations a change from `prev` to `next` plays, most important first:
 * a breakthrough (a later realm) outranks a level-up, then the tier and the
 * soul color. Only a rise in realm or level plays; a tier or color change
 * plays either way, with its direction in the event.
 */
const rank = (l: string | null) => (l === null ? -1 : (LEVELS as readonly string[]).indexOf(l));

export function avatarEvents(prev: AvatarModel | null, next: AvatarModel): AvatarEvent[] {
  if (!prev) return [];
  const out: AvatarEvent[] = [];
  if (REALMS.indexOf(next.realm) > REALMS.indexOf(prev.realm)) out.push({ kind: "breakthrough", realm: next.realm });
  else if (next.realm === prev.realm && rank(next.level) > rank(prev.level)) out.push({ kind: "level_up", level: next.level! });
  if (next.tier !== prev.tier) out.push({ kind: "tier_change", from: prev.tier, to: next.tier });
  if (next.soulColor !== prev.soulColor) out.push({ kind: "color_change", from: prev.soulColor, to: next.soulColor });
  return out;
}

/** Indexes for renderers that take numbers (the Rive state machine's inputs). */
export const avatarIndex = {
  realm: (r: Realm) => REALMS.indexOf(r),
  tier: (t: Tier) => TIERS.indexOf(t),
  soulColor: (c: SoulColor) => SOUL_COLORS.indexOf(c),
  pose: (p: string) => RULES_V1.poses.findIndex((x) => x.name === p),
  class: (c: ClassId | null) => (c === null ? -1 : (Object.keys(RULES_V1.classes.table) as ClassId[]).indexOf(c)),
  gearKind: (g: AvatarGear | null) => (g === null ? -1 : ["robe", "shop", "legendary"].indexOf(g.kind)),
};
