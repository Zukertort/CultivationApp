/**
 * What leaves the phone for a week's chapter, word for word (rulings 265,
 * 282, 289): the filtered request as the storyteller reads it. Building it
 * sends nothing.
 */
import { useMemo } from "react";
import { View } from "react-native";
import type { ChapterTone } from "@cultivation/schema";
import { weekFromMonday } from "@cultivation/rules";
import { buildRequest, weekPrompt } from "@cultivation/narrative";
import { useStore } from "../../lib/store";
import { C, T } from "../../lib/ui";

/** `sharing`: the toggles as they stand, or a try-out of others. */
export function WhatIsSent({ week, tone = "heroic", sharing }: { week: string; tone?: ChapterTone; sharing?: { body: boolean; soul: boolean } }) {
  const { events } = useStore();
  const text = useMemo(() => {
    try {
      return weekPrompt(buildRequest({ events, week: weekFromMonday(week)!, tone, source: "real", ...(sharing ? { sharing } : {}) }).request);
    } catch (e) {
      return `This week can't be prepared: ${e instanceof Error ? e.message : String(e)}`;
    }
  }, [events, week, tone, sharing]);
  return (
    <View style={{ gap: 6, borderLeftWidth: 2, borderLeftColor: C.border, paddingLeft: 10 }}>
      <T muted>Earlier chapters&apos; records go along too, only the parts drawn from what you share now.</T>
      <T style={{ fontSize: 13, lineHeight: 19 }}>{text}</T>
    </View>
  );
}
