/**
 * The integrity log (ruling 71's list, design "Integrity log"): every
 * override, criteria edit, deletion, self-reported claim, closure, repent,
 * death and the rest of the engine's flags, newest first, in plain words.
 * Shown to the cultivator, never penalized.
 */
import { View } from "react-native";
import type { CultivatorState, IntegrityFlag } from "@cultivation/rules";
import { useStore } from "../../lib/store";
import { C, Card, T, when, words } from "../../lib/ui";

const name = (state: CultivatorState, id: string) =>
  state.tribulations.items[id]?.title ?? state.main.tasks[id]?.name ?? state.main.quests[id]?.name ?? state.soul.demons[id]?.name ?? id;

/** One integrity-log entry in plain words. */
export function describeFlag(state: CultivatorState, f: IntegrityFlag): string {
  const n = name(state, f.id);
  switch (f.code) {
    case "archive_churn":
      return `"${n}" was archived and restored repeatedly`;
    case "tribulation_edited":
      return `Tribulation "${n}" edited (${f.detail ?? "priced"})`;
    case "tribulation_deleted":
      return `Tribulation "${n}" deleted (${f.detail ?? "priced"})`;
    case "tribulation_claimed":
      return `Tribulation "${n}" claimed under oath`;
    case "fast_track_claim":
      return `Tribulation "${n}" claimed on Foundation's fast track`;
    case "rest_near_tribulation":
      return `Closed-door rest started within 72 hours of "${n}"'s deadline`;
    case "closed_door_after_vacation":
      return "Closed-door rest started right after a vacation";
    case "realm_override":
      return `Realm override (step ${f.id})`;
    case "tribulation_closed":
      return `Tribulation "${n}" closed at no cost (${words(f.detail ?? "")})`;
    case "tribulation_faked":
      return `Tribulation "${n}" admitted as faked`;
    case "repented":
      return `Repented, leaving ${words(f.id)} (repent ${f.detail ?? "?"} there)`;
    case "repent_cycling":
      return `Repent cycling in ${words(f.id)} (${f.detail ?? "?"} repents)`;
    case "died":
      return `The avatar died (repent ${f.detail ?? "?"} in ${words(f.id)})`;
    case "revived":
      return `Revived by the quest "${n}"`;
    case "demon_deleted":
      return `Heart demon "${n}" deleted`;
    case "demon_renamed":
      return `Heart demon renamed to "${n}"`;
    case "own_discipline_renamed":
      return `Own discipline renamed from "${f.id}" to "${f.detail ?? "?"}"`;
    case "own_discipline_redefined":
      return `Own discipline "${f.id}" redefined: ${f.detail ?? "?"}`;
    case "description_corrected":
      return `The description of ${f.detail === "quest" ? "quest" : "task"} "${n}" corrected (the one-time fix; the old text stays in the log)`;
    case "quick_mastery":
      return `Skill "${state.skills[f.id]?.name ?? f.id}" mastered within 7 days of defining it`;
    case "date_churn":
      return `The date of ${f.detail === "quest" ? "quest" : "task"} "${n}" moved 3 or more times in 30 days`;
  }
}

/** The whole log, newest first, as a card (on Home, behind a button). */
export function IntegrityLogCard() {
  const { state } = useStore();
  const flags = [...state.main.flags].reverse();
  return (
      <Card title={`Integrity log (${flags.length})`}>
        <T muted>Everything here is shown to you and never penalized: it is the record you keep honest with.</T>
        {flags.length === 0 ? <T muted>Nothing logged yet.</T> : null}
        {flags.map((f, i) => (
          <View key={`${f.at}-${i}`} style={{ gap: 2, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.border, paddingTop: i === 0 ? 0 : 6 }}>
            <T>{describeFlag(state, f)}</T>
            <T muted>{when(f.at)}</T>
          </View>
        ))}
      </Card>
  );
}
