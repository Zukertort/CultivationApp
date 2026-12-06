/**
 * The placeholder renderer (ruling 189): the avatar, the soul and the
 * companion drawn in code with plain views (the soul color as the avatar's
 * aura and as an orb in the soul box above the companion, ruling 211), and
 * the four core animations made with Animated:
 * - breakthrough: the avatar swells and a gold flash fills its frame;
 * - level-up: the avatar rises and settles, with a gold border pulse;
 * - tier change: the companion jumps (up) or sags (down);
 * - color change: the aura and the soul's orb fade from the old color to the new one.
 * Real art replaces this through the renderer interface.
 */
import { useEffect, useState } from "react";
import { Animated, Easing, View } from "react-native";
import { RULES_V1 } from "@cultivation/rules";
import { C, Meter, SOUL_HEX, T, cap, words } from "../../lib/ui";
import { avatarIndex, type AvatarEvent } from "./model";
import type { AvatarRenderer, AvatarRendererProps } from "./renderer";

/** Animation lengths in milliseconds. */
export const ANIMATION_MS: Record<AvatarEvent["kind"], number> = { breakthrough: 1600, level_up: 900, tier_change: 700, color_change: 1200 };

const run = (anim: Animated.CompositeAnimation, done: () => void) => {
  anim.start(({ finished }) => {
    if (finished) done();
  });
  return () => anim.stop();
};

function PlaceholderAvatar({ model, event, onEventDone, size }: AvatarRendererProps) {
  const [scale] = useState(() => new Animated.Value(1));
  const [rise] = useState(() => new Animated.Value(0));
  const [flash] = useState(() => new Animated.Value(0));
  const [pet] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));
  // The aura fades from the old color during a color change; otherwise it is the model's.
  const fromColor = event?.kind === "color_change" ? event.from : model.soulColor;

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

  const aura = fade.interpolate({ inputRange: [0, 1], outputRange: [SOUL_HEX[fromColor], SOUL_HEX[model.soulColor]] });
  const compact = size === "compact";
  const label = (g: AvatarRendererProps["model"]["armor"]) => (g ? (g.kind === "legendary" ? (g.name ?? "Legendary") : `${words(g.realm)} ${g.kind}`) : null);
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "stretch" }}>
      <Animated.View
        accessibilityLabel="Avatar (placeholder)"
        style={{
          flex: 1,
          minHeight: compact ? 64 : 150,
          borderRadius: 12,
          borderWidth: 3,
          borderColor: aura,
          backgroundColor: C.card,
          padding: 10,
          gap: 2,
          justifyContent: "flex-end",
          overflow: "hidden",
          opacity: model.dead ? 0.5 : 1,
          transform: [{ scale }, { translateY: rise }],
        }}
      >
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.gold, opacity: flash }} />
        {model.halo ? <T style={{ color: C.gold, textAlign: "center" }}>◯ halo</T> : null}
        <T style={{ fontWeight: "700" }}>{model.classId ? cap(model.classId) : "No class yet"}</T>
        {compact ? null : (
          <>
            <T muted>{`${cap(model.pose)} pose`}</T>
            <T muted>{label(model.armor) ?? "Ordinary clothes"}</T>
            {model.weapon ? <T muted>{label(model.weapon)}</T> : null}
            {model.wings ? <T style={{ color: C.gold }}>Golden wings</T> : model.scales > 0 ? <T muted>{`${model.scales} of ${RULES_V1.scales.forWings} dragon scales`}</T> : null}
            {model.resting ? <T muted>{model.resting === "vacation" ? "On vacation" : "In closed-door cultivation"}</T> : null}
          </>
        )}
        {model.dead ? <T style={{ color: C.danger }}>Dead</T> : null}
      </Animated.View>
      <View style={{ gap: 12 }}>
        <View
          accessibilityLabel="Soul (placeholder)"
          style={{ width: compact ? 72 : 96, minHeight: compact ? 48 : 80, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, padding: 8, gap: 6, alignItems: "center", justifyContent: "center" }}
        >
          <Animated.View style={{ width: compact ? 20 : 32, height: compact ? 20 : 32, borderRadius: 16, backgroundColor: aura, borderWidth: 1, borderColor: C.border }} />
          <T style={{ fontWeight: "700" }}>{cap(model.soulColor)}</T>
        </View>
        <Animated.View
        accessibilityLabel="Companion (placeholder)"
        style={{ width: compact ? 72 : 96, minHeight: compact ? 48 : 80, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, padding: 8, justifyContent: "flex-end", transform: [{ translateY: pet }] }}
      >
        <T style={{ fontWeight: "700" }}>{cap(model.tier)}</T>
        <Meter value={model.food} />
      </Animated.View>
      </View>
    </View>
  );
}

export const PLACEHOLDER_RENDERER: AvatarRenderer = { name: "placeholder", Component: PlaceholderAvatar };
