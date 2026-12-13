/** Small shared UI kit: a dark ink-and-gold look until the real art arrives. */
import { Children, createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Image, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type HostInstance, type NativeScrollEvent, type NativeSyntheticEvent, type TextInputProps } from "react-native";
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import type { SoulColor } from "@cultivation/rules";
import { now } from "./clock";
import { ICON_FILES } from "./icons-manifest";

export const C = {
  bg: "#14121c",
  card: "#1f1c2b",
  border: "#34304a",
  text: "#ece8f5",
  muted: "#9a94b0",
  gold: "#c9a227",
  danger: "#e06666",
  good: "#6fcf97",
};

export const SOUL_HEX: Record<SoulColor, string> = {
  broken: "#5b5664",
  black: "#0b0a0f",
  violet: "#8b5cf6",
  white: "#f4f1fa",
  green: "#22c55e",
  blue: "#3b82f6",
  red: "#ef4444",
  golden: "#eab308",
  translucent: "#b8e6f0",
  rainbow: "#f472b6",
};

/**
 * The spotlight (item 10 of the v1.x patch, ruling 228): after a creation form saves, the new item is scrolled into
 * view and briefly highlighted, and the System says so in a short banner. A form calls `spotlight(id, message)`;
 * the item's <Spot id> does the rest when it renders.
 */
/** `error`: a refusal, in red. `celebrate`: a small burst, for a stressful task conquered (ruling 226). */
export type BannerStyle = { error?: boolean; celebrate?: boolean };

interface SpotlightValue {
  target: { id: string; seq: number } | null;
  spotlight: (id: string | null, message: string, style?: BannerStyle) => void;
}

const SpotlightCtx = createContext<SpotlightValue>({ target: null, spotlight: () => {} });

export function SpotlightProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<SpotlightValue["target"]>(null);
  const [message, setMessage] = useState<{ text: string; seq: number; style: BannerStyle } | null>(null);
  const seq = useRef(0);
  const spotlight = useCallback((id: string | null, text: string, style: BannerStyle = {}) => {
    seq.current += 1;
    if (id !== null) setTarget({ id, seq: seq.current });
    setMessage({ text, seq: seq.current, style });
  }, []);
  const value = useMemo(() => ({ target, spotlight }), [target, spotlight]);
  return (
    <SpotlightCtx.Provider value={value}>
      {children}
      {message ? <SystemBanner key={message.seq} text={message.text} style={message.style} onDone={() => setMessage(null)} /> : null}
    </SpotlightCtx.Provider>
  );
}

export const useSpotlight = () => useContext(SpotlightCtx).spotlight;
/** The item the spotlight last named (a screen can reveal it first: the Tasks filters, ruling 256). */
export const useSpotlightTarget = () => useContext(SpotlightCtx).target;

/** The System's short confirmation, at the top of the screen for about 3 s; a tap closes it. */
function SystemBanner({ text, style, onDone }: { text: string; style: BannerStyle; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [fade] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(style.celebrate ? 0.85 : 1));
  useEffect(() => {
    const a = Animated.sequence([
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      ]),
      Animated.delay(style.celebrate ? 3800 : 2800),
      Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]);
    a.start(({ finished }) => finished && onDone());
    return () => a.stop();
  }, [fade, pop, onDone, style.celebrate]);
  return (
    <Animated.View pointerEvents="box-none" style={[s.bannerWrap, { top: insets.top + 8, opacity: fade, transform: [{ scale: pop }] }]}>
      <Pressable accessibilityRole="alert" onPress={onDone} style={[s.banner, style.error && { borderColor: C.danger }, style.celebrate && s.bannerCelebrate]}>
        <Text style={[s.bannerLabel, style.error && { color: C.danger }]}>{style.celebrate ? "✦ System ✦" : "System"}</Text>
        <Text style={[s.text, style.error && { color: C.danger }]}>{withAmounts(text)}</Text>
      </Pressable>
    </Animated.View>
  );
}

/**
 * The space a Screen keeps free at its top right for the Trials, Body and Soul buttons (ruling 250): `right` across
 * the whole screen while they are expanded, `top` above the content while only their toggle shows. Provided by
 * lib/path-buttons.tsx inside the tabs; zero elsewhere (onboarding has no buttons).
 */
