/**
 * The four core animations' values, shared by the renderers (rulings 189, 213):
 * - breakthrough: the avatar swells and a gold flash fills its frame;
 * - level-up: the avatar rises and settles, with a gold border pulse;
 * - tier change: the companion jumps (up) or sags (down);
 * - color change: the soul color fades from the old to the new (`fade` from 0
 *   to 1; `fromColor` is the old color while it runs).
 * Each calls `onEventDone` when it ends, so the next queued one plays.
 */
import { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";
import type { SoulColor } from "@cultivation/rules";
import { avatarIndex, type AvatarEvent } from "./model";

/** Animation lengths in milliseconds. */
export const ANIMATION_MS: Record<AvatarEvent["kind"], number> = { breakthrough: 1600, level_up: 900, tier_change: 700, color_change: 1200 };

const run = (anim: Animated.CompositeAnimation, done: () => void) => {
  anim.start(({ finished }) => {
    if (finished) done();
  });
  return () => anim.stop();
};

export interface AvatarAnimation {
  scale: Animated.Value;
  rise: Animated.Value;
  flash: Animated.Value;
  pet: Animated.Value;
  fade: Animated.Value;
  fromColor: SoulColor;
}

export function useAvatarAnimation(event: AvatarEvent | null, onEventDone: () => void, soulColor: SoulColor): AvatarAnimation {
  const [scale] = useState(() => new Animated.Value(1));
  const [rise] = useState(() => new Animated.Value(0));
  const [flash] = useState(() => new Animated.Value(0));
  const [pet] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!event) return;
    const ms = ANIMATION_MS[event.kind];
    const ease = Easing.inOut(Easing.quad);
    const t = (v: Animated.Value, to: number, d: number) => Animated.timing(v, { toValue: to, duration: d, easing: ease, useNativeDriver: false });
    switch (event.kind) {
      case "breakthrough":
        return run(Animated.parallel([Animated.sequence([t(scale, 1.12, ms / 2), t(scale, 1, ms / 2)]), Animated.sequence([t(flash, 1, ms / 4), t(flash, 0, (3 * ms) / 4)])]), onEventDone);
      case "level_up":
        return run(Animated.parallel([Animated.sequence([t(rise, -12, ms / 2), t(rise, 0, ms / 2)]), Animated.sequence([t(flash, 0.5, ms / 3), t(flash, 0, (2 * ms) / 3)])]), onEventDone);
      case "tier_change": {
        const up = avatarIndex.tier(event.to) > avatarIndex.tier(event.from);
        return run(Animated.sequence([t(pet, up ? -16 : 10, ms / 2), t(pet, 0, ms / 2)]), onEventDone);
      }
      case "color_change":
        fade.setValue(0);
        return run(t(fade, 1, ms), onEventDone);
    }
  }, [event]); // eslint-disable-line react-hooks/exhaustive-deps

  return { scale, rise, flash, pet, fade, fromColor: event?.kind === "color_change" ? event.from : soulColor };
}
