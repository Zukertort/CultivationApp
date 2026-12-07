/**
 * Trials, Body and Soul as floating buttons at the bottom right (ruling 210):
 * eight tabs crowded the phone's tab bar, so these three left it. They are
 * still tab routes (without a button in the bar), so every screen and link that
 * navigates to them is unchanged. The icons are nav_trials, nav_body and
 * nav_soul (ruling 214); the emojis remain as the fallback.
 */
import { router, usePathname, type Href } from "expo-router";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "./icons";
import { C } from "./ui";

const PATHS: { href: Href; path: string; label: string; icon: IconName; emoji: string }[] = [
  { href: "/trials", path: "/trials", label: "Trials", icon: "nav_trials", emoji: "⚡" },
  { href: "/body", path: "/body", label: "Body", icon: "nav_body", emoji: "💪" },
  { href: "/soul", path: "/soul", label: "Soul", icon: "nav_soul", emoji: "😇" },
];

/** The tab bar's height without the inset (React Navigation's default). */
const TAB_BAR = 49;
const SIZE = 52;

export function PathButtons() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", right: 16, bottom: TAB_BAR + insets.bottom + 16, gap: 12 }}>
      {PATHS.map((p) => {
        const active = pathname === p.path;
        return (
          <Pressable
            key={p.path}
            accessibilityRole="button"
            accessibilityLabel={p.label}
            accessibilityState={{ selected: active }}
            onPress={() => router.navigate(p.href)}
            style={({ pressed }) => ({
              width: SIZE,
              height: SIZE,
              borderRadius: SIZE / 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: C.card,
              borderWidth: 2,
              borderColor: active ? C.gold : C.border,
              opacity: pressed ? 0.7 : 1,
              elevation: 6,
              shadowColor: "#000",
              shadowOpacity: 0.4,
              shadowRadius: 6,
              shadowOffset: { width: 0, height: 3 },
            })}
          >
            <Icon name={p.icon} size={32} fallback={p.emoji} />
          </Pressable>
        );
      })}
    </View>
  );
}
