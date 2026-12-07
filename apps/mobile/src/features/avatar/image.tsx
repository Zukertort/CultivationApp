/**
 * The image renderer (rulings 213 and 214, the MVP image pass): the avatar as
 * a portrait card holding one full-body chibi figure, drawn from stacked
 * 512 x 512 PNG layers that share one canvas (body center line x = 256, feet
 * 10 px above the bottom), so every layer drops on with no offset. The
 * placeholder's animations (anim.ts) play on the card; every color is applied
 * from code.
 *
 * Back to front: the aura (white with alpha, tinted in the soul color, a slow
 * pulse), the wings, the weapon (worn on the back), the class figure, the
 * armor, then the damage overlays with their colors baked in (Violet:
 * damage_violet; Black: damage_black; Broken: damage_black and damage_broken;
 * the smoke drifts slowly up). While a weakening color shows, the aura is
 * hidden; for Black and Broken a faint light glow sits behind the figure so the
 * black smoke reads on the dark card. Then code: the halo, the pose emblem, the
 * scale slots, the rest and death marks.
 *
 * Armor and weapons are grayscale: a tinted copy multiplies over them in the
 * realm's color, so the shading stays. The soul box tints the orb (slow
 * rotation); the companion box shows the tier's sprite mirrored to face the
 * avatar, dimmed when hungry and with "zzz" while resting. A missing image
 * leaves its piece to code.
 */
import { useEffect, useState } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from "react-native";
import { RULES_V1, type SoulColor } from "@cultivation/rules";
import { C, Meter, SOUL_HEX, T, cap } from "../../lib/ui";
import { useAvatarAnimation } from "./anim";
import { REALM_TINT, art, bustOf, companionOf, type ArtName } from "./art";
import type { AvatarGear } from "./model";
import type { AvatarRenderer, AvatarRendererProps } from "./renderer";

const fill: ImageStyle = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, width: "100%", height: "100%" };
const NATIVE = Platform.OS !== "web";

/** A grayscale layer, tinted by multiplying a flat-colored copy over it; untinted when no tint is given. */
function Layer({ name, tint, style }: { name: ArtName | null; tint?: string; style?: StyleProp<ViewStyle> }) {
  const src = name ? art(name) : null;
  if (!src) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Image source={src} style={fill} resizeMode="contain" />
      {tint ? <Image source={src} style={[fill, { tintColor: tint, mixBlendMode: "multiply" }]} resizeMode="contain" /> : null}
    </View>
  );
}

/** A white-with-alpha glow, filled with one color. */
function Glow({ name, tint, opacity = 1 }: { name: ArtName; tint: string; opacity?: number }) {
  const src = art(name);
  if (!src) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={src} style={[fill, { tintColor: tint, opacity }]} resizeMode="contain" />
    </View>
  );
}

/** A glow in the soul color that cross-fades from the old color during a color change. */
function SoulGlow({ name, from, to, fade }: { name: ArtName; from: SoulColor; to: SoulColor; fade: Animated.Value }) {
  return (
    <>
      <Glow name={name} tint={SOUL_HEX[from]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <Glow name={name} tint={SOUL_HEX[to]} />
      </Animated.View>
    </>
  );
}

/** A value running 0 to 1 forever (the idle animations). */
function useLoop(ms: number, easing: (t: number) => number = Easing.linear): Animated.Value {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: ms, easing, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [t, ms, easing]);
  return t;
}

const pulseEase = (x: number) => (1 - Math.cos(2 * Math.PI * x)) / 2;

function Aura({ from, to, fade }: { from: SoulColor; to: SoulColor; fade: Animated.Value }) {
  const t = useLoop(4000, pulseEase);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }), transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.03] }) }] },
      ]}
    >
      <SoulGlow name="aura" from={from} to={to} fade={fade} />
    </Animated.View>
  );
}

