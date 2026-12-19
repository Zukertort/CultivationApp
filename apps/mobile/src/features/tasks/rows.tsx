/**
 * Task and quest rows with their actions: done, worked on, extend, archive or
 * cancel, and under "More": move the date (ruling 221), the notification time
 * (225), calibrate the difficulty after a completion (222), add the
 * description once (224) and edit it within the hour (246); for a quest, add a member
 * (227) and cancel the whole quest (223). A stressful task conquered gets the System's
 * word (226). The quest's own controls sit in its gold header ("Quest options"), apart
 * from its members' ("Task options"), and every panel and dialog names its target (246).
 */
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import * as Crypto from "expo-crypto";
import type { Difficulty, Period } from "@cultivation/schema";
import {
  RULES_V1,
  dateMoveFee,
  descriptionCorrectionsLeft,
  descriptionEditableUntil,
  effectiveDeadline,
  mainQuestStatus,
  mainTaskStatus,
  periodProgress,
  type CultivatorState,
  type MainQuest,
  type MainTask,
} from "@cultivation/rules";
import { DateField, clockText, daysLeft, effortLabel, endOfLocalDay } from "../../lib/fields";
import { now as clockNow } from "../../lib/clock";
import { useStore, type EventInput, type LogResult } from "../../lib/store";
import { Button, C, Card, Field, Row, Segmented, Spot, T, Toggle, relative, useSpotlight, useSpotlightTarget, when, words } from "../../lib/ui";
import { questProgress, taskUrgency } from "./filter";
import { DIFFICULTIES, EMPTY_DRAFT, TaskForm, TimeFields, WeekdayField, WEEKDAYS, draftFields, type TaskDraft, type TimeDraft } from "./form";

/** The System's word for a stressful task conquered, rotating (ruling 226). */
const STRESSFUL_LINES = [
  (t: string) => `You completed '${t}'. Good job! Keep up the hard work!`,
  (t: string) => `'${t}' is done. Facing what you'd rather avoid is how a cultivator grows.`,
  (t: string) => `You conquered '${t}'. Your heart grows steadier with every trial.`,
];

export function stressfulLine(name: string, conquered: number): string {
  return STRESSFUL_LINES[(conquered - 1 + STRESSFUL_LINES.length) % STRESSFUL_LINES.length]!(name);
}

/** Logs an event and says what happened in the System banner; returns the result. */
export function useAct() {
  const { log } = useStore();
  const spotlight = useSpotlight();
  return async (input: EventInput, done: string, spot: string | null = null): Promise<LogResult> => {
    const r = await log(input);
    if (!r.ok) {
      spotlight(null, r.message, { error: true });
      return r;
    }
    const qi = r.after.qi - r.before.qi;
    const gold = r.after.gold - r.before.gold;
    const gains = [qi ? `${qi > 0 ? "+" : ""}${qi.toFixed(1)} Qi` : "", gold ? `${gold > 0 ? "+" : ""}${gold.toFixed(1)} gold` : ""].filter(Boolean).join(", ");
    if (input.type === "MainTaskCompleted" && r.after.main.stressfulConquered > r.before.main.stressfulConquered) {
      const name = r.after.main.tasks[input.taskId]?.name ?? "";
      spotlight(spot, `${stressfulLine(name, r.after.main.stressfulConquered)}${gains ? ` (${gains})` : ""}`, { celebrate: true });
    } else {
      spotlight(spot, gains ? `${done}: ${gains}` : done);
    }
    return r;
  };
}

function canWorkOn(t: MainTask): boolean {
  const w = RULES_V1.main.workOn;
  if (t.recurring) return (w.recurringPeriods as readonly Period[]).includes(t.recurring.per);
  return w.capByEffort[t.effort] !== undefined;
}

const dayOf = (at: number) => {
  const d = new Date(at);
  d.setHours(12, 0, 0, 0);
  return d;
};

const feeText = (fee: number) => (fee === 0 ? "Free: within the first hour after creation." : `Costs ${fee.toFixed(2)} gold (a tenth of what the work pays).`);

