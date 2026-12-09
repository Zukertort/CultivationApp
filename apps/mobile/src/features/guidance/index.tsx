/**
 * The Cultivator Guidance box on Home (ruling 229): the most urgent thing the
 * avatar would say, in its own voice, with "and N more". It is derived from
 * the state (no events); the lines come through the advisor (ruling 184).
 * Tapping a line opens the screen that fixes it.
 */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { guidanceSituations, type GuidanceSituation } from "@cultivation/rules";
import { GUIDANCE_DEFAULT, useAdvice } from "../../lib/advisor";
import { useStore } from "../../lib/store";
import { C } from "../../lib/ui";

/** The screen that fixes each situation. */
const TARGET: Record<GuidanceSituation["kind"], Href> = {
  discipline_missing: "/trials",
  tribulation_near: "/trials",
  gear_breaking: "/store",
  no_demon: "/soul",
  demon_rising: "/soul",
  companion_hungry: "/tasks",
  claim_ready: "/trials",
  step_ahead: "/trials",
  no_tribulations: "/trials",
  no_tasks: "/tasks",
  paths_undecided: "/realm",
  stale_task: "/tasks",
  armor_care: "/store",
  timed_task: "/tasks",
};

export function GuidanceBox() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const situations = guidanceSituations(state);
  const key = JSON.stringify(situations);
  const lines = useAdvice((a) => a.guidance(situations), key);
  if (lines === null) return null;
  const rows = situations.length ? situations.map((g, i) => ({ text: lines[i] ?? "", target: TARGET[g.kind] as Href | null })) : [{ text: lines[0] ?? GUIDANCE_DEFAULT, target: null }];
  const shown = open ? rows : rows.slice(0, 1);
  const more = rows.length - 1;
  return (
    <View accessibilityLabel="Cultivator Guidance" style={{ backgroundColor: C.card, borderColor: C.gold, borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 }}>
      <Text style={{ color: C.gold, fontWeight: "800", letterSpacing: 1, fontSize: 12 }}>CULTIVATOR GUIDANCE</Text>
      {shown.map((r, i) => (
        <Pressable key={i} accessibilityRole={r.target ? "link" : "text"} disabled={!r.target} onPress={() => r.target && router.navigate(r.target)}>
          <Text style={{ color: C.text, fontSize: i === 0 ? 16 : 14, fontStyle: "italic" }}>{`“${r.text}”`}</Text>
          {r.target && i === 0 ? <Text style={{ color: C.muted, fontSize: 12 }}>Tap to see to it</Text> : null}
        </Pressable>
      ))}
      {more > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => setOpen(!open)}>
          <Text style={{ color: C.gold, fontWeight: "700" }}>{open ? "Show only the first" : `and ${more} more`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