export interface PathGutter {
  right: number;
  top: number;
}

export const PathGutterContext = createContext<PathGutter>({ right: 0, top: 0 });

/** The "Back to top" arrow's thresholds in screen heights (ruling 255, default to review). */
const TO_TOP_SHOW = 1;
const TO_TOP_HIDE = 0.5;

interface ScreenValue {
  /** Scroll so that this view sits near the top of the screen. */
  reveal: (view: HostInstance) => void;
}

const ScreenCtx = createContext<ScreenValue | null>(null);

/**
 * A tab's scrolling screen. Keyboard-aware (ruling 233): the focused field scrolls above the keyboard, which
 * edge-to-edge no longer does by resizing the window. Every screen gets the "Back to top" arrow (ruling 255): it
 * appears at the bottom center once scrolled past about one screen's height and hides again near the top.
 */
export function Screen({ children, overlay }: { children: ReactNode; overlay?: ReactNode }) {
  const scroll = useRef<KeyboardAwareScrollViewRef>(null);
  const content = useRef<HostInstance>(null);
  const gutter = useContext(PathGutterContext);
  const { height } = useWindowDimensions();
  const [toTop, setToTop] = useState(false);
  // Shown past one screen's height, hidden again within half a screen of the top (no flicker in between).
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      setToTop((shown) => (shown ? y > height * TO_TOP_HIDE : y > height * TO_TOP_SHOW));
    },
    [height],
  );
  const value = useMemo<ScreenValue>(
    () => ({
      reveal: (view) => {
        const inner = content.current;
        if (!inner) return;
        view.measureLayout(
          inner,
          (_x: number, y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - 24), animated: true }),
          () => {},
        );
      },
    }),
    [],
  );
  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
      <ScreenCtx.Provider value={value}>
        <KeyboardAwareScrollView ref={scroll} contentContainerStyle={s.scrollOuter} keyboardShouldPersistTaps="handled" bottomOffset={24} onScroll={onScroll} scrollEventThrottle={100}>
          <View ref={content} style={[s.scroll, { paddingRight: 16 + gutter.right, paddingTop: 16 + gutter.top }]}>
            {children}
          </View>
        </KeyboardAwareScrollView>
      </ScreenCtx.Provider>
      {toTop ? (
        <View pointerEvents="box-none" style={s.toTopWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to top"
            hitSlop={6}
            onPress={() => scroll.current?.scrollTo({ y: 0, animated: true })}
            style={({ pressed }) => [s.toTop, pressed && { opacity: 0.7 }]}
          >
            <Text style={s.toTopArrow}>↑</Text>
          </Pressable>
        </View>
      ) : null}
      {/* A screen's own floating layer (the Tasks "+" and its sheets, ruling 257), above the list. */}
      {overlay}
    </SafeAreaView>
  );
}

/** Wraps an item a form may create: when the spotlight names it, it scrolls into view and glows gold for a moment. */
export function Spot({ id, children }: { id: string; children: ReactNode }) {
  const { target } = useContext(SpotlightCtx);
  const screen = useContext(ScreenCtx);
  const ref = useRef<HostInstance>(null);
  const [glow] = useState(() => new Animated.Value(0));
  const done = useRef(0);
  const seq = target !== null && target.id === id ? target.seq : null;
  useEffect(() => {
    if (seq === null || done.current === seq) return;
    // After the first layout pass, so the position is known.
    const t = setTimeout(() => {
      if (!ref.current) return;
      done.current = seq;
      screen?.reveal(ref.current);
      glow.setValue(1);
      Animated.timing(glow, { toValue: 0, duration: 1600, delay: 300, useNativeDriver: false }).start();
    }, 60);
    return () => clearTimeout(t);
  }, [seq, screen, glow]);
  const borderColor = glow.interpolate({ inputRange: [0, 1], outputRange: ["rgba(201,162,39,0)", "rgba(201,162,39,1)"] });
  return (
    <Animated.View ref={ref} collapsable={false} style={{ borderRadius: 12, borderWidth: 2, borderColor, margin: -2 }}>
      {children}
    </Animated.View>
  );
}

