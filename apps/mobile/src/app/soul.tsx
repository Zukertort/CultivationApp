import { useState } from "react";
import { View } from "react-native";
import * as Crypto from "expo-crypto";
import { DAY, RULES_V1, demonCounts, demonDeletionPreview, localDay, newDemonPrompt, soulRollsLeft, type CultivatorState, type HeartDemon } from "@cultivation/rules";
import { useAdvice } from "../lib/advisor";
import { useStore } from "../lib/store";
import { Button, C, Card, Field, Meter, Note, Row, SOUL_HEX, Screen, Spot, T, Toggle, cap, relative, useSpotlight } from "../lib/ui";

const W = RULES_V1.soul.weakening;

export default function Soul() {
  const { state, now, log } = useStore();
  const soul = state.soul;
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const { created, defeated } = demonCounts(soul);
  const demons = Object.entries(soul.demons).sort(([, a], [, b]) => Number(a.defeated) - Number(b.defeated) || b.hp - a.hp);

  const logTask = async (taskId: string, label: string) => {
    const r = await log({ type: "SoulTaskLogged", taskId });
    setNote(r.ok ? { text: label, error: false } : { text: r.message, error: true });
  };

  return (
    <Screen>
      <Card title="Soul color">
        <Row gap={10}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: SOUL_HEX[soul.color], borderWidth: 1, borderColor: C.border }} />
          <T style={{ fontSize: 20, fontWeight: "800" }}>{cap(soul.color)}</T>
        </Row>
        <T muted>
          Judged at midnight. Any demon above 70% weakens the soul. {created} identified, {defeated} defeated.
          {soul.heldAtWhite ? " Held at White after a deletion until the next victory." : ""}
        </T>
      </Card>

      <Note text={note?.text ?? null} error={note?.error} />

      {demons.length > 0 ? <Session onResult={(ok, text) => setNote({ text, error: !ok })} /> : null}

      <NewDemonPrompt />

      {demons.map(([id, d]) => (
        <Spot key={id} id={id}>
          <DemonCard id={id} demon={d} onTask={(taskId, label) => void logTask(taskId, label)} />
        </Spot>
      ))}

      <NewDemon nextAllowed={soul.lastDemonCreatedAt === null ? null : soul.lastDemonCreatedAt + RULES_V1.soul.newDemonCooldownDays * DAY} now={now} />
    </Screen>
  );
}

/**
 * A soul session (Roadmap part 5, ruling 183): the default way to log soul
 * practice. One tap logs a soul quest that hits every ticked demon once
 * (ruling 14), defeated ones included, so they don't revive; with one demon
 * ticked it logs that demon's first positive task. Drop rolls stay capped at
 * 3 a day (ruling 11).
 */