function timeText(t: MainTask): string | null {
  if (!t.time) return null;
  const day = t.recurring?.weekday ? ` on ${WEEKDAYS[t.recurring.weekday - 1]}s` : t.time.monthDay ? ` on day ${t.time.monthDay}` : "";
  return `at ${clockText(t.time.minutes)}${day}${t.time.ignoreQuiet ? " (even in quiet hours)" : ""}`;
}

/** The date-move panel for a one-time task, a member or a quest (ruling 221). */
function MovePanel({ item, id, current, max, label }: { item: "task" | "quest"; id: string; current: number | null; max?: number; label: string }) {
  const { state, now } = useStore();
  const act = useAct();
  const [day, setDay] = useState<Date | null>(null);
  const fee = dateMoveFee(state, item, id, now);
  return (
    <View style={{ gap: 6 }}>
      <DateField title={label} value={day} onChange={setDay} minDays={0} {...(max !== undefined ? { max: dayOf(max) } : {})} hint={current !== null ? `Now due ${when(current)}.` : "No own date yet: it follows the quest's."} />
      <T muted>{`${feeText(fee)} Nothing past a year out${item === "task" && max !== undefined ? "; a member stays within its quest's date" : ""}.`}</T>
      <Button
        label={fee === 0 ? "Move the date" : `Move the date (${fee.toFixed(2)} gold)`}
        kind="ghost"
        disabled={!day}
        onPress={() => void act({ type: "MainDateMoved", item, itemId: id, deadline: endOfLocalDay(day!) }, `Date moved to ${day!.toLocaleDateString()}`, id).then((r) => r.ok && setDay(null))}
      />
    </View>
  );
}

/** Calibrate the difficulty after a completion (ruling 222). */
export function CalibratePanel({ id, t }: { id: string; t: MainTask }) {
  const act = useAct();
  const [d, setD] = useState<Difficulty>(t.difficulty);
  if (t.completions <= t.calibratedAfter) return <T muted>The difficulty can be calibrated after the next completion.</T>;
  return (
    <View style={{ gap: 6 }}>
      <T muted>Was the difficulty right? The payout made stays; a correction applies from the next completion, decay continuing.</T>
      <Segmented value={d} options={DIFFICULTIES.map((v) => ({ value: v, label: v }))} onChange={setD} />
      <Button label="Calibrate" kind="ghost" disabled={d === t.difficulty} onPress={() => void act({ type: "MainDifficultyCalibrated", taskId: id, difficulty: d }, `${t.name}: difficulty now ${d}`, id)} />
    </View>
  );
}

/** Whose panel or dialog this is (ruling 246): "Quest: {name}" or "Task: {name}". */
export const target = (item: "task" | "quest", name: string) => `${item === "task" ? "Task" : "Quest"}: ${name}`;

/**
 * The description (rulings 224, 246): added once when left empty; one added later can be edited or cleared
 * within the hour, then it locks; a locked one can be replaced by the journey's one-time correction.
 */
