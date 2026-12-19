/**
 * The task form (rulings 220-228), shared by a standalone task and a quest
 * member: name, optional description, difficulty, effort, one time or
 * recurring (hidden for a member, ruling 45), the date (no default; a
 * member's is optional and stays within the quest's, ruling 50), an optional
 * notification time on the scroll wheel, the stressful flag and the class's
 * cross tags. A standalone task shows a confirmation summary before it is
 * created, since its content is locked once created.
 */
import { useState } from "react";
import { View } from "react-native";
import type { Difficulty, Effort, Period, TaskTime } from "@cultivation/schema";
import { classCovers, quietMovedMinutes } from "@cultivation/rules";
import { DateField, EffortField, TimeField, clockText, effortLabel, endOfLocalDay } from "../../lib/fields";
import { useOptionalNotifications } from "../../lib/notifications-context";
import { useStore } from "../../lib/store";
import { Button, C, Card, Chip, Field, Note, Row, Segmented, T, Toggle, cap, wholeNumber } from "../../lib/ui";

export const DIFFICULTIES: Difficulty[] = ["trivial", "easy", "mid", "hard", "deadly"];
const PERIODS: Period[] = ["day", "week", "month", "year"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const TIME_NOTE = "Tasks with a time send you a notification at that time.";
/** Ruling 236: without exact alarms Android may deliver it up to an hour late. */
const EXACT_NOTE = " Exact alarms are off on this phone, so it may come late: allow them in Settings.";

export interface TaskDraft {
  name: string;
  description: string;
  difficulty: Difficulty;
  effort: Effort;
  kind: "once" | "recurring";
  date: Date | null;
  count: string;
  per: Period;
  time: number | null;
  /** A weekly task's day (ruling 291). */
  weekday: number;
  monthDay: string;
  /** Notify at the exact time even inside quiet hours (ruling 243). */
  exactAnyway: boolean;
  stressful: boolean;
  body: boolean;
  demon: string | null;
}

export const EMPTY_DRAFT: TaskDraft = {
  name: "",
  description: "",
  difficulty: "mid",
  effort: "session",
  kind: "once",
  date: null,
  count: "1",
  per: "day",
  time: null,
  weekday: 1,
  monthDay: "",
  exactAnyway: false,
  stressful: false,
  body: false,
  demon: null,
};

/** The draft's time as the schema takes it: a day of the month only on a monthly one. */
export function draftTime(d: TaskDraft): TaskTime | undefined {
  if (d.time === null) return undefined;
  const recurring = d.kind === "recurring";
  const monthDay = wholeNumber(d.monthDay);
  return {
    minutes: d.time,
    ...(recurring && d.per === "month" && monthDay !== null && monthDay <= 31 ? { monthDay } : {}),
    ...(d.exactAnyway ? { ignoreQuiet: true } : {}),
  };
}

/** The fields every task carries (the schema's mainTaskFields), from a draft. */
export function draftFields(d: TaskDraft, taskId: string) {
  const time = draftTime(d);
  return {
    taskId,
    name: d.name.trim(),
    difficulty: d.difficulty,
    effort: d.effort,
    ...(d.description.trim() ? { description: d.description.trim() } : {}),
    ...(d.stressful ? { stressful: true } : {}),
    ...(time ? { time } : {}),
    ...(d.body ? { alsoBody: true } : {}),
    ...(d.demon ? { alsoSoulDemonId: d.demon } : {}),
  };
}

const dayLabel = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** One line per field, for the confirmation summary and a quest's member list. */
export function draftSummary(d: TaskDraft, demonName: (id: string) => string, member = false): string[] {
  const time = draftTime(d);
  const when =
    d.kind === "recurring"
      ? `${d.count} per ${d.per}${d.per === "week" ? `, from ${WEEKDAYS[d.weekday - 1]}` : ""}`
      : d.date
        ? `One time, due ${dayLabel(d.date)} at 23:59`
        : member
          ? "Follows the quest's date"
          : "No date";
  const timeLine = time
    ? `Notification at ${clockText(time.minutes)}${d.kind === "recurring" && d.per === "week" ? ` on ${WEEKDAYS[d.weekday - 1]}s` : ""}${time.monthDay ? ` on day ${time.monthDay}` : ""}${
        d.kind === "recurring" && ((d.per === "month" && !time.monthDay) || d.per === "year") ? " (none: pick a day)" : ""
      }${time.ignoreQuiet ? ", even inside quiet hours" : ""}`
    : "No notification time";
  return [
    `${cap(d.difficulty)} · ${effortLabel(d.effort)} · ${when}`,
    timeLine,
    d.description.trim() ? `Description: ${d.description.trim()}` : "No description (it can be added once later)",
    ...(d.stressful ? ["Marked stressful"] : []),
    ...(d.body ? ["Also a Body routine"] : []),
    ...(d.demon ? [`Also hits ${demonName(d.demon)}`] : []),
  ];
}

export const LOCK_NOTE = "Once created, the name and effort are locked. The stressful flag can be turned on or off from the next completion; the difficulty can be calibrated after a completion; the date moved for a small fee (free in the first hour); the time and a weekly task's day changed freely.";

function CrossTags({ draft, set }: { draft: TaskDraft; set: (p: Partial<TaskDraft>) => void }) {
  const { state } = useStore();
  const covers = classCovers(state);
  if (!covers.body && !covers.soul) return null;
  return (
    <View style={{ gap: 6 }}>
      <T muted>Your class lets this task also count (session effort or longer):</T>
      <Row>
        {covers.body ? <Toggle label="Also a Body routine" on={draft.body} onChange={(body) => set({ body })} /> : null}
        {covers.soul
          ? Object.entries(state.soul.demons).map(([did, d]) => <Chip key={did} label={`Hits ${d.name}`} on={draft.demon === did} onPress={() => set({ demon: draft.demon === did ? null : did })} />)
          : null}
      </Row>
    </View>
  );
}

export type TimeDraft = Pick<TaskDraft, "kind" | "per" | "time" | "monthDay" | "exactAnyway">;

/** Ruling 243: a time inside quiet hours warns where the alert moves, and offers the exact time anyway, for this task only. */
function QuietWarning({ draft, set }: { draft: TimeDraft; set: (p: Partial<TaskDraft>) => void }) {
  const quiet = useStore().state.prefs.quiet;
  const moved = draft.time === null ? null : quietMovedMinutes(draft.time, quiet);
  if (moved === null || !quiet) return null;
  return (
    <View style={{ gap: 6 }}>
      <T muted>
        This time is inside your quiet hours ({clockText(quiet.start)}-{clockText(quiet.end)}). The alert will come at {clockText(moved)} instead.
      </T>
      <Segmented
        value={draft.exactAnyway ? "exact" : "moved"}
        options={[
          { value: "moved", label: `Keep ${clockText(moved)}` },
          { value: "exact", label: "Notify me at the exact time anyway" },
        ]}
        onChange={(v) => set({ exactAnyway: v === "exact" })}
      />
    </View>
  );
}

/** A weekly task's day (ruling 291). */
export function WeekdayField({ value, onChange }: { value: number; onChange: (weekday: number) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <T muted>Day of the week: it shows under Today from that day until done or the week ends on Sunday. A miss counts only at the week&apos;s end.</T>
      <Row>
        {WEEKDAYS.map((w, i) => (
          <Chip key={w} label={w} on={value === i + 1} onPress={() => onChange(i + 1)} />
        ))}
      </Row>
    </View>
  );
}

/** The time field with its note and, for a monthly task, the day it notifies on (ruling 225). */
export function TimeFields({ draft, set }: { draft: TimeDraft; set: (p: Partial<TaskDraft>) => void }) {
  const needsDay = draft.kind === "recurring" && (draft.per === "month" || draft.per === "year");
  const inexact = useOptionalNotifications()?.exact === false;
  return (
    <View style={{ gap: 6 }}>
      <TimeField title="Time (optional)" value={draft.time} onChange={(time) => set({ time })} onClear={() => set({ time: null, exactAnyway: false })} hint={draft.time !== null ? TIME_NOTE + (inexact ? EXACT_NOTE : "") : "Only a notification: the deadline doesn't change."} />
      <QuietWarning draft={draft} set={set} />
      {draft.time !== null && needsDay ? (
        draft.per === "month" ? (
          <Field label="Day of the month (1-31; the last day in shorter months). Without one, no notification." value={draft.monthDay} onChangeText={(monthDay) => set({ monthDay })} keyboardType="number-pad" maxLength={2} />
        ) : (
          <T muted>A yearly task sends no time notification.</T>
        )
      ) : null}
    </View>
  );
}

/**
 * The form. `member` hides the recurring option and makes the date optional, within `questDeadline`. `onSubmit`
 * returns an error to show (the form stays open with its input) or null.
 */
export function TaskForm({
  member = false,
  initial,
  questDeadline,
  title,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  member?: boolean;
  initial?: Partial<TaskDraft>;
  questDeadline?: Date | null;
  title: string;
  submitLabel: string;
  onSubmit: (d: TaskDraft) => Promise<string | null>;
  onCancel: () => void;
}) {
  const { state } = useStore();
  const [draft, setDraft] = useState<TaskDraft>({ ...EMPTY_DRAFT, ...initial });
  const [review, setReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<TaskDraft>) => setDraft((d) => ({ ...d, ...p }));
  const demonName = (id: string) => state.soul.demons[id]?.name ?? "a demon";

  const check = (): string | null => {
    if (!draft.name.trim()) return "Give the task a name.";
    if (draft.kind === "once" && !member && !draft.date) return "Pick a date: there is no default.";
    if (draft.kind === "recurring" && wholeNumber(draft.count) === null) return "The count must be a whole number.";
    if (member && draft.date && questDeadline && endOfLocalDay(draft.date) > endOfLocalDay(questDeadline)) return "A member's date stays on or before the quest's.";
    return null;
  };

  const submit = async () => {
    const problem = check();
    if (problem) return setError(problem);
    setBusy(true);
    const err = await onSubmit(draft);
    setBusy(false);
    setError(err);
    if (err) setReview(false);
  };

  if (review) {
    return (
      <Card title={`${title}: confirm`}>
        <T style={{ fontWeight: "700" }}>{draft.name.trim()}</T>
        {draftSummary(draft, demonName, member).map((line) => (
          <T key={line} muted>
            {line}
          </T>
        ))}
        <T style={{ color: C.gold }}>{LOCK_NOTE}</T>
        <Note text={error} error />
        <Row>
          <Button label={submitLabel} onPress={() => void submit()} disabled={busy} />
          <Button label="Back" kind="ghost" onPress={() => setReview(false)} />
        </Row>
      </Card>
    );
  }

  return (
    <Card title={title}>
      <Field label="Name (a harder version gets a new name: Math exercise II)" value={draft.name} onChangeText={(name) => set({ name })} maxLength={120} />
      <Field label="Description (optional; if left empty it can be added once later)" value={draft.description} onChangeText={(description) => set({ description })} maxLength={2000} multiline />
      <T muted>Difficulty, relative to your current abilities</T>
      <Segmented value={draft.difficulty} options={DIFFICULTIES.map((v) => ({ value: v, label: v }))} onChange={(difficulty) => set({ difficulty })} />
      <EffortField value={draft.effort} onChange={(effort) => set({ effort })} />
      {member ? null : (
        <Segmented
          value={draft.kind}
          options={[
            { value: "once", label: "One time" },
            { value: "recurring", label: "Recurring" },
          ]}
          onChange={(kind) => set({ kind })}
        />
      )}
      {draft.kind === "once" ? (
        <>
          <DateField
            title={member ? "Own date (optional)" : "Due date"}
            value={draft.date}
            onChange={(date) => set({ date })}
            {...(questDeadline ? { max: questDeadline } : {})}
            hint={member ? "Without its own date, it follows the quest's." : undefined}
          />
          {member && draft.date ? <Button label="Follow the quest's date instead" kind="ghost" onPress={() => set({ date: null })} /> : null}
        </>
      ) : (
        <>
          <Field label="How many times" value={draft.count} onChangeText={(count) => set({ count })} keyboardType="number-pad" maxLength={3} />
          <Segmented value={draft.per} options={PERIODS.map((v) => ({ value: v, label: `per ${v}` }))} onChange={(per) => set({ per })} />
          {draft.per === "week" ? <WeekdayField value={draft.weekday} onChange={(weekday) => set({ weekday })} /> : null}
        </>
      )}
      <TimeFields draft={draft} set={set} />
      <Toggle label="This task is stressful" on={draft.stressful} onChange={(stressful) => set({ stressful })} />
      {draft.stressful ? <T muted>No reward change: completing it earns a word from the System, and Home counts the stressful tasks you conquer. It can be turned off later, from the next completion.</T> : null}
      <CrossTags draft={draft} set={set} />
      <Note text={error} error />
      <Row>
        {member ? (
          <Button label={submitLabel} onPress={() => void submit()} disabled={!draft.name.trim() || busy} />
        ) : (
          <Button
            label="Review"
            onPress={() => {
              const problem = check();
              setError(problem);
              if (!problem) setReview(true);
            }}
            disabled={!draft.name.trim()}
          />
        )}
        <Button label="Close" kind="ghost" onPress={onCancel} />
      </Row>
    </Card>
  );
}

