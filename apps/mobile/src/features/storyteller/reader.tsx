/** One book, a chapter at a time: full screen, keeping the place (ruling 263). */
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Platform, ScrollView, View, type ScrollViewInstance } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { chapterText } from "@cultivation/narrative";
import { Markdown } from "../../lib/markdown";
import { useHidePathButtons } from "../../lib/path-buttons";
import { useStore } from "../../lib/store";
import { Button, C, Row, T, words } from "../../lib/ui";
import type { Book } from "./shelf";

export interface Place {
  week: string;
  y: number;
}

export function BookReader({ book, start, onPlace, onClose }: { book: Book; start: Place; onPlace: (p: Place) => void; onClose: () => void }) {
  useHidePathButtons();
  const { state } = useStore();
  const [week, setWeek] = useState(start.week);
  const scroll = useRef<ScrollViewInstance>(null);
  // Where to scroll once the text is laid out: the saved place at first, the top after turning a page.
  const goal = useRef(start.y);
  const y = useRef(start.y);
  const i = book.chapters.findIndex((c) => c.week === week);
  const c = book.chapters[i];

  const leave = () => {
    onPlace({ week, y: y.current });
    onClose();
  };
  const left = useRef(leave);
  useEffect(() => {
    left.current = leave;
  });
  // Going to another tab closes the book, its place kept: left open, it would hide that tab's buttons and take its back button.
  useFocusEffect(
    useCallback(() => {
      const sub =
        Platform.OS === "web"
          ? null
          : BackHandler.addEventListener("hardwareBackPress", () => {
              left.current();
              return true;
            });
      return () => {
        sub?.remove();
        left.current();
      };
    }, []),
  );

  const turn = (to: number) => {
    const next = book.chapters[to];
    if (!next) return;
    goal.current = 0;
    y.current = 0;
    setWeek(next.week);
    onPlace({ week: next.week, y: 0 });
  };
  if (!c) return null;
  const text = chapterText(book.files, week);
  const told = c.event.tribulationIds.flatMap((id) => (state.tribulations.items[id]?.completedAt != null ? [state.tribulations.items[id]!.title] : []));
  const pages = (
    <Row>
      <Button label="← Earlier" kind="ghost" disabled={i === 0} onPress={() => turn(i - 1)} />
      <Button label="Later →" kind="ghost" disabled={i === book.chapters.length - 1} onPress={() => turn(i + 1)} />
      <Button label="Close the book" kind="ghost" onPress={leave} />
    </Row>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top", "left", "right"]}>
      <ScrollView
        key={week}
        ref={scroll}
        scrollEventThrottle={200}
        onScroll={(e) => {
          y.current = e.nativeEvent.contentOffset.y;
        }}
        // Momentum or a lifted finger: the place is kept even if the app is closed from here.
        onMomentumScrollEnd={() => onPlace({ week, y: y.current })}
        onScrollEndDrag={() => onPlace({ week, y: y.current })}
        onContentSizeChange={() => {
          if (goal.current > 0) scroll.current?.scrollTo({ y: goal.current, animated: false });
          goal.current = 0;
        }}
        contentContainerStyle={{ padding: 24, gap: 14, maxWidth: 640, width: "100%", alignSelf: "center" }}
      >
        {pages}
        <T muted>{`${book.closed ? `Journey ${book.journey} · ` : ""}Chapter ${i + 1} of ${book.chapters.length} · week of ${week} · ${words(c.event.tone)}`}</T>
        {text === null ? <T muted>{`"${c.title}": this chapter's text is missing from this phone.`}</T> : <Markdown text={text} />}
        {told.length > 0 && !book.closed ? (
          <View style={{ gap: 6 }}>
            <T muted>{`Tells of ${told.map((t) => `"${t}"`).join(", ")}.`}</T>
            <Button
              label="See them in the Hall of Fame"
              kind="ghost"
              onPress={() => router.navigate("/hall")}
            />
          </View>
        ) : null}
        {pages}
      </ScrollView>
    </SafeAreaView>
  );
}