function DescriptionPanel({ item, id, name, description, editableUntil }: { item: "task" | "quest"; id: string; name: string; description: string | null; editableUntil: number | null }) {
  const { state, now } = useStore();
  const act = useAct();
  const [text, setText] = useState(description ?? "");
  const [correcting, setCorrecting] = useState(false);
  const label = `${target(item, name)} · description`;
  if (description === null) {
    return (
      <View style={{ gap: 6 }}>
        <Field label={`${label} (added once; editable for an hour, then locked)`} value={text} onChangeText={setText} maxLength={2000} multiline />
        <Button label="Add the description" kind="ghost" disabled={!text.trim()} onPress={() => void act({ type: "MainDescriptionAdded", item, itemId: id, description: text.trim() }, `${target(item, name)}: description added`, id)} />
      </View>
    );
  }
  if (editableUntil !== null && now <= editableUntil) {
    return (
      <View style={{ gap: 6 }}>
        <Field label={`${label} (editable until ${new Date(editableUntil).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}, then locked)`} value={text} onChangeText={setText} maxLength={2000} multiline />
        <Row>
          <Button
            label="Save the change"
            kind="ghost"
            disabled={!text.trim() || text.trim() === description}
            onPress={() => void act({ type: "MainDescriptionEdited", item, itemId: id, description: text.trim() }, `${target(item, name)}: description changed`, id)}
          />
          <Button label="Clear it" kind="ghost" onPress={() => void act({ type: "MainDescriptionEdited", item, itemId: id, description: null }, `${target(item, name)}: description cleared`, id).then((r) => r.ok && setText(""))} />
        </Row>
      </View>
    );
  }
  if (descriptionCorrectionsLeft(state, RULES_V1) === 0) return null;
  if (!correcting) return <Button label="Correct the locked description (one time only)" kind="ghost" onPress={() => setCorrecting(true)} />;
  return (
    <View style={{ gap: 6 }}>
      <Field label={`${label}: the one-time correction`} value={text} onChangeText={setText} maxLength={2000} multiline />
      <T muted>Once per journey. The old text stays in the log, and the integrity log records the correction.</T>
      <Row>
        <Button
          label="Replace the description"
          kind="ghost"
          disabled={!text.trim() || text.trim() === description}
          onPress={() =>
            Alert.alert(target(item, name), "Replace its locked description? This is the journey's only correction.", [
              { text: "Back", style: "cancel" },
              {
                text: "Replace it",
                onPress: () =>
                  void act({ type: "MainDescriptionCorrected", item, itemId: id, description: text.trim() }, `${target(item, name)}: description corrected`, id).then((r) => r.ok && setCorrecting(false)),
              },
            ])
          }
        />
        <Button label="Back" kind="ghost" onPress={() => setCorrecting(false)} />
      </Row>
    </View>
  );
}

/**
 * "This task is stressful", on or off at any time on an open task, free, from the next completion (ruling 247).
 * Letting go of a task conquered while stressful at least 3 times earns the System's word.
 */
function StressfulToggle({ id, t }: { id: string; t: MainTask }) {
  const act = useAct();
  const victories = t.stressfulCompletions;
  const released = !t.stressful ? null : victories >= RULES_V1.main.stressfulReleaseVictories ? `'${t.name}' no longer weighs on you, after ${victories} victories.` : null;
  return (
    <View style={{ gap: 6 }}>
      <Toggle
        label="This task is stressful"
        on={t.stressful}
        onChange={(on) =>
          void act({ type: "MainStressfulSet", taskId: id, stressful: on }, on ? `${target("task", t.name)}: marked stressful from the next completion` : (released ?? `${target("task", t.name)}: no longer marked stressful`), id)
        }
      />
      <T muted>Free, any time. It counts from the next completion; past ones keep the flag they had.</T>
    </View>
  );
}

function TimePanel({ id, t }: { id: string; t: MainTask }) {
  const act = useAct();
  const [draft, setDraft] = useState<TimeDraft>({
    kind: t.recurring ? "recurring" : "once",
    per: t.recurring?.per ?? "day",
    time: t.time?.minutes ?? null,
    monthDay: t.time?.monthDay ? String(t.time.monthDay) : "",
    exactAnyway: !!t.time?.ignoreQuiet,
  });
  const fields = draftFields({ ...EMPTY_DRAFT, ...draft, name: "x" }, id);
  return (
    <View style={{ gap: 6 }}>
      <TimeFields draft={draft} set={(p) => setDraft((d) => ({ ...d, ...p }))} />
      <T muted>Changing the time is free, any number of times; changing the date is a date move.</T>
      <Button
        label={draft.time === null ? "Clear the time" : "Set the time"}
        kind="ghost"
        disabled={draft.time === null && !t.time}
        onPress={() => void act({ type: "MainTaskTimeSet", taskId: id, time: fields.time ?? null }, draft.time === null ? "Time cleared" : `Notification at ${clockText(draft.time)}`, id)}
      />
    </View>
  );
}

