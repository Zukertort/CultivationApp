/**
 * Trials, Body and Soul as floating buttons (rulings 210, 250): eight tabs crowded the phone's tab bar, so these
 * three left it. They are still tab routes (without a button in the bar), so every screen and link that navigates
 * to them is unchanged. Since ruling 250 they sit at the top right, below the status bar, where a thumb doesn't
 * hit them by accident, under a small Qi toggle that collapses them into it and expands them again. The choice is
 * a device setting (meta `path_buttons_collapsed`), not an event. While they are expanded, every Screen keeps a
 * right gutter free (PathGutterContext in ui.tsx), so nothing right-aligned sits under them; collapsed, only the toggle's corner.
 * The icons are nav_trials, nav_body and nav_soul (ruling 214); the emojis remain as the fallback.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { router, usePathname, type Href } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMeta, setMeta } from "./db";
import { Icon, type IconName } from "./icons";
import { C, PathGutterContext, type PathGutter } from "./ui";

const PATHS: { href: Href; path: string; label: string; icon: IconName; emoji: string }[] = [
  { href: "/trials", path: "/trials", label: "Trials", icon: "nav_trials", emoji: "⚡" },
  { href: "/body", path: "/body", label: "Body", icon: "nav_body", emoji: "💪" },
  { href: "/soul", path: "/soul", label: "Soul", icon: "nav_soul", emoji: "😇" },
];

const COLLAPSED_KEY = "path_buttons_collapsed";
/** The column's distance from the right edge and below the status bar. */
const EDGE = 8;
const TOGGLE = 36;
const SIZE = 46;
const GAP = 8;

interface PathButtonsValue {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  gutter: PathGutter;
  /** How many sheets are open: the column hides while one covers the screen (ruling 257). */
  hiders: number;
  setHiders: (f: (n: number) => number) => void;
}

const Ctx = createContext<PathButtonsValue | null>(null);

/** Holds the collapsed choice, read once from the device and written on every change. */
export function PathButtonsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [collapsed, setState] = useState(false);
  const [hiders, setHiders] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getMeta(db, COLLAPSED_KEY)
      .then((v) => {
        if (!cancelled) setState(v === "1");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [db]);
  const setCollapsed = useCallback(
    (c: boolean) => {
      setState(c);
      setMeta(db, COLLAPSED_KEY, c ? "1" : "0").catch(() => undefined);
    },
    [db],
  );
  const value = useMemo<PathButtonsValue>(
    () => ({ collapsed, setCollapsed, gutter: collapsed ? { right: 0, top: TOGGLE + GAP } : { right: SIZE + EDGE, top: 0 }, hiders, setHiders }),
    [collapsed, setCollapsed, hiders],
  );
  return (
    <Ctx.Provider value={value}>
      <PathGutterContext.Provider value={value.gutter}>{children}</PathGutterContext.Provider>
    </Ctx.Provider>
  );
}

/** Hides the path buttons while the caller is mounted (a sheet over the screen). */
export function useHidePathButtons() {
  const setHiders = useContext(Ctx)?.setHiders;
  useEffect(() => {
    if (!setHiders) return;
    setHiders((n) => n + 1);
    return () => setHiders((n) => n - 1);
  }, [setHiders]);
}

export function PathButtons() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const ctx = useContext(Ctx);
  if (!ctx || ctx.hiders > 0) return null;
  const { collapsed, setCollapsed } = ctx;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", right: EDGE, top: insets.top + EDGE, gap: GAP, alignItems: "center" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={collapsed ? "Show Trials, Body and Soul" : "Hide Trials, Body and Soul"}
        accessibilityState={{ expanded: !collapsed }}
        onPress={() => setCollapsed(!collapsed)}
        hitSlop={6}
        style={({ pressed }) => [round(TOGGLE), { borderColor: collapsed ? C.gold : C.border, opacity: pressed ? 0.7 : 1 }]}
      >
        <Icon name="qi" size={22} fallback="☯" />
      </Pressable>
      {collapsed
        ? null
        : PATHS.map((p) => {
            const active = pathname === p.path;
            return (
              <Pressable
                key={p.path}
                accessibilityRole="button"
                accessibilityLabel={p.label}
                accessibilityState={{ selected: active }}
                onPress={() => router.navigate(p.href)}
                style={({ pressed }) => [round(SIZE), { borderColor: active ? C.gold : C.border, opacity: pressed ? 0.7 : 1 }]}
              >
                <Icon name={p.icon} size={28} fallback={p.emoji} />
              </Pressable>
            );
          })}
    </View>
  );
}

const round = (size: number) => ({
  width: size,
  height: size,
  borderRadius: size / 2,
  alignItems: "center" as const,
  justifyContent: "center" as const,
  backgroundColor: C.card,
  borderWidth: 2,
  elevation: 6,
  shadowColor: "#000",
  shadowOpacity: 0.4,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 3 },
});
