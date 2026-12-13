/**
 * The Tasks tab's floating "+" (ruling 257): bottom right above the tab bar, styled like the path buttons. A tap shows
 * "New task" and "New quest" (a tap outside closes them); each opens its form as a sheet over the list. Saving closes
 * the sheet and the spotlight points at the new item (ruling 228).
 */
import { useEffect, type ReactNode } from "react";
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useHidePathButtons } from "../../lib/path-buttons";
import { C } from "../../lib/ui";

const SIZE = 56;
const EDGE = 16;

/** The "+" and its two choices. `open` is the menu's state, kept by the screen. */
export function NewItemButton({ open, setOpen, onTask, onQuest }: { open: boolean; setOpen: (v: boolean) => void; onTask: () => void; onQuest: () => void }) {
  useBack(open, () => setOpen(false));
  return (
    <>
      {open ? <Pressable accessibilityRole="button" accessibilityLabel="Close the menu" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} /> : null}
      <View pointerEvents="box-none" style={s.fabWrap}>
        {open ? (
          <View style={s.menu}>
            <MenuItem label="New task" onPress={onTask} />
            <MenuItem label="New quest" onPress={onQuest} />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? "Close the new item menu" : "New task or quest"}
          onPress={() => setOpen(!open)}
          style={({ pressed }) => [s.fab, { borderColor: open ? C.gold : C.border, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={s.plus}>{open ? "×" : "+"}</Text>
        </Pressable>
      </View>
    </>
  );
}

function MenuItem({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.item, pressed && { opacity: 0.7 }]}>
      <Text style={s.itemText}>{label}</Text>
    </Pressable>
  );
}

/** A form as a sheet over the list: a dimmed backdrop (tap to close) and the form, scrollable above the keyboard. */
export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useBack(true, onClose);
  useHidePathButtons();
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close the form" style={[StyleSheet.absoluteFill, s.backdrop]} onPress={onClose} />
      <View style={s.sheet}>
        <View style={s.grip} />
        <KeyboardAwareScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled" bottomOffset={24}>
          {children}
        </KeyboardAwareScrollView>
      </View>
    </View>
  );
}

/** Android's back button closes the menu or the sheet first. */
function useBack(active: boolean, close: () => void) {
  useEffect(() => {
    if (!active || Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [active, close]);
}

const s = StyleSheet.create({
  fabWrap: { position: "absolute", right: EDGE, bottom: EDGE, alignItems: "flex-end", gap: 10 },
  fab: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.card,
    borderWidth: 2,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  plus: { color: C.gold, fontSize: 30, fontWeight: "700", lineHeight: 34 },
  menu: { gap: 8, alignItems: "flex-end" },
  item: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.gold,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  itemText: { color: C.text, fontSize: 16, fontWeight: "700" },
  backdrop: { backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "88%",
    backgroundColor: C.bg,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    borderColor: C.gold,
  },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginTop: 8 },
});
