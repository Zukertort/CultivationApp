/**
 * The Tasks tab: recurring and one-time tasks, quests, tasks done this week
 * (calibrate or do again), coming tax and repetition, the creation forms
 * (rulings 220-228) and archived tasks.
 */
import { useState } from "react";
import * as Crypto from "expo-crypto";
import { cultivationStreak, deviationStatus, mainQuestStatus, mainTaskStatus, staleTasks, taxForecast } from "@cultivation/rules";
import { endOfLocalDay } from "../../lib/fields";
import { useStore } from "../../lib/store";
import { Amount, Button, Card, Row, Screen, T, relative, useSpotlight, when, words } from "../../lib/ui";
import { TaskForm, draftFields, type TaskDraft } from "./form";
import { QuestForm } from "./quest-form";
import { DoneRecently, QuestCard, TaskRow, useAct } from "./rows";

export function TasksScreen() {
  const { state, now } = useStore();
  const act = useAct();
  const m = state.main;
  const [taskForm, setTaskForm] = useState<{ key: number; initial: Partial<TaskDraft> } | null>(null);
  const [questForm, setQuestForm] = useState(false);

  const status = (id: string) => mainTaskStatus(state, id);
  const tasks = Object.entries(m.tasks).filter(([id, t]) => t.questId === null && (status(id) === "open" || status(id) === "expired"));
  const recurring = tasks.filter(([, t]) => t.recurring);
  const once = tasks.filter(([, t]) => !t.recurring).sort(([, a], [, b]) => (a.due?.deadline ?? 0) - (b.due?.deadline ?? 0));
  const archived = Object.entries(m.tasks).filter(([id, t]) => t.recurring && status(id) === "archived");
  const quests = Object.entries(m.quests).filter(([id]) => {
    const st = mainQuestStatus(state, id);
    return st === "open" || st === "expired";
  });
  const deviation = deviationStatus(state);
  const streak = cultivationStreak(state);
  const stale = staleTasks(state);
  const tax = taxForecast(state);

  return (
    <Screen>
      <Row gap={16}>
        <T style={{ fontSize: 20, fontWeight: "800" }}>
          <Amount kind="qi" value={state.qi} size={22} />
        </T>
        <T style={{ fontSize: 20, fontWeight: "800" }}>
          <Amount kind="gold" value={state.gold} size={22} />
        </T>
        <T muted>
          Streak {streak.current} (best {streak.best})
        </T>
      </Row>

      {deviation ? (
        <Card title="Qi deviation">
          <T>
            Debt <Amount kind="qi" value={deviation.debt.qi} digits={0} /> and <Amount kind="gold" value={deviation.debt.gold} digits={0} />. Comeback: {deviation.done} of {deviation.needed} tasks by {when(deviation.windowEndsAt)}.
          </T>
        </Card>
      ) : null}

      <Card title="Recurring">
        {recurring.length === 0 ? <T muted>No recurring tasks.</T> : null}
        {recurring.map(([id, t]) => (
          <TaskRow key={id} id={id} t={t} />
        ))}
      </Card>

      <Card title="To do">
        {once.length === 0 ? <T muted>No one-time tasks.</T> : null}
        {once.map(([id, t]) => (
          <TaskRow key={id} id={id} t={t} />
        ))}
      </Card>

      {quests.map(([id, q]) => (
        <QuestCard key={id} id={id} q={q} />
      ))}

      <DoneRecently onAgain={(initial) => setTaskForm({ key: Date.now(), initial })} />

      <Card title="Coming tax">
        {tax.length === 0 ? <T muted>Nothing due: no path has been idle past its grace.</T> : null}
        {tax.map((c, i) => (
          <T key={i} muted>
            {c.kind === "postponed"
              ? `Postponed on "${m.tasks[c.taskId!]?.name}": ${c.qi.toFixed(0)} Qi, ${c.gold.toFixed(0)} gold, ${c.at === null ? "charged only if cancelled" : `charged ${when(c.at)} if it fails`}; completing it cancels it`
              : c.kind === "missed"
                ? `Missed occurrences of "${m.tasks[c.taskId!]?.name}": ${c.qi.toFixed(0)} Qi, ${c.gold.toFixed(0)} gold at ${when(c.at!)}`
                : `${words(c.path)} idle: ${c.qi.toFixed(0)} Qi, ${c.gold.toFixed(0)} gold at ${when(c.at!)} (${relative(c.at!, now)})`}
          </T>
        ))}
      </Card>

      {stale.length > 0 ? (
        <Card title="Repetition">
          {stale.map((s) => (
            <T key={s.taskId}>
              I&apos;ve completed &quot;{s.name}&quot; too many times; it pays {Math.round(s.multiplier * 100)}% now. A harder version (&quot;{s.name} II&quot;) starts fresh.
            </T>
          ))}
        </Card>
      ) : null}

      {taskForm ? (
        <NewTask key={taskForm.key} initial={taskForm.initial} onClose={() => setTaskForm(null)} />
      ) : (
        <Button label="New task" kind="ghost" onPress={() => setTaskForm({ key: Date.now(), initial: {} })} />
      )}
      {questForm ? <QuestForm onClose={() => setQuestForm(false)} /> : <Button label="New quest" kind="ghost" onPress={() => setQuestForm(true)} />}

      {archived.length > 0 ? (
        <Card title="Archived">
          {archived.map(([id, t]) => (
            <Row key={id}>
              <T>{t.name}</T>
              <Button
                label="Restore"
                kind="ghost"
                onPress={() => void act({ type: "MainTaskRestored", taskId: id, schedule: { kind: "recurring", count: t.recurring!.count, per: t.recurring!.per } }, `Restored ${t.name}`, id)}
              />
            </Row>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

/** A standalone task: the form, then the summary, then it closes and points at the new task (rulings 220, 228). */
function NewTask({ initial, onClose }: { initial: Partial<TaskDraft>; onClose: () => void }) {
  const { log } = useStore();
  const spotlight = useSpotlight();
  return (
    <TaskForm
      title={initial.name ? `Do again: ${initial.name}` : "New task"}
      submitLabel="Create the task"
      initial={initial}
      onCancel={onClose}
      onSubmit={async (d) => {
        const taskId = Crypto.randomUUID();
        const schedule =
          d.kind === "once" ? { kind: "once" as const, deadline: endOfLocalDay(d.date!) } : { kind: "recurring" as const, count: Number(d.count), per: d.per };
        const r = await log({ type: "MainTaskDefined", ...draftFields(d, taskId), schedule });
        if (!r.ok) return r.message;
        onClose();
        spotlight(taskId, `Task "${d.name.trim()}" added.`);
        return null;
      }}
    />
  );
}