/**
 * Smoke drifting slowly up: two copies half a cycle apart, each rising while
 * it fades in and out, so together they read as one continuous drift.
 */
function Smoke({ name }: { name: ArtName }) {
  const t = useLoop(7000);
  if (!art(name)) return null;
  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { opacity: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }] },
        ]}
      >
        <Layer name={name} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: t.interpolate({ inputRange: [0, 0.4999, 0.5, 1], outputRange: [1, 0, 0, 1] }),
            transform: [{ translateY: t.interpolate({ inputRange: [0, 0.4999, 0.5, 1], outputRange: [-7, -14, 0, -7] }) }],
          },
        ]}
      >
        <Layer name={name} />
      </Animated.View>
    </>
  );
}

/** The weakening colors' overlays, in front of the figure (ruling 214). */
function Damage({ color }: { color: SoulColor }) {
  if (color === "violet") return <Smoke name="damage_violet" />;
  if (color === "black") return <Smoke name="damage_black" />;
  if (color === "broken")
    return (
      <>
        <Smoke name="damage_black" />
        <Layer name="damage_broken" />
      </>
    );
  return null;
}

const DAMAGED: ReadonlySet<SoulColor> = new Set<SoulColor>(["violet", "black", "broken"]);

function Orb({ from, to, fade }: { from: SoulColor; to: SoulColor; fade: Animated.Value }) {
  const t = useLoop(14000);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }]}>
      <SoulGlow name="soul_orb" from={from} to={to} fade={fade} />
    </Animated.View>
  );
}

const gearArt = (slot: "armor" | "weapon", g: AvatarGear | null): ArtName | null => (g ? (`${slot}_${g.kind}` as ArtName) : null);
const POSE_MARK = ["I", "II", "III", "IV", "V"];

