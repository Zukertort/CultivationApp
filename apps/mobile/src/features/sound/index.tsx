/**
 * The sound registry (MVP item 11, ruling 209): which sound each game moment
 * plays. Logged events play by type (EVENT_SOUND); a new legendary item plays
 * "legendary" over anything else; the avatar's animations play theirs
 * (AVATAR_SOUND, used by the avatar feature's caller). <LogSounds> watches
 * the store's events and plays for the ones logged in this session, never
 * for the log loaded at start. The switch lives in Settings.
 */
import { useEffect, useRef } from "react";
import type { GameEventType } from "@cultivation/schema";
import { useSound, type SoundId } from "../../lib/sound";
import { useStore } from "../../lib/store";
import { Card, T, Toggle } from "../../lib/ui";

export const EVENT_SOUND: Partial<Record<GameEventType, SoundId>> = {
  MainTaskCompleted: "complete",
  MainTaskWorkedOn: "tap",
  MainDateMoved: "tap",
  MainTaskTimeSet: "tap",
  MainTaskWeekdaySet: "tap",
  MainDifficultyCalibrated: "tap",
  MainDescriptionAdded: "tap",
  MainDescriptionEdited: "tap",
  MainDescriptionCorrected: "tap",
  MainStressfulSet: "tap",
  MainQuestMemberAdded: "tap",
  MainQuestCancelled: "loss",
  BodyActivityLogged: "complete",
  SoulTaskLogged: "complete",
  SkillRankAchieved: "complete",
  SoulActivityDefined: "tap",
  SoulActivityArchived: "tap",
  CompanionPetted: "tap",
  TribulationDeclared: "tap",
  TribulationClaimed: "reward",
  TribulationCompleted: "reward",
  TribulationEvidenceAdded: "tap",
  DisciplinesStudied: "tap",
  OwnDisciplineNamed: "tap",
  OwnDisciplineDescribed: "tap",
  RouletteSpun: "spin",
  GearBought: "tap",
  GearRepaired: "tap",
  GearSold: "tap",
  PotionUsed: "tap",
  ScriptureBought: "tap",
  WearableUsed: "tap",
  TribulationSetLocked: "warning",
  Repented: "loss",
};

export const AVATAR_SOUND = { breakthrough: "breakthrough", level_up: "level_up", tier_change: "tier_change", color_change: "color_change" } as const satisfies Record<
  string,
  SoundId
>;

/** Plays the sound of each event logged in this session. */
export function LogSounds() {
  const { events, state, ready } = useStore();
  const { play } = useSound();
  const seen = useRef<number | null>(null);
  const legendary = useRef(0);
  useEffect(() => {
    if (!ready) return;
    const count = state.gear.legendary.filter((r) => r.itemId !== null).length;
    if (seen.current === null) {
      seen.current = events.length;
      legendary.current = count;
      return;
    }
    const fresh = events.slice(seen.current);
    seen.current = events.length;
    const gotLegendary = count > legendary.current;
    legendary.current = count;
    if (gotLegendary) return play("legendary");
    // The user's event, not the rolls the server-stand-in appended after it.
    const first = fresh.find((e) => EVENT_SOUND[e.type] !== undefined);
    // A stressful task conquered plays the reward (ruling 226).
    if (first?.type === "MainTaskCompleted" && state.main.tasks[first.taskId]?.stressful) return play("reward");
    // A paid rank-up plays the reward (ruling 253).
    if (first?.type === "SkillRankAchieved" && state.skills[first.skillId]?.rankPaidAt === first.at) return play("reward");
    if (first) play(EVENT_SOUND[first.type]!);
  }, [events, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function SoundSettings() {
  const { muted, setMuted, play } = useSound();
  return (
    <Card title="Sound">
      <T muted>{muted ? "Sound is off." : "Sound is on: placeholder tones until the real sounds arrive."}</T>
      <Toggle
        label={muted ? "Sound off" : "Sound on"}
        on={!muted}
        onChange={(on) => {
          setMuted(!on);
          if (on) play("tap");
        }}
      />
    </Card>
  );
}
