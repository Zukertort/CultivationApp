/**
 * The quest form (rulings 220, 227): name, optional description, the
 * deadline (no default), the tribulation it prepares for, and its members,
 * each added with "Add new task" through the task form (no recurring option;
 * a member's own date within the quest's). Members are listed and removable
 * until the quest is saved; a confirmation summary comes before it starts.
 */
import { useState } from "react";
import { View } from "react-native";
import * as Crypto from "expo-crypto";
import { DateField, endOfLocalDay } from "../../lib/fields";
import { useStore } from "../../lib/store";
import { Button, C, Card, Chip, Field, Note, Row, T, useSpotlight } from "../../lib/ui";
import { LOCK_NOTE, TaskForm, draftFields, draftSummary, type TaskDraft } from "./form";

interface Member {
  taskId: string;
  draft: TaskDraft;
}

export function QuestForm({ onClose }: { onClose: () => void }) {
  const { state, log } = useStore();
  const spotlight = useSpotlight();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [due, setDue] = useState<Date | null>(null);
  const [prep, setPrep] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [adding, setAdding] = useState(false);
  const [review, setReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const demonName = (id: string) => state.soul.demons[id]?.name ?? "a demon";
  const tribulations = Object.entries(state.tribulations.items).filter(([, t]) => t.status === "open" || t.status === "failed");

  const check = (): string | null => {
    if (!name.trim()) return "Give the quest a name.";
    if (!due) return "Pick the quest's date: there is no default.";
    if (members.length < 2) return "A quest bundles at least 2 tasks: add them with \"Add new task\".";
    if (members.some((m) => m.draft.date && endOfLocalDay(m.draft.date) > endOfLocalDay(due))) return "A member's date is after the quest's: move it or the quest's date.";
    return null;
  };

  const start = async () => {
    const problem = check();
    if (problem) return setError(problem);
    const questId = Crypto.randomUUID();
    const r = await log({
      type: "MainQuestDefined",
      questId,
      name: name.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
      deadline: endOfLocalDay(due!),
      tasks: members.map((m) => ({ ...draftFields(m.draft, m.taskId), ...(m.draft.date ? { deadline: endOfLocalDay(m.draft.date) } : {}) })),
      ...(prep ? { tribulationId: prep } : {}),
    });
    if (!r.ok) {
      setReview(false);
      return setError(r.message);
    }
    onClose();
    spotlight(questId, `Quest "${name.trim()}" begins with ${members.length} tasks.`);
  };

  if (review && due) {
    return (
      <Card title="New quest: confirm">
        <T style={{ fontWeight: "700" }}>{name.trim()}</T>
        <T muted>{`Due ${due.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} at 23:59`}</T>
        <T muted>{description.trim() ? `Description: ${description.trim()}` : "No description (it can be added once later)"}</T>
        {prep ? <T muted>{`Prepares for "${state.tribulations.items[prep]?.title ?? ""}"`}</T> : null}
        {members.map((m) => (
          <View key={m.taskId} style={{ gap: 2, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6 }}>
            <T>{m.draft.name.trim()}</T>
            {draftSummary(m.draft, demonName, true).map((line) => (
              <T key={line} muted>
                {line}
              </T>
            ))}
          </View>
        ))}
        <T style={{ color: C.gold }}>{LOCK_NOTE} Members can be added later; a whole quest can be cancelled.</T>
        <Note text={error} error />
        <Row>
          <Button label="Start quest" onPress={() => void start()} />
          <Button label="Back" kind="ghost" onPress={() => setReview(false)} />
        </Row>
      </Card>
    );
  }

  return (
    <Card title="New quest">
      <T muted>Quests are only for related tasks (related by time or topic). The bonus grows with the members&apos; total work.</T>
      <Field label="Quest name" value={name} onChangeText={setName} maxLength={120} />
      <Field label="Description (optional; if left empty it can be added once later)" value={description} onChangeText={setDescription} maxLength={2000} multiline />
      <DateField value={due} onChange={setDue} />
      {tribulations.length > 0 ? (
        <>
          <T muted>Prepares for a tribulation (display only)</T>
          <Row>
            {tribulations.map(([tid, t]) => (
              <Chip key={tid} label={t.title} on={prep === tid} onPress={() => setPrep(prep === tid ? null : tid)} />
            ))}
          </Row>
        </>
      ) : null}
      <T style={{ fontWeight: "700" }}>{`Tasks (${members.length}; 2 to 52)`}</T>
      {members.length === 0 ? <T muted>No tasks yet.</T> : null}
      {members.map((m) => (
        <View key={m.taskId} style={{ gap: 2, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6 }}>
          <Row>
            <T style={{ flex: 1 }}>{m.draft.name.trim()}</T>
            <Button label="Remove" kind="ghost" onPress={() => setMembers((ms) => ms.filter((x) => x.taskId !== m.taskId))} />
          </Row>
          <T muted>{draftSummary(m.draft, demonName, true)[0]}</T>
        </View>
      ))}
      {adding ? (
        <TaskForm
          member
          title="New task in this quest"
          submitLabel="Add to the quest"
          questDeadline={due}
          onCancel={() => setAdding(false)}
          onSubmit={async (draft) => {
            if (members.length >= 52) return "A quest holds at most 52 tasks.";
            const key = draft.name.trim().toLowerCase();
            if (members.some((m) => m.draft.name.trim().toLowerCase() === key)) return "Two tasks in one quest can't share a name.";
            setMembers((ms) => [...ms, { taskId: Crypto.randomUUID(), draft }]);
            setAdding(false);
            return null;
          }}
        />
      ) : (
        <Button label="Add new task" kind="ghost" onPress={() => setAdding(true)} />
      )}
      <Note text={error} error />
      <Row>
        <Button
          label="Review"
          onPress={() => {
            const problem = check();
            setError(problem);
            if (!problem) setReview(true);
          }}
          disabled={!name.trim()}
        />
        <Button label="Close" kind="ghost" onPress={onClose} />
      </Row>
    </Card>
  );
}