export function TaskRow({ id, t, member }: { id: string; t: MainTask; member?: boolean }) {
  const { state, now } = useStore();
  const act = useAct();
  const [more, setMore] = useState(false);
  const st = mainTaskStatus(state, id);
  const progress = periodProgress(state, id);
  const quest = t.questId ? state.main.quests[t.questId]! : null;
  const due = t.due ?? quest?.due ?? null;
  const tags = [t.crossBody ? "also Body" : "", t.crossSoulDemonId ? `also hits ${state.soul.demons[t.crossSoulDemonId]?.name ?? "a demon"}` : "", t.stressful ? "stressful" : ""].filter(Boolean);
  const time = timeText(t);
  const line = progress
    ? `${progress.done} of ${progress.count} this ${progress.per}${t.recurring?.weekday ? `, from ${WEEKDAYS[t.recurring.weekday - 1]}` : ""}`
    : due
      ? st === "expired"
        ? `Expired ${relative(effectiveDeadline(due, state.rest, now), now)}: one extension left within ${RULES_V1.main.extension.windowDays} days`
        : `Due ${when(effectiveDeadline(due, state.rest, now))} · ${daysLeft(effectiveDeadline(due, state.rest, now), now)}${t.questId && !t.due ? " (the quest's)" : ""}`
      : "";
  return (
    <Spot id={id}>
      <View style={[{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }, member && { borderTopWidth: 0, borderLeftWidth: 2, borderLeftColor: C.border, paddingLeft: 10, paddingTop: 2 }]}>
        <T style={{ fontWeight: "700" }}>{t.name}</T>
        <T muted>
          {words(t.difficulty)} · {effortLabel(t.effort)}
          {line ? ` · ${line}` : ""}
          {time ? ` · ${time}` : ""}
          {tags.length ? ` · ${tags.join(", ")}` : ""}
          {t.postponed.days > 0 ? ` · ${t.postponed.days} day(s) of tax postponed` : ""}
        </T>
        {t.description ? <T muted>{t.description}</T> : null}
        <Row>
          {st === "open" ? <Button label="Done" onPress={() => void act({ type: "MainTaskCompleted", taskId: id }, `Completed ${t.name}`)} /> : null}
          {st === "open" && canWorkOn(t) ? <Button label="Worked on it" kind="ghost" onPress={() => void act({ type: "MainTaskWorkedOn", taskId: id }, `Worked on ${t.name} today`)} /> : null}
          {st === "expired" && t.due ? (
            <Button label="Extend" kind="ghost" onPress={() => void act({ type: "MainItemExtended", item: "task", itemId: id, until: clockNow() + t.due!.originalMs }, `Extended ${t.name}`, id)} />
          ) : null}
          {t.recurring ? (
            <Button label="Archive" kind="ghost" onPress={() => void act({ type: "MainTaskArchived", taskId: id }, `Archived ${t.name}`)} />
          ) : t.questId === null ? (
            <Button
              label="Cancel"
              kind="danger"
              onPress={() =>
                Alert.alert(target("task", t.name), "Cancel this task? Any tax postponed onto it is charged now.", [
                  { text: "Keep it", style: "cancel" },
                  { text: "Cancel task", style: "destructive", onPress: () => void act({ type: "MainTaskCancelled", taskId: id }, `Cancelled ${t.name}`) },
                ])
              }
            />
          ) : null}
          <Button label={more ? "Close task options" : "Task options"} kind="ghost" onPress={() => setMore(!more)} />
        </Row>
        {more ? (
          <View style={{ gap: 10, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: C.border }}>
            <T style={{ fontWeight: "700", color: C.gold }}>{target("task", t.name)}</T>
            {!t.recurring && st === "open" ? (
              <MovePanel item="task" id={id} current={t.due?.deadline ?? null} label={t.questId && !t.due ? "Give it its own date" : "Move the date"} {...(quest ? { max: effectiveDeadline(quest.due, state.rest, now) } : {})} />
            ) : null}
            {t.recurring?.weekday && st === "open" ? (
              <WeekdayField
                value={t.recurring.weekday}
                onChange={(weekday) => weekday !== t.recurring!.weekday && void act({ type: "MainTaskWeekdaySet", taskId: id, weekday }, `${target("task", t.name)}: from ${WEEKDAYS[weekday - 1]} each week`, id)}
              />
            ) : null}
            <TimePanel id={id} t={t} />
            {t.recurring ? <CalibratePanel id={id} t={t} /> : null}
            <DescriptionPanel item="task" id={id} name={t.name} description={t.description} editableUntil={descriptionEditableUntil(t, RULES_V1)} />
            {st === "open" ? <StressfulToggle id={id} t={t} /> : null}
            <T muted>The name and effort are locked.</T>
          </View>
        ) : null}
      </View>
    </Spot>
  );
}