export function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={s.card}>
      {title ? (
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function T({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[s.text, muted && s.muted, style]}>{withAmounts(children)}</Text>;
}

/**
 * A Qi or gold amount (ruling 251): the qi.png or gold.png icon (ruling 214), then the number, inline in any text,
 * so every screen shows amounts the same way. A number is shown with `digits` decimals ("+" first when `sign`).
 * Screen readers hear "12.5 Qi". The word is the fallback when the icon is missing.
 */
export function Amount({ kind, value, digits = 1, sign = false, size = 16 }: { kind: "qi" | "gold"; value: number | string; digits?: number; sign?: boolean; size?: number }) {
  const n = typeof value === "number" ? `${sign && value > 0 ? "+" : ""}${value.toFixed(digits)}` : value;
  const word = kind === "qi" ? "Qi" : "gold";
  const src = ICON_FILES[kind];
  return (
    <Text accessibilityLabel={`${n} ${word}`}>
      {src ? <Image accessibilityIgnoresInvertColors source={src} style={{ width: size, height: size }} resizeMode="contain" /> : null}
      {src ? `\u2009${n}` : `${n} ${word}`}
    </Text>
  );
}

/** "12.5 Qi", "+3 gold", "1,400 Qi" inside a sentence: the number and the word that follows it. Percentages don't match. */
const AMOUNT = /([+\u2212-]?\d[\d,]*(?:\.\d+)?) (Qi|gold)\b/g;

/** Text with every "N Qi" and "N gold" drawn as an <Amount> (ruling 251); anything else is returned as it was. */
export function withAmounts(children: ReactNode): ReactNode {
  if (typeof children === "string") {
    if (!AMOUNT.test(children)) return children;
    AMOUNT.lastIndex = 0;
    const out: ReactNode[] = [];
    let last = 0;
    for (const m of children.matchAll(AMOUNT)) {
      if (m.index > last) out.push(children.slice(last, m.index));
      out.push(<Amount key={m.index} kind={m[2] === "Qi" ? "qi" : "gold"} value={m[1]!} />);
      last = m.index + m[0].length;
    }
    if (last < children.length) out.push(children.slice(last));
    return out;
  }
  if (Array.isArray(children)) return Children.map(children, (c) => (isValidElement(c) ? c : withAmounts(c)));
  return children;
}

/** A horizontal meter, 0..1, with optional threshold ticks (also 0..1). */
export function Meter({ value, color = C.gold, ticks = [] }: { value: number; color?: string; ticks?: number[] }) {
  const pct = `${Math.max(0, Math.min(1, value)) * 100}%` as const;
  return (
    <View style={s.meter}>
      <View style={[s.meterFill, { width: pct, backgroundColor: color }]} />
      {ticks.map((t) => (
        <View key={t} style={[s.tick, { left: `${t * 100}%` as const }]} />
      ))}
    </View>
  );
}

/** `warning`: a solid red button for a choice that starts a fight (ruling 254: identifying a heart demon). */
export function Button({ label, onPress, kind = "primary", disabled }: { label: string; onPress: () => void; kind?: "primary" | "ghost" | "danger" | "warning"; disabled?: boolean }) {
  // The accessible name stays the plain label ("Buy (40 gold)"); the amounts are drawn with their icons.
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.btn, kind === "ghost" && s.btnGhost, kind === "danger" && s.btnDanger, kind === "warning" && s.btnWarning, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Text style={[s.btnText, kind === "warning" ? { color: "#fff" } : kind !== "primary" && { color: kind === "danger" ? C.danger : C.text }]}>{withAmounts(label)}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  const { label, ...rest } = props;
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={C.muted} style={s.input} {...rest} />
    </View>
  );
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <View style={s.seg}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} style={[s.segItem, o.value === value && s.segActive]}>
          <Text style={[s.btnText, { color: o.value === value ? C.bg : C.text, textAlign: "center" }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** One-line feedback after an action (System message or a rule violation). */
export function Note({ text, error }: { text: string | null; error?: boolean }) {
  if (!text) return null;
  return <Text style={[s.text, { color: error ? C.danger : C.good }]}>{withAmounts(text)}</Text>;
}

export function Row({ children, gap = 8 }: { children: ReactNode; gap?: number }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap }}>{children}</View>;
}

/** "in 3 h", "in 2 days", "5 min ago". */
export function relative(at: number, now: number): string {
  const d = at - now;
  const abs = Math.abs(d);
  const unit = abs < 3_600_000 ? [60_000, "min"] : abs < 172_800_000 ? [3_600_000, "h"] : [86_400_000, "days"];
  const n = Math.round(abs / (unit[0] as number));
  return d >= 0 ? `in ${n} ${unit[1]}` : `${n} ${unit[1]} ago`;
}

export const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** "core_formation" -> "Core formation". */
export const words = (id: string) => cap(id.replace(/_/g, " "));

/**
 * An on/off option (ruling 239): a button, gold when on, outlined when off, with no checkbox.
 * Every checkbox-style choice uses it; picking one of many stays a Chip or Segmented.
 */
export function Toggle({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: !!disabled }}
      onPress={() => onChange(!on)}
      disabled={disabled}
      style={({ pressed }) => [s.btn, !on && s.btnGhost, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Text style={[s.btnText, !on && { color: C.text }]}>{label}</Text>
    </Pressable>
  );
}

/** A small toggle, for picking one of many options that don't fit a segmented control. */
export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && { color: C.bg }]}>{label}</Text>
    </Pressable>
  );
}

