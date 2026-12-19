/**
 * The Tasks tab: the filter chips (ruling 256), open tasks and quests most
 * urgent first, coming tax and repetition, the creation forms (rulings
 * 220-228), archived tasks, and tasks done this week (calibrate or do again)
 * collapsed at the bottom.
 */
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import * as Crypto from "expo-crypto";
import { cultivationStreak, deviationStatus, mainTaskStatus, staleTasks, taxForecast } from "@cultivation/rules";
import { useDeviceSetting } from "../../lib/device-setting";
import { endOfLocalDay } from "../../lib/fields";
import { useStore } from "../../lib/store";
import { Amount, Button, Card, Chip, Row, Screen, T, relative, useSpotlight, useSpotlightTarget, when, words } from "../../lib/ui";
import { FILTERS, filterShowing, visibleItems, type TaskFilter } from "./filter";
import { NewItemButton, Sheet } from "./new-sheet";
import { TaskForm, draftFields, type TaskDraft } from "./form";
import { QuestForm } from "./quest-form";
import { DoneRecently, QuestCard, TaskRow, useAct } from "./rows";

export function TasksScreen() {
  const { state, now } = useStore();
  const act = useAct();
  const m = state.main;
  const [taskForm, setTaskForm] = useState<{ key: number; initial: Partial<TaskDraft> } | null>(null);
  const [questForm, setQuestForm] = useState(false);
  const [menu, setMenu] = useState(false);
  const closeTask = useCallback(() => setTaskForm(null), []);
  const closeQuest = useCallback(() => setQuestForm(false), []);
  // The filter and the expanded quests are device settings (ruling 256).
  const [filter, setFilter] = useDeviceSetting<TaskFilter>("tasks_filter", "today", (raw) => {
    const v = JSON.parse(raw) as TaskFilter;
    return FILTERS.some((f) => f.value === v) ? v : null;
  });
  const [expanded, setExpanded] = useDeviceSetting<string[]>("tasks_quests_expanded", []);
  const toggleQuest = (id: string) => setExpanded(expanded.includes(id) ? expanded.filter((x) => x !== id) : [...expanded.filter((x) => m.quests[x]), id]);

  // A new (or spotlighted) item the filter hides switches to a filter that shows it, and opens its quest (ruling 256).
  const target = useSpotlightTarget();
  useEffect(() => {
    if (!target) return;
    const t = m.tasks[target.id];
    if (!t && !m.quests[target.id]) return;
    const f = filterShowing(filter, state, target.id, now);
    if (f !== filter) setFilter(f);
    if (t?.questId && !expanded.includes(t.questId)) setExpanded([...expanded, t.questId]);
    // Only when the spotlight moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.seq]);

  const status = (id: string) => mainTaskStatus(state, id);
  const { tasks, quests } = visibleItems(filter, state, now);
  const archived = Object.entries(m.tasks).filter(([id, t]) => t.recurring && status(id) === "archived");
  const label = FILTERS.find((f) => f.value === filter)!.label;
  const deviation = deviationStatus(state);
  const streak = cultivationStreak(state);
  const stale = staleTasks(state);
  const tax = taxForecast(state);

  // The "+" and the forms as sheets over the list (ruling 257).
  const overlay = taskForm ? (
    <Sheet onClose={closeTask}>
      <NewTask key={taskForm.key} initial={taskForm.initial} onClose={closeTask} />
    </Sheet>
  ) : questForm ? (
    <Sheet onClose={closeQuest}>
      <QuestForm onClose={closeQuest} />
    </Sheet>
  ) : (
    <NewItemButton
      open={menu}
      setOpen={setMenu}
      onTask={() => {
        setMenu(false);
        setTaskForm({ key: Date.now(), initial: {} });
      }}
      onQuest={() => {
        setMenu(false);
        setQuestForm(true);
      }}
    />
  );

  return (
    <Screen overlay={overlay}>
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

      <Row>
        {FILTERS.map((f) => (
          <Chip key={f.value} label={f.label} on={filter === f.value} onPress={() => setFilter(f.value)} />
        ))}
      </Row>

      {filter !== "quests" ? (
        <Card title={filter === "today" ? "Due today" : filter === "week" ? "Due this week" : "Tasks"}>
          {tasks.length === 0 ? <T muted>{filter === "all" ? "No open tasks." : `Nothing ${filter === "today" ? "due today" : "due this week"} outside quests.`}</T> : null}
          {tasks.map((id) => (
            <TaskRow key={id} id={id} t={m.tasks[id]!} />
          ))}
        </Card>
      ) : null}

      {quests.length === 0 && filter !== "today" && filter !== "week" ? <T muted>No open quests.</T> : null}
      {quests.map((id) => (
        <QuestCard key={id} id={id} q={m.quests[id]!} expanded={expanded.includes(id)} onToggle={() => toggleQuest(id)} />
      ))}
      {filter !== "all" ? <T muted>{`Showing "${label}". "All" shows every open task and quest.`}</T> : null}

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

      <DoneRecently onAgain={(initial) => setTaskForm({ key: Date.now(), initial })} />
      {/* Room under the last card for the "+" (ruling 257). */}
      <View style={{ height: 64 }} />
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
          d.kind === "once" ? { kind: "once" as const, deadline: endOfLocalDay(d.date!) } : { kind: "recurring" as const, count: Number(d.count), per: d.per, ...(d.per === "week" ? { weekday: d.weekday } : {}) };
        const r = await log({ type: "MainTaskDefined", ...draftFields(d, taskId), schedule });
        if (!r.ok) return r.message;
        onClose();
        spotlight(taskId, `Task "${d.name.trim()}" added.`);
        return null;
      }}
    />
  );
}