function ImageAvatar({ model, event, onEventDone, size }: AvatarRendererProps) {
  const { scale, rise, flash, pet, fade, fromColor } = useAvatarAnimation(event, onEventDone, model.soulColor);
  const border = fade.interpolate({ inputRange: [0, 1], outputRange: [SOUL_HEX[fromColor], SOUL_HEX[model.soulColor]] });
  const compact = size === "compact";
  const figure = art(bustOf(model.classId)) ? bustOf(model.classId) : "bust_none";
  const poseIndex = Math.max(0, RULES_V1.poses.findIndex((p) => p.name === model.pose));
  const hungry = model.food < 0.25;
  const damaged = DAMAGED.has(model.soulColor);
  const box: ViewStyle = { width: compact ? 72 : 96, minHeight: compact ? 48 : 80, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, overflow: "hidden" };
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "stretch" }}>
      <Animated.View
        accessibilityLabel="Avatar"
        style={{
          flex: 1,
          height: compact ? 110 : 260,
          borderRadius: 12,
          borderWidth: 3,
          borderColor: border,
          backgroundColor: C.card,
          overflow: "hidden",
          opacity: model.dead ? 0.5 : 1,
          transform: [{ scale }, { translateY: rise }],
        }}
      >
        {/* The figure's square stage: every layer shares the 512 canvas. */}
        <View style={{ height: "100%", aspectRatio: 1, alignSelf: "center" }}>
          {!model.dead && (model.soulColor === "black" || model.soulColor === "broken") ? <Glow name="aura" tint="#d9dcec" opacity={0.28} /> : null}
          {model.dead || damaged ? null : <Aura from={fromColor} to={model.soulColor} fade={fade} />}
          {model.wings ? <Layer name="wings" /> : null}
          {model.dead ? null : <Layer name={gearArt("weapon", model.weapon)} tint={model.weapon ? REALM_TINT[model.weapon.realm] : undefined} />}
          <Layer name={figure} />
          {model.dead ? null : <Layer name={gearArt("armor", model.armor)} tint={model.armor ? REALM_TINT[model.armor.realm] : undefined} />}
          {model.dead ? null : <Damage color={model.soulColor} />}
          {model.halo ? (
            <View pointerEvents="none" style={{ position: "absolute", top: "1%", left: "38%", width: "24%", height: "5%", borderRadius: 99, borderWidth: compact ? 2 : 3, borderColor: C.gold }} />
          ) : null}
        </View>
        <View
          accessibilityLabel={`${cap(model.pose)} pose`}
          style={{ position: "absolute", left: 8, bottom: 8, minWidth: 30, height: 30, paddingHorizontal: 6, borderRadius: 15, borderWidth: 2, borderColor: C.gold, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" }}
        >
          <T style={{ color: C.gold, fontWeight: "800", fontSize: 12 }}>{POSE_MARK[poseIndex]}</T>
        </View>
        {!model.wings && model.scales > 0 ? (
          <View accessibilityLabel={`${model.scales} dragon scales`} style={{ position: "absolute", right: 8, bottom: 8, flexDirection: "row", gap: 2 }}>
            {Array.from({ length: model.scales }, (_, i) =>
              art("scale") ? (
                <Image key={i} source={art("scale")!} style={{ width: 14, height: 14 }} resizeMode="contain" />
              ) : (
                <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.gold }} />
              ),
            )}
          </View>
        ) : null}
        {model.resting ? (
          <View style={{ position: "absolute", top: 8, right: 8, paddingHorizontal: 6, borderRadius: 6, backgroundColor: C.bg }}>
            <T muted>{model.resting === "vacation" ? "At the Nine Marvels" : "In the cave"}</T>
          </View>
        ) : null}
        {model.dead ? (
          <View style={{ position: "absolute", top: 8, right: 8 }}>
            <T style={{ color: C.danger, fontWeight: "700" }}>Dead</T>
          </View>
        ) : null}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: C.gold, opacity: flash }]} />
      </Animated.View>
      <View style={{ gap: 12 }}>
        <View accessibilityLabel={`Soul: ${cap(model.soulColor)}`} style={[box, { flex: 1, alignItems: "center", justifyContent: "flex-end", padding: 6 }]}>
          {art("soul_orb") ? (
            <View style={{ position: "absolute", top: 4, alignSelf: "center", width: compact ? 30 : 64, height: compact ? 30 : 64 }}>
              {/* Black and Broken orbs would vanish on the dark box: a faint light glow behind them. */}
              {model.soulColor === "black" || model.soulColor === "broken" ? <Glow name="soul_orb" tint="#d9dcec" opacity={0.35} /> : null}
              <Orb from={fromColor} to={model.soulColor} fade={fade} />
            </View>
          ) : (
            <Animated.View style={{ position: "absolute", top: 14, alignSelf: "center", width: 32, height: 32, borderRadius: 16, backgroundColor: border }} />
          )}
          <T style={{ fontWeight: "700" }}>{cap(model.soulColor)}</T>
        </View>
        <Animated.View accessibilityLabel={`Companion: ${cap(model.tier)}`} style={[box, { flex: 1, padding: 6, justifyContent: "flex-end", transform: [{ translateY: pet }] }]}>
          {/* Mirrored: the sprites face right, and this box stands on the avatar's right. */}
          <View style={{ position: "absolute", left: 4, right: 4, top: 2, bottom: 18, opacity: hungry || model.resting ? 0.55 : 1, transform: [{ scaleX: -1 }] }}>
            <Layer name={companionOf(model.tier)} />
          </View>
          {art(companionOf(model.tier)) ? null : <T style={{ fontWeight: "700" }}>{cap(model.tier)}</T>}
          {model.resting ? <T style={{ position: "absolute", top: 4, right: 6, color: C.muted, fontWeight: "700" }}>zzz</T> : null}
          <Meter value={model.food} />
        </Animated.View>
      </View>
    </View>
  );
}

export const IMAGE_RENDERER: AvatarRenderer = { name: "images", Component: ImageAvatar };