function Session({ onResult }: { onResult: (ok: boolean, text: string) => void }) {
  const { state, now, log } = useStore();
  // Ticked by default: the set records the demons unticked, so a new demon starts ticked.
  const [unticked, setUnticked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const demons = Object.entries(state.soul.demons);
  const ticked = demons.filter(([id]) => !unticked.has(id));
  const rolls = soulRollsLeft(state.soul, localDay(now, state.tzOffsetMinutes), RULES_V1);
  const toggle = (id: string) =>
    setUnticked((u) => {
      const next = new Set(u);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const logSession = async () => {
    setBusy(true);
    try {
      const r = await sessionEvents(state, ticked.map(([id]) => id), log);
      onResult(r.ok, r.ok ? `Session logged: −${RULES_V1.soul.positiveDamage}% to ${ticked.map(([, d]) => d.name).join(", ")}.` : r.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Log a session">
      <T muted>
        One session (meditation, journaling, therapy, art) hits every ticked demon once. Defeated demons stay ticked: fighting them keeps them from reviving.
      </T>
      <Row>
        {demons.map(([id, d]) => (
          <Toggle key={id} label={`${d.name}${d.defeated ? " (defeated)" : ""}`} on={!unticked.has(id)} onChange={() => toggle(id)} />
        ))}
      </Row>
      <T muted>
        {rolls > 0
          ? `Drop rolls left today: ${rolls} of ${RULES_V1.soul.drops.maxRollsPerDay}, one per demon hit.`
          : `No drop rolls now: ${["white", "violet", "black", "broken"].includes(state.soul.color) ? `a ${state.soul.color} soul rolls nothing for practice` : `the ${RULES_V1.soul.drops.maxRollsPerDay} a day are used`}. The damage still counts.`}
      </T>
      <Button label={ticked.length === 0 ? "Tick a demon" : `Log a session (${ticked.length} ${ticked.length === 1 ? "demon" : "demons"})`} disabled={busy || ticked.length === 0} onPress={() => void logSession()} />
    </Card>
  );
}

type Log = ReturnType<typeof useStore>["log"];

/** The events of one session: a quest over two or more demons, else the one demon's first positive task. */
async function sessionEvents(state: CultivatorState, ids: string[], log: Log): Promise<{ ok: true } | { ok: false; message: string }> {
  if (ids.length === 1) {
    const task = state.soul.demons[ids[0]!]?.positiveTasks[0];
    if (!task) return { ok: false, message: "This demon has no task that fights it." };
    return log({ type: "SoulTaskLogged", taskId: task.taskId });
  }
  const questId = Crypto.randomUUID();
  const defined = await log({ type: "SoulQuestDefined", questId, name: `Session ${new Date().toLocaleDateString()}`, demonIds: ids });
  if (!defined.ok) return defined;
  return log({ type: "SoulQuestCompleted", questId });
}

/** After every demon is defeated: the advisor's suggestion to name a new one (ruling 184; static text until the LLM). */
function NewDemonPrompt() {
  const { state, now } = useStore();
  const prompt = newDemonPrompt(state.soul, now, RULES_V1);
  const key = prompt ? `${prompt.demons}:${prompt.nextAllowedAt ?? "now"}:${state.soul.color}` : "none";
  const advice = useAdvice((a) => (prompt ? a.newDemon({ ...prompt, color: state.soul.color }) : Promise.resolve(null)), key);
  if (!prompt || !advice) return null;
  return (
    <Card title={advice.title}>
      <T>{advice.text}</T>
      {advice.examples.map((x) => (
        <T key={x} muted>{`• ${x}`}</T>
      ))}
      <T muted>{prompt.nextAllowedAt === null ? "You can identify one now, below." : `The next one can be identified ${relative(prompt.nextAllowedAt, now)} (one a week).`}</T>
    </Card>
  );
}

function hpColor(d: HeartDemon): string {
  if (d.defeated) return C.good;
  if (d.hp > W.broken) return SOUL_HEX.broken;
  if (d.hp > W.violet) return SOUL_HEX.violet;
  return C.gold;
}

function DemonCard({ id, demon: d, onTask }: { id: string; demon: HeartDemon; onTask: (taskId: string, label: string) => void }) {
  const [deleting, setDeleting] = useState(false);
  return (
    <Card title={d.name} right={<T>{d.defeated ? "Defeated" : `${d.hp.toFixed(1)}%`}</T>}>
      <Meter value={d.hp / 100} color={hpColor(d)} ticks={[W.violet / 100, W.black / 100, W.broken / 100]} />
      {d.defeated ? <T muted>Keeps growing if neglected; revives at 50%. {d.hp > 0 ? `Now ${d.hp.toFixed(1)}%.` : ""}</T> : null}
      <Row>
        {d.positiveTasks.map((t) => (
          <Button key={t.taskId} label={`✓ ${t.name}`} onPress={() => onTask(t.taskId, `${t.name}: −5% to ${d.name}`)} />
        ))}
      </Row>
      {d.negativeTasks.length > 0 ? (
        <Row>
          {d.negativeTasks.map((t) => (
            <Button key={t.taskId} kind="danger" label={`✗ ${t.name}`} onPress={() => onTask(t.taskId, `${t.name}: +10% to ${d.name}`)} />
          ))}
        </Row>
      ) : null}
      {deleting ? <DeleteDemon id={id} demon={d} onClose={() => setDeleting(false)} /> : <Button label="Delete this demon" kind="ghost" onPress={() => setDeleting(true)} />}
    </Card>
  );
}

/**
 * Deleting a demon, with the warning first (ruling 235): what it would do, from the rule itself (demonDeletionPreview):
 * at a growth color the soul drops to White and stays there until the next victory (ruling 1); at a weakening color the
 * others feed until one is at 80% (ruling 7); refused in the first week, while defeated, or for the last demon of a
 * weakened soul. Logged in the integrity log (ruling 130).
 */
function DeleteDemon({ id, demon: d, onClose }: { id: string; demon: HeartDemon; onClose: () => void }) {
  const { state, now, log } = useStore();
  const spotlight = useSpotlight();
  const p = demonDeletionPreview(state.soul, id, now, RULES_V1);
  if (!p.ok) {
    return (
      <View style={{ gap: 6 }}>
        <Note text={`It can't be deleted now: ${p.message}.`} error />
        <Button label="Back" kind="ghost" onPress={onClose} />
      </View>
    );
  }
  const effects = [
    p.heldAtWhite ? `Your soul drops from ${cap(p.colorBefore)} to White and stays White until you defeat another demon.` : "",
    p.fed.length ? `Your other demons feed on it: ${p.fed.map((f) => `${f.name} ${f.from.toFixed(0)}% → ${f.to.toFixed(0)}%`).join(", ")}.` : "",
    p.noDemonLeft ? "No demon would be left: at the day's end your soul turns Broken until you name one." : "",
    !p.heldAtWhite && p.fed.length === 0 && !p.noDemonLeft ? "At White, nothing changes now." : "",
    "The deletion is written in the integrity log.",
  ].filter(Boolean);
  const del = async () => {
    const r = await log({ type: "HeartDemonDeleted", demonId: id });
    if (!r.ok) return spotlight(null, r.message, { error: true });
    spotlight(null, `"${d.name}" deleted.${p.heldAtWhite ? " The soul is held at White." : ""}`);
  };
  return (
    <View style={{ gap: 6, borderLeftWidth: 2, borderLeftColor: C.danger, paddingLeft: 10 }}>
      <T style={{ color: C.danger, fontWeight: "700" }}>{`Delete "${d.name}"? Deleting a demon has a cost.`}</T>
      {effects.map((e) => (
        <T key={e} muted>
          {e}
        </T>
      ))}
      <Row>
        <Button label="Delete it anyway" kind="danger" onPress={() => void del()} />
        <Button label="Keep fighting it" kind="ghost" onPress={onClose} />
      </Row>
    </View>
  );
}

const splitTasks = (s: string) =>
  s
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((name) => ({ taskId: Crypto.randomUUID(), name }));

function NewDemon({ nextAllowed, now }: { nextAllowed: number | null; now: number }) {
  const { state, log } = useStore();
  const spotlight = useSpotlight();
  // With no demon yet the form starts open: naming the first one mends the Broken soul.
  const [open, setOpen] = useState(() => Object.keys(state.soul.demons).length === 0);
  const [name, setName] = useState("");
  const [positive, setPositive] = useState("");
  const [negative, setNegative] = useState("");
  const [error, setError] = useState<string | null>(null);
  const locked = nextAllowed !== null && now < nextAllowed;
  if (!open) return <Button label="Identify a heart demon" kind="ghost" onPress={() => setOpen(true)} />;

  // Closes on save and points at the new demon; a refusal keeps the input (ruling 228).
  const create = async () => {
    const demonId = Crypto.randomUUID();
    const r = await log({
      type: "HeartDemonCreated",
      demonId,
      name: name.trim(),
      positiveTasks: splitTasks(positive),
      negativeTasks: splitTasks(negative),
    });
    if (!r.ok) return setError(r.message);
    setError(null);
    setName("");
    setPositive("");
    setNegative("");
    setOpen(false);
    spotlight(demonId, `Heart demon "${name.trim()}" identified at 50% HP. Fight it with its tasks.`);
  };

  return (
    <Card title="Identify a heart demon">
      <T muted>A thought, feeling, mood or behavior you want to change. It starts at 50%.</T>
      <T style={{ color: C.gold }}>
        Make sure you want to fight it: deleting a demon has a cost. It can&apos;t be deleted in its first {RULES_V1.soul.deletionLockDays} days; at a growth color deleting one drops your soul to White until your next victory, and at a weakening color your other demons feed on it.
      </T>
      {locked && nextAllowed !== null ? <T muted>One new demon per week: the next one can be identified {relative(nextAllowed, now)}.</T> : null}
      <Field label="The demon" value={name} onChangeText={setName} maxLength={120} placeholder="Doomscrolling at night" />
      <Field label="Tasks that fight it (comma separated, at least one)" value={positive} onChangeText={setPositive} placeholder="Journal before bed, 10 min meditation" />
      <Field label="Habits that feed it (comma separated, optional)" value={negative} onChangeText={setNegative} placeholder="Phone in bed" />
      <Note text={error} error />
      <Row>
        <Button label="Identify" onPress={() => void create()} disabled={locked || !name.trim() || splitTasks(positive).length === 0} />
        <Button label="Close" kind="ghost" onPress={() => setOpen(false)} />
      </Row>
    </Card>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from "../lib/error-boundary";