/** A quest's card: collapsed to its header, progress and next date until tapped (ruling 256). */
export function QuestCard({ id, q, expanded, onToggle }: { id: string; q: MainQuest; expanded: boolean; onToggle: () => void }) {
  const { state, now } = useStore();
  const progress = questProgress(state, id, now);
  const memberOrder = (tid: string) => (progress.open.includes(tid) ? taskUrgency(state, tid, now) : Number.MAX_VALUE);
  const act = useAct();
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const st = mainQuestStatus(state, id);
  const deadline = effectiveDeadline(q.due, state.rest, now);
  const prep = q.preparesFor ? state.tribulations.items[q.preparesFor] : undefined;
  const fee = dateMoveFee(state, "quest", id, now);
  return (
    <Spot id={id}>
      <Card>
        {/* The quest's own header and controls (ruling 246), apart from its members'. */}
        <View style={s.questHead}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${expanded ? "Collapse" : "Expand"} the quest ${q.name}`}
            onPress={onToggle}
            style={{ gap: 4 }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <T style={{ flex: 1, color: C.gold, fontWeight: "800", fontSize: 16 }}>{`${expanded ? "▾" : "▸"} Quest: ${q.name}`}</T>
              <T style={{ fontWeight: "700" }}>{`${progress.done}/${progress.total}`}</T>
            </View>
            <T muted>{st === "expired" ? "Expired" : `Next: ${when(progress.next)} (${relative(progress.next, now)})`}</T>
          </Pressable>
          {expanded ? (
            <>
          <T muted>
            Due {when(deadline)} · {daysLeft(deadline, now)}
            {prep ? ` · prepares for "${prep.title}"` : ""}
          </T>
          {q.description ? <T muted>{q.description}</T> : null}
          <Row>
            {st === "expired" ? (
              <Button label="Extend the quest" kind="ghost" onPress={() => void act({ type: "MainItemExtended", item: "quest", itemId: id, until: clockNow() + q.due.originalMs }, `Extended ${q.name}`, id)} />
            ) : null}
            {st === "open" ? <Button label="Add new task" kind="ghost" onPress={() => setAdding(true)} /> : null}
            <Button label={more ? "Close quest options" : "Quest options"} kind="ghost" onPress={() => setMore(!more)} />
          </Row>
          {more ? (
            <View style={{ gap: 10 }}>
              <T style={{ fontWeight: "700", color: C.gold }}>{target("quest", q.name)}</T>
              {st === "open" ? <MovePanel item="quest" id={id} current={q.due.deadline} label="Move the quest's date" /> : null}
              <DescriptionPanel item="quest" id={id} name={q.name} description={q.description} editableUntil={descriptionEditableUntil(q, RULES_V1)} />
              <T muted>{`Moving the quest's date ${fee === 0 ? "is free now" : `costs ${fee.toFixed(2)} gold`}; members keep their own dates.`}</T>
              <Button
                label="Cancel the whole quest"
                kind="danger"
                onPress={() =>
                  Alert.alert(
                    target("quest", q.name),
                    "Cancel the whole quest? It pays nothing more and forfeits its bonus and item roll; bonus already paid is kept. Every unfinished task is cancelled, and tax postponed onto them is charged.",
                    [
                      { text: "Keep it", style: "cancel" },
                      { text: "Cancel the quest", style: "destructive", onPress: () => void act({ type: "MainQuestCancelled", questId: id }, `Quest "${q.name}" cancelled`) },
                    ],
                  )
                }
              />
            </View>
          ) : null}
          {adding ? (
            <TaskForm
              member
              title={`New task in "${q.name}"`}
              submitLabel="Add to the quest"
              questDeadline={dayOf(deadline)}
              onCancel={() => setAdding(false)}
              onSubmit={async (draft) => {
                const taskId = Crypto.randomUUID();
                const r = await act(
                  { type: "MainQuestMemberAdded", questId: id, task: { ...draftFields(draft, taskId), ...(draft.date ? { deadline: endOfLocalDay(draft.date) } : {}) } },
                  `"${draft.name.trim()}" joins the quest`,
                  taskId,
                );
                if (!r.ok) return r.message;
                setAdding(false);
                return null;
              }}
            />
          ) : null}
            </>
          ) : null}
        </View>
        {expanded ? (
          <>
            <View style={s.divider}>
              <View style={s.rule} />
              <T muted>Tasks in this quest</T>
              <View style={s.rule} />
            </View>
            <View style={{ gap: 10, paddingLeft: 12 }}>
              {/* Open members first, most urgent first (ruling 256). */}
              {[...q.taskIds].sort((a, b) => memberOrder(a) - memberOrder(b)).map((tid) => {
                const t = state.main.tasks[tid]!;
                const ts = mainTaskStatus(state, tid);
                return ts === "open" || ts === "expired" ? <TaskRow key={tid} id={tid} t={t} member /> : <T key={tid} muted>{`${t.name}: ${ts}`}</T>;
              })}
            </View>
          </>
        ) : null}
      </Card>
    </Spot>
  );
}

