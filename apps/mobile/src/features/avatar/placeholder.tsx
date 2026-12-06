/**
 * The placeholder renderer (ruling 189): the avatar, the soul and the
 * companion drawn in code with plain views (the soul color as the avatar's
 * aura and as an orb in the soul box above the companion, ruling 211), and
 * the four core animations (anim.ts). The image renderer (image.tsx) takes
 * over once art exists, and falls back to these pieces where it is missing.
 */
import { Animated, View } from "react-native";
import { RULES_V1 } from "@cultivation/rules";
import { C, Meter, SOUL_HEX, T, cap, words } from "../../lib/ui";
import { useAvatarAnimation } from "./anim";
import type { AvatarRenderer, AvatarRendererProps } from "./renderer";

function PlaceholderAvatar({ model, event, onEventDone, size }: AvatarRendererProps) {
  const { scale, rise, flash, pet, fade, fromColor } = useAvatarAnimation(event, onEventDone, model.soulColor);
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
