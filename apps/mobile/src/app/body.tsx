import { useState } from "react";
import * as Crypto from "expo-crypto";
import { RULES_V1 } from "@cultivation/rules";
import type { BodyActivityKind } from "@cultivation/schema";
import { GoldenTicketsCard } from "../features/roulette";
import { NewSkillCard, PoseCard, SkillsCard } from "../features/skills";
import { useStore, type LogResult } from "../lib/store";
import { Button, Card, Field, Meter, Note, Row, Screen, Segmented, Spot, T, cap, useSpotlight } from "../lib/ui";

export default function Body() {
  const { state, log } = useStore();
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const c = state.companion;
  const capacity = RULES_V1.tiers[c.tier].capacity;
  const activities = Object.entries(state.activities);

  const logActivity = async (activityId: string, label: string) => {
    const r = await log({ type: "BodyActivityLogged", activityId });
    setNote(r.ok ? { text: `${label}: ${describe(r)}`, error: false } : { text: r.message, error: true });
  };

  return (
    <Screen>
      <Card title="Companion" right={<T>{cap(c.tier)}</T>}>
        <Meter value={c.food / capacity} />
        <T muted>
          {Math.floor(c.food)} / {capacity} treats · full promotes, empty demotes{c.tier === "turtle" ? " (the Turtle never leaves)" : ""}
        </T>
      </Card>

      <GoldenTicketsCard />

      <Card title="Log training">
        {activities.length === 0 ? <T muted>Define an exercise or a routine below first.</T> : null}
        {activities.map(([id, a]) => (
          <Spot key={id} id={id}>
            <Row>
              <Button label={`Log ${a.name}`} onPress={() => void logActivity(id, a.name)} />
              <T muted>{a.kind}</T>
            </Row>
          </Spot>
        ))}
        <Note text={note?.text ?? null} error={note?.error} />
      </Card>

      <NewActivityCard />

      <PoseCard />
      <SkillsCard />
      <NewSkillCard />
    </Screen>
  );
}

/** Define an exercise or a routine; closes on save and points at the new one (ruling 228). */
function NewActivityCard() {
  const { log } = useStore();
  const spotlight = useSpotlight();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<BodyActivityKind>("routine");
  const [error, setError] = useState<string | null>(null);
  if (!open) return <Button label="New exercise or routine" kind="ghost" onPress={() => setOpen(true)} />;

  const define = async () => {
    const activityId = Crypto.randomUUID();
    const r = await log({ type: "BodyActivityDefined", activityId, name: name.trim(), kind });
    if (!r.ok) return setError(r.message);
    setOpen(false);
    setName("");
    setError(null);
    spotlight(activityId, `${cap(kind)} "${name.trim()}" defined.`);
  };

  return (
    <Card title="New exercise or routine">
      <T muted>Exercises give 10 treats; routines 200 (at most 2 count per day). To make one harder, define a new version, e.g. &quot;BJJ II&quot;.</T>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: "routine", label: "Routine" },
          { value: "exercise", label: "Exercise" },
        ]}
      />
      <Field label="Name" value={name} onChangeText={setName} maxLength={80} placeholder="BJJ class" />
      <Note text={error} error />
      <Row>
        <Button label="Define" onPress={() => void define()} disabled={!name.trim()} />
        <Button label="Close" kind="ghost" onPress={() => setOpen(false)} />
      </Row>
    </Card>
  );
}

/** System message for a logged activity, from the state before and after. */
function describe(r: Extract<LogResult, { ok: true }>): string {
  const gold = r.after.gold - r.before.gold;
  const parts = [gold > 0 ? `+${gold.toFixed(1)} gold` : "no payout (daily routine cap reached)"];
  if (r.after.companion.tier !== r.before.companion.tier) parts.push(`the companion is now a ${cap(r.after.companion.tier)}!`);
  else parts.push(`${Math.floor(r.after.companion.food)} treats`);
  if (r.after.goldenTickets > r.before.goldenTickets) parts.push("a golden ticket!");
  return parts.join(", ");
}

export { ScreenErrorBoundary as ErrorBoundary } from "../lib/error-boundary";