const s = StyleSheet.create({
  questHead: { gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: C.gold, backgroundColor: "rgba(201,162,39,0.10)" },
  divider: { flexDirection: "row", alignItems: "center", gap: 8 },
  rule: { flex: 1, height: 1, backgroundColor: C.border },
});

/** One-time tasks completed in the last week: calibrate the difficulty, or do it again under the same name (ruling 222). */
export function DoneRecently({ onAgain }: { onAgain: (draft: Partial<TaskDraft>) => void }) {
  const { state, now } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  // Collapsed at the bottom of the tab (ruling 256); a spotlight on one of them opens it.
  const [shown, setShown] = useState(false);
  const target = useSpotlightTarget();
  const recent = Object.entries(state.main.tasks)
    .filter(([, t]) => !t.recurring && t.status === "completed" && t.completedAt !== null && now - t.completedAt < 7 * 24 * 3600_000)
    .sort(([, a], [, b]) => b.completedAt! - a.completedAt!);
  // Once per spotlight, while rendering, so it can still be hidden again afterwards.
  const [seen, setSeen] = useState<number | null>(null);
  if (target && target.seq !== seen) {
    setSeen(target.seq);
    if (state.main.tasks[target.id]?.status === "completed") setShown(true);
  }
  if (recent.length === 0) return null;
  return (
    <Card title="Done this week" right={<Button label={shown ? "Hide" : `Show ${recent.length}`} kind="ghost" onPress={() => setShown(!shown)} />}>
      {!shown ? null : recent.map(([id, t]) => (
        <Spot key={id} id={id}>
          <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
            <T>{t.name}</T>
            <T muted>{`${words(t.difficulty)} · ${effortLabel(t.effort)} · done ${relative(t.completedAt!, now)}`}</T>
            <Row>
              <Button label="Do again" kind="ghost" onPress={() => onAgain(againDraft(state, t))} />
              <Button label={open === id ? "Close" : "Calibrate"} kind="ghost" onPress={() => setOpen(open === id ? null : id)} />
            </Row>
            {open === id ? <CalibratePanel id={id} t={t} /> : null}
          </View>
        </Spot>
      ))}
    </Card>
  );
}

/** "Do again": the same name, with the name's current difficulty (a calibration carries over), effort and flags; a new date. */
function againDraft(state: CultivatorState, t: MainTask): Partial<TaskDraft> {
  return {
    name: t.name,
    description: t.description ?? "",
    difficulty: state.main.lineages[t.key]?.difficulty ?? t.difficulty,
    effort: t.effort,
    kind: "once",
    stressful: t.stressful,
    body: t.crossBody,
    demon: t.crossSoulDemonId,
    time: t.time?.minutes ?? null,
    exactAnyway: !!t.time?.ignoreQuiet,
  };
}
