/**
 * The scripture reader: a full-screen page over the tabs. A canonical
 * scripture opens by itself at its moment (the vow, a breakthrough, a realm's
 * first completed tribulation), under the breakthrough cinematic, so it shows
 * as the scene fades. Opening one for the first time logs ScriptureRead
 * (ruling 278), which is also what keeps it from opening by itself twice.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BackHandler, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DAY } from "@cultivation/rules";
import { useStore } from "../../lib/store";
import { Button, C, T } from "../../lib/ui";
import { SHOWN, type ShownScripture } from "./catalog";

const ReaderContext = createContext<(id: string) => void>(() => {});
/** Opens a scripture by id. */
export const useReader = () => useContext(ReaderContext);

export function ScriptureReader({ children }: { children: ReactNode }) {
  const { state, now, ready, log } = useStore();
  const [manual, setManual] = useState<string | null>(null);
  // Closed in this session: a moment's scripture doesn't reopen while its reading is being saved.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const { unlocked, read } = state.scriptures;

  // Only a fresh unlock opens by itself: an older journey's unlocks wait in the Store.
  const moment = ready
    ? SHOWN.find((x) => {
        const at = unlocked[x.id];
        return x.kind === "canonical" && at !== undefined && now - at < DAY && read[x.id] === undefined && !closed.has(x.id);
      })
    : undefined;
  // Held while open: logging the reading would otherwise close it.
  const [auto, setAuto] = useState<string | null>(null);
  const momentId = moment?.id ?? null;
  if (auto === null && manual === null && momentId !== null) setAuto(momentId);

  const id = manual ?? auto;
  const open = SHOWN.find((x) => x.id === id) ?? null;
  const firstReading = open !== null && unlocked[open.id] !== undefined && read[open.id] === undefined;
  const openId = open?.id ?? null;
  useEffect(() => {
    if (openId !== null && firstReading) void log({ type: "ScriptureRead", scriptureId: openId });
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = useCallback(() => {
    if (id !== null) setClosed((s) => new Set(s).add(id));
    setManual(null);
    setAuto(null);
  }, [id]);
  useEffect(() => {
    if (openId === null || Platform.OS === "web") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [openId, close]);

  const value = useMemo(() => (x: string) => setManual(x), []);
  return (
    <ReaderContext.Provider value={value}>
      {children}
      {open ? <Page scripture={open} onClose={close} /> : null}
    </ReaderContext.Provider>
  );
}

function Page({ scripture, onClose }: { scripture: ShownScripture; onClose: () => void }) {
  return (
    // Below the breakthrough cinematic (zIndex 100).
    <View style={[StyleSheet.absoluteFill, { zIndex: 90, elevation: 20, backgroundColor: C.bg }]} accessibilityViewIsModal>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView key={scripture.id} contentContainerStyle={{ padding: 24, gap: 14, maxWidth: 640, width: "100%", alignSelf: "center" }}>
          <T muted style={{ letterSpacing: 2, textAlign: "center" }}>{scripture.kind === "fragment" ? "FRAGMENT OF THE OLD WORLD" : "SCRIPTURE"}</T>
          <T style={{ color: C.gold, fontSize: 26, lineHeight: 34, fontWeight: "800", textAlign: "center" }}>{scripture.title}</T>
          <Markdown text={scripture.text} />
          <Button label="Close the scroll" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** The little Markdown the texts use: paragraphs, headings, rules, quotes, *italic* and **bold**. */
function Markdown({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((raw, i) => {
        const block = raw.trim();
        if (/^(-{3,}|\*{3,}|(\* ){2,}\*)$/.test(block)) return <View key={i} style={{ height: 1, backgroundColor: C.border, marginVertical: 8 }} />;
        const heading = /^#{1,6} +(.*)$/.exec(block);
        if (heading) return <T key={i} style={{ color: C.gold, fontSize: 18, lineHeight: 26, fontWeight: "700" }}>{inline(heading[1]!)}</T>;
        const quote = block.startsWith(">");
        // A single line break joins, except after a backslash or two spaces (verse).
        const body = block.replace(/^> ?/gm, "").replace(/(?: {2,}|\\)\n/g, "\u2028").replace(/\n/g, " ").replace(/\u2028/g, "\n");
        return <T key={i} style={{ fontSize: 17, lineHeight: 27, ...(quote ? { paddingLeft: 16, color: C.muted } : {}) }}>{inline(body)}</T>;
      })}
    </>
  );
}

function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((p, i) =>
    p.startsWith("**") && p.length > 4 ? (
      <Text key={i} style={{ fontWeight: "800" }}>{p.slice(2, -2)}</Text>
    ) : p.startsWith("*") && p.length > 2 ? (
      <Text key={i} style={{ fontStyle: "italic" }}>{p.slice(1, -1)}</Text>
    ) : (
      p
    ),
  );
}
