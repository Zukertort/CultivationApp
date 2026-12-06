/**
 * The image renderer (ruling 213, the MVP image pass): the avatar as a
 * portrait card of stacked PNG layers, with the placeholder's animations
 * (anim.ts) and every color applied from code. Back to front: the aura glow
 * tinted in the soul color (with the damage overlay for Broken, Black and
 * Violet), the wings, the class bust, the armor and the weapon tinted in
 * their realm's color; then code: the halo, the pose emblem, the scales, the
 * rest and death marks. The soul box tints one orb; the companion box shows
 * the tier's image, dimmed when hungry and with "zzz" while resting.
 *
 * Tinted art is drawn light and neutral (grayscale): a tinted copy multiplies
 * over it, so the shading stays. A missing image leaves its piece to code.
 */
import { Animated, Image, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from "react-native";
import { RULES_V1, type SoulColor } from "@cultivation/rules";
import { C, Meter, SOUL_HEX, T, cap } from "../../lib/ui";
import { useAvatarAnimation } from "./anim";
import { REALM_TINT, art, bustOf, companionOf, damageOf, type ArtName } from "./art";
import type { AvatarGear } from "./model";
import type { AvatarRenderer, AvatarRendererProps } from "./renderer";

const fill: ImageStyle = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, width: "100%", height: "100%" };

/** One image layer, tinted by multiplying a flat-colored copy over it. */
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

/** A soul-colored layer that cross-fades from the old color during a color change. */
function SoulLayer({ name, from, to, fade }: { name: ArtName; from: SoulColor; to: SoulColor; fade: Animated.Value }) {
  return (
    <>
      <Layer name={name} tint={SOUL_HEX[from]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <Layer name={name} tint={SOUL_HEX[to]} />
      </Animated.View>
      <Layer name={damageOf(to)} />
    </>
  );
}

const gearArt = (slot: "armor" | "weapon", g: AvatarGear | null): ArtName | null => (g ? (`${slot}_${g.kind}` as ArtName) : null);
const POSE_MARK = ["I", "II", "III", "IV", "V"];

function ImageAvatar({ model, event, onEventDone, size }: AvatarRendererProps) {
  const { scale, rise, flash, pet, fade, fromColor } = useAvatarAnimation(event, onEventDone, model.soulColor);
  const border = fade.interpolate({ inputRange: [0, 1], outputRange: [SOUL_HEX[fromColor], SOUL_HEX[model.soulColor]] });
  const compact = size === "compact";
  const bust = art(bustOf(model.classId)) ? bustOf(model.classId) : "bust_none";
  const poseIndex = Math.max(0, RULES_V1.poses.findIndex((p) => p.name === model.pose));
  const hungry = model.food < 0.25;
  const box: ViewStyle = { width: compact ? 72 : 96, minHeight: compact ? 48 : 80, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, overflow: "hidden" };
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "stretch" }}>
      <Animated.View
        accessibilityLabel="Avatar"
        style={{
          flex: 1,
          minHeight: compact ? 96 : 220,
          borderRadius: 12,
          borderWidth: 3,
          borderColor: border,
          backgroundColor: C.card,
          overflow: "hidden",
          opacity: model.dead ? 0.5 : 1,
          transform: [{ scale }, { translateY: rise }],
        }}
      >
        {model.dead ? null : <SoulLayer name="aura" from={fromColor} to={model.soulColor} fade={fade} />}
        {model.wings ? <Layer name="wings" /> : null}
        <Layer name={bust} />
        {model.dead ? null : <Layer name={gearArt("armor", model.armor)} tint={model.armor ? REALM_TINT[model.armor.realm] : undefined} />}
        {model.dead ? null : <Layer name={gearArt("weapon", model.weapon)} tint={model.weapon ? REALM_TINT[model.weapon.realm] : undefined} />}
        {model.halo ? (
          <View pointerEvents="none" style={{ position: "absolute", top: 6, alignSelf: "center", width: 56, height: 14, borderRadius: 28, borderWidth: 3, borderColor: C.gold }} />
        ) : null}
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
                <Image key={i} source={art("scale")!} style={{ width: 12, height: 12 }} resizeMode="contain" />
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
            <View style={{ position: "absolute", left: 8, right: 8, top: 6, bottom: 24 }}>
              <SoulLayer name="soul_orb" from={fromColor} to={model.soulColor} fade={fade} />
            </View>
          ) : (
            <Animated.View style={{ position: "absolute", top: 14, alignSelf: "center", width: 32, height: 32, borderRadius: 16, backgroundColor: border }} />
          )}
          <T style={{ fontWeight: "700" }}>{cap(model.soulColor)}</T>
        </View>
        <Animated.View accessibilityLabel={`Companion: ${cap(model.tier)}`} style={[box, { flex: 1, padding: 6, justifyContent: "flex-end", transform: [{ translateY: pet }] }]}>
          <View style={{ position: "absolute", left: 6, right: 6, top: 4, bottom: 20, opacity: hungry || model.resting ? 0.55 : 1 }}>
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