/** A local date and time, short. */
export const when = (at: number) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** The end of the local day `days` days from now (a deadline the user reads as "in N days"). */
export function endOfDayIn(days: number, from = now()): number {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 0, 0);
  return d.getTime();
}

/** A positive whole number typed into a field, or null. */
export function wholeNumber(text: string): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** "HH:MM" to minutes after midnight, or null. */
export function parseClock(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  // The floating Trials, Body and Soul buttons sit at the top right since ruling 250: the end needs no extra room.
  scrollOuter: { paddingBottom: 24 },
  scroll: { padding: 16, gap: 14, maxWidth: 640, width: "100%", alignSelf: "center" },
  // Bottom center, above the tab bar: clear of the Tasks "+" (bottom right) and the path buttons (top right).
  toTopWrap: { position: "absolute", left: 0, right: 0, bottom: 16, alignItems: "center" },
  toTop: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.card,
    borderWidth: 2,
    borderColor: C.gold,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  toTopArrow: { color: C.gold, fontSize: 22, fontWeight: "800", lineHeight: 26 },
  bannerWrap: { position: "absolute", left: 12, right: 12, alignItems: "center" },
  banner: { maxWidth: 616, width: "100%", backgroundColor: C.card, borderColor: C.gold, borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  bannerCelebrate: { borderWidth: 2, shadowColor: C.gold, shadowOpacity: 0.8, shadowRadius: 12, elevation: 8 },
  bannerLabel: { color: C.gold, fontSize: 11, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
  card: { backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 14, gap: 10 },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { color: C.gold, fontSize: 13, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" },
  text: { color: C.text, fontSize: 15, lineHeight: 21 },
  muted: { color: C.muted, fontSize: 13 },
  label: { color: C.muted, fontSize: 12 },
  meter: { height: 10, borderRadius: 5, backgroundColor: C.border, overflow: "hidden" },
  meterFill: { height: "100%", borderRadius: 5 },
  tick: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: C.bg },
  btn: { backgroundColor: C.gold, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14, alignItems: "center" },
  btnGhost: { backgroundColor: "transparent", borderWidth: 1, borderColor: C.border },
  btnDanger: { backgroundColor: "transparent", borderWidth: 1, borderColor: C.danger },
  btnWarning: { backgroundColor: "#b83a3a" },
  btnText: { color: C.bg, fontWeight: "700", fontSize: 14 },
  input: { color: C.text, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10, fontSize: 15 },
  seg: { flexDirection: "row", borderWidth: 1, borderColor: C.border, borderRadius: 10, overflow: "hidden" },
  segItem: { flex: 1, paddingVertical: 8, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  segActive: { backgroundColor: C.gold },
  chip: { borderWidth: 1, borderColor: C.border, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12 },
  chipOn: { backgroundColor: C.gold, borderColor: C.gold },
  chipText: { color: C.text, fontSize: 13, fontWeight: "600" },
});
