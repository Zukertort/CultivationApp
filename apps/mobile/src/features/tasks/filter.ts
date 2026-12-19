/**
 * The Tasks tab's filters and urgency order (ruling 256). Display only: derived from the state, no events.
 *
 * - Today (the default): one-time tasks due by the end of today (overdue and expired included), recurring tasks still
 *   owed in their period (a weekly one from its day until done or the week ends, ruling 291), and quests whose
 *   nearest open date is today or earlier.
 * - This week: the same through the end of the 7th day (today and the next six).
 * - Quests: only the quest cards.
 * - All: everything open.
 */
import { effectiveDeadline, mainQuestStatus, mainTaskStatus, periodProgress, weekdayReached, type CultivatorState } from "@cultivation/rules";

export type TaskFilter = "today" | "week" | "quests" | "all";

export const FILTERS: { value: TaskFilter; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "quests", label: "Quests" },
  { value: "all", label: "All" },
];

/** The end of the local day `days` days after `now`'s (23:59:59.999). */
export function endOfDay(now: number, days = 0): number {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

const isOpen = (st: string | null) => st === "open" || st === "expired";

/**
 * When a task next needs doing, for the order: a one-time task's (or its quest's) deadline; a recurring task's time
 * today when it has one and is owed, else its period's end. Done recurring tasks sort last.
 */
export function taskUrgency(state: CultivatorState, id: string, now: number): number {
  const t = state.main.tasks[id];
  if (!t) return Infinity;
  const p = periodProgress(state, id);
  if (p) {
    if (p.done >= p.count) return Number.MAX_SAFE_INTEGER;
    if (t.time && p.per === "day") {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      return d.getTime() + t.time.minutes * 60_000;
    }
    return p.endsAt;
  }
  const due = t.due ?? (t.questId ? state.main.quests[t.questId]?.due : null) ?? null;
  return due ? effectiveDeadline(due, state.rest, now) : Infinity;
}

function horizon(filter: TaskFilter, now: number): number {
  return filter === "today" ? endOfDay(now) : filter === "week" ? endOfDay(now, 6) : Infinity;
}

/** Whether an open standalone task or quest member shows under the filter (members show inside their quest). */
export function taskShows(filter: TaskFilter, state: CultivatorState, id: string, now: number): boolean {
  if (filter === "all") return true;
  if (filter === "quests") return false;
  const p = periodProgress(state, id);
  if (p) return p.done < p.count && (filter === "week" || weekdayReached(state, id, now));
  return taskUrgency(state, id, now) <= horizon(filter, now);
}

/** A quest's open members, completed count, total and next date (its nearest open member's, else its own). */
export function questProgress(state: CultivatorState, questId: string, now: number) {
  const q = state.main.quests[questId]!;
  const open = q.taskIds.filter((id) => isOpen(mainTaskStatus(state, id)));
  const done = q.taskIds.filter((id) => mainTaskStatus(state, id) === "completed").length;
  const own = effectiveDeadline(q.due, state.rest, now);
  const next = Math.min(own, ...open.map((id) => taskUrgency(state, id, now)));
  return { open, done, total: q.taskIds.length, next };
}

export function questShows(filter: TaskFilter, state: CultivatorState, questId: string, now: number): boolean {
  if (filter === "all" || filter === "quests") return true;
  return questProgress(state, questId, now).next <= horizon(filter, now);
}

/** The open standalone tasks and quests under the filter, most urgent first. */
export function visibleItems(filter: TaskFilter, state: CultivatorState, now: number) {
  const tasks = Object.keys(state.main.tasks)
    .filter((id) => state.main.tasks[id]!.questId === null && isOpen(mainTaskStatus(state, id)) && taskShows(filter, state, id, now))
    .sort((a, b) => taskUrgency(state, a, now) - taskUrgency(state, b, now));
  const quests = Object.keys(state.main.quests)
    .filter((id) => isOpen(mainQuestStatus(state, id)) && questShows(filter, state, id, now))
    .sort((a, b) => questProgress(state, a, now).next - questProgress(state, b, now).next);
  return { tasks, quests };
}

/**
 * The filter to show a newly created item under (ruling 256): the current one when it already shows it, else the
 * first that does. A quest member shows inside its quest.
 */
export function filterShowing(current: TaskFilter, state: CultivatorState, id: string, now: number): TaskFilter {
  const t = state.main.tasks[id];
  const shows = (f: TaskFilter) =>
    t ? (t.questId !== null ? questShows(f, state, t.questId, now) : taskShows(f, state, id, now)) : state.main.quests[id] ? questShows(f, state, id, now) : true;
  if (shows(current)) return current;
  return (FILTERS.map((f) => f.value).find(shows) ?? "all") as TaskFilter;
}
