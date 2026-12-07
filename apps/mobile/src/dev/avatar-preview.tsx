/**
 * DEV ONLY. The avatar preview (ruling 214), opened from the dev panel while
 * admin mode is on: the image renderer on a made-up model, with a row per
 * layer to step through every class, armor, weapon and its realm tint,
 * companion, soul color, the scales and wings, the halo and the rest and death
 * marks, so the layering can be checked on the phone in one place. "Play
 * through" steps one row at a time on its own. Changes play the avatar's
 * animations as they would in the game. Nothing is logged.
 */
import { useEffect, useRef, useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GEAR_REALMS, RULES_V1, SOUL_COLORS, TIERS, type GearRealm, type SoulColor, type Tier } from "@cultivation/rules";
import { ClassId } from "@cultivation/schema";
import { IMAGE_RENDERER, avatarEvents, type AvatarEvent, type AvatarModel } from "../features/avatar";
import { Button, C, Card, Chip, Row, T, cap, words } from "../lib/ui";

type Choice<V> = { label: string; values: readonly V[]; show: (v: V) => string };

const CLASSES: readonly (ClassId | null)[] = [null, ...ClassId.options];
const ARMOR = [null, "robe", "shop", "legendary"] as const;
const WEAPON = [null, "shop", "legendary"] as const;
const POSES: readonly string[] = RULES_V1.poses.map((p) => p.name);

interface Pick {
  classId: ClassId | null;
  pose: string;
  armor: (typeof ARMOR)[number];
  weapon: (typeof WEAPON)[number];
  gearRealm: GearRealm;
  tier: Tier;
  soulColor: SoulColor;
  scales: number;
  wings: boolean;
  halo: boolean;
  food: number;
  resting: AvatarModel["resting"];
  dead: boolean;
}

const START: Pick = { classId: null, pose: POSES[0]!, armor: "robe", weapon: "shop", gearRealm: "nascent_soul", tier: "lion", soulColor: "golden", scales: 0, wings: false, halo: false, food: 1, resting: null, dead: false };

const ROWS: { [K in keyof Pick]: Choice<Pick[K]> } = {
  classId: { label: "Class", values: CLASSES, show: (v) => (v ? cap(v) : "None") },
  pose: { label: "Pose (emblem)", values: POSES, show: (v) => cap(v) },
  armor: { label: "Armor", values: ARMOR, show: (v) => (v ? cap(v) : "None") },
  weapon: { label: "Weapon", values: WEAPON, show: (v) => (v ? cap(v) : "None") },
  gearRealm: { label: "Gear realm (tint)", values: GEAR_REALMS, show: (v) => words(v) },
  tier: { label: "Companion", values: TIERS, show: (v) => cap(v) },
  soulColor: { label: "Soul color", values: SOUL_COLORS, show: (v) => cap(v) },
  scales: { label: "Dragon scales", values: [0, 1, 3, 6], show: (v) => String(v) },
  wings: { label: "Wings", values: [false, true], show: (v) => (v ? "On" : "Off") },
  halo: { label: "Halo", values: [false, true], show: (v) => (v ? "On" : "Off") },
  food: { label: "Companion meter", values: [1, 0.5, 0.1], show: (v) => `${Math.round(v * 100)}%` },
  resting: { label: "Rest", values: [null, "closed_door", "vacation"], show: (v) => (v ? words(v) : "None") },
  dead: { label: "Dead", values: [false, true], show: (v) => (v ? "Yes" : "No") },
};

/** The rows "Play through" steps, in order, one full cycle each. */
const PLAY: (keyof Pick)[] = ["classId", "armor", "weapon", "gearRealm", "tier", "soulColor", "wings"];

function modelOf(p: Pick): AvatarModel {
  const realm = p.gearRealm;
  return {
    name: "Preview",
    realm,
    level: null,
    classId: p.classId,
    pose: p.pose,
    soulColor: p.soulColor,
    halo: p.halo,
    armor: p.armor ? { kind: p.armor, realm, name: null } : null,
    weapon: p.weapon ? { kind: p.weapon, realm, name: null } : null,
    scales: p.wings ? 0 : p.scales,
    wings: p.wings,
    dead: p.dead,
    resting: p.resting,
    tier: p.tier,
    food: p.food,
  };
}

function next<V>(values: readonly V[], v: V): V {
  return values[(values.indexOf(v) + 1) % values.length]!;
}

function Preview({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [pick, setPick] = useState<Pick>(START);
  const [playing, setPlaying] = useState(false);
  const step = useRef({ row: 0, n: 0 });

  const model = modelOf(pick);
  const prev = useRef<AvatarModel | null>(null);
  const [queue, setQueue] = useState<AvatarEvent[]>([]);
  const key = JSON.stringify(model);
  useEffect(() => {
    const events = avatarEvents(prev.current, model);
    prev.current = model;
    if (events.length > 0) setQueue((q) => [...q, ...events]);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const row = PLAY[step.current.row]!;
      const values = ROWS[row].values as readonly unknown[];
      setPick((p) => ({ ...p, [row]: next(values, p[row]) }));
      if (++step.current.n >= values.length) step.current = { row: (step.current.row + 1) % PLAY.length, n: 0 };
    }, 1500);
    return () => clearInterval(id);
  }, [playing]);

  const R = IMAGE_RENDERER.Component;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, gap: 12 }}>
      <Row>
        <T style={{ fontSize: 20, fontWeight: "800", flex: 1 }}>Avatar preview</T>
        <Button label="Close" kind="ghost" onPress={onClose} />
      </Row>
      <R model={model} size="full" event={queue[0] ?? null} onEventDone={() => setQueue((q) => q.slice(1))} />
      <View style={{ height: 8 }} />
      <R model={model} size="compact" event={null} onEventDone={() => undefined} />
      <Row>
        <Button label={playing ? "Stop" : "Play through"} onPress={() => setPlaying((on) => !on)} />
        <Button
          label="Reset"
          kind="ghost"
          onPress={() => {
            setPlaying(false);
            step.current = { row: 0, n: 0 };
            setPick(START);
          }}
        />
      </Row>
      {(Object.keys(ROWS) as (keyof Pick)[]).map((k) => {
        const row = ROWS[k] as Choice<unknown>;
        return (
          <Card key={k} title={row.label}>
            <Row>
              {row.values.map((v) => (
                <Chip key={String(v)} label={row.show(v)} on={pick[k] === v} onPress={() => setPick((p) => ({ ...p, [k]: v }))} />
              ))}
            </Row>
          </Card>
        );
      })}
    </ScrollView>
  );
}

/** The dev panel's button and the preview it opens. */
export function AvatarPreviewButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button label="Avatar preview" kind="ghost" onPress={() => setOpen(true)} />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        {open ? <Preview onClose={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}
