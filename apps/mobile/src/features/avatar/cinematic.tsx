/**
 * The breakthrough cinematic (ruling 213): one generic full-screen scene drawn
 * in code, for every realm, played over whatever screen is open when the
 * cultivator breaks through to a later realm in this session (never for the
 * log loaded at start, nor for a repent's move down). A gold burst grows from
 * the center while the new realm's name rises; it lasts about 3 seconds and a
 * tap skips it. It plays the breakthrough sound, so the avatar's own
 * breakthrough animation on Home stays silent.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import { REALMS, type Realm } from "@cultivation/rules";
import { useSound } from "../../lib/sound";
import { useStore } from "../../lib/store";
import { C, T, words } from "../../lib/ui";

export const CINEMATIC_MS = 3000;

export function BreakthroughCinematic() {
  const { state, ready } = useStore();
  const { play } = useSound();
  const realm = state.main.realm;
  const last = useRef<Realm | null>(null);
  const [showing, setShowing] = useState<Realm | null>(null);
  const [t] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!ready) return;
    const before = last.current;
    last.current = realm;
    if (before !== null && REALMS.indexOf(realm) > REALMS.indexOf(before)) setShowing(realm);
  }, [realm, ready]);

  useEffect(() => {
    if (!showing) return;
    play("breakthrough");
    t.setValue(0);
    const anim = Animated.timing(t, { toValue: 1, duration: CINEMATIC_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    anim.start(({ finished }) => {
      if (finished) setShowing(null);
    });
    return () => anim.stop();
  }, [showing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!showing) return null;
  const veil = t.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 0.94, 0.94, 0] });
  const burst = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.1, 1.6, 2.4] });
  const burstOpacity = t.interpolate({ inputRange: [0, 0.2, 0.7, 1], outputRange: [0, 0.9, 0.3, 0] });
  const rise = t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [40, 0, -10] });
  const textOpacity = t.interpolate({ inputRange: [0, 0.25, 0.85, 1], outputRange: [0, 1, 1, 0] });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: veil, zIndex: 100 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Skip the breakthrough scene" onPress={() => setShowing(null)} style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, alignItems: "center", justifyContent: "center" }]}>
        <Animated.View style={{ position: "absolute", width: 240, height: 240, borderRadius: 120, backgroundColor: C.gold, opacity: burstOpacity, transform: [{ scale: burst }] }} />
        <Animated.View style={{ alignItems: "center", gap: 6, opacity: textOpacity, transform: [{ translateY: rise }] }}>
          <T style={{ color: C.text, fontSize: 14, fontWeight: "700", letterSpacing: 4 }}>BREAKTHROUGH</T>
          <T style={{ color: C.gold, fontSize: 32, fontWeight: "800", textAlign: "center" }}>{words(showing)}</T>
        </Animated.View>
        <View style={{ position: "absolute", bottom: 48 }}>
          <T muted>Tap to continue</T>
        </View>
      </Pressable>
    </Animated.View>
  );
}
