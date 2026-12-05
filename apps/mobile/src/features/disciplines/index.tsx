/**
 * Step 2+ disciplines (ruling 201): from Spirit Realm on, the cultivator
 * names new disciplines studied beside the core (DisciplinesStudied), at
 * least one before Spirit Realm's tribulations; from Void God on, their own
 * discipline (OwnDisciplineNamed), before Void God's tribulations. Both are
 * free; renaming the own discipline is logged in the integrity log.
 */
import { useState } from "react";
import { REALM_STEP } from "@cultivation/rules";
import { useStore } from "../../lib/store";
import { Button, Card, Field, Note, Row, T } from "../../lib/ui";

export function DisciplinesCard() {
  const { state, log } = useStore();
  const [studied, setStudied] = useState("");
  const [own, setOwn] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const step = REALM_STEP[state.main.realm];
  if (step < 2) return null;
  const p = state.progress;

  const addStudied = async () => {
    const r = await log({ type: "DisciplinesStudied", disciplines: [studied.trim()] });
    setNote({ text: r.ok ? `Studying ${studied.trim()}.` : r.message, error: !r.ok });
    if (r.ok) setStudied("");
  };
  const nameOwn = async () => {
    const r = await log({ type: "OwnDisciplineNamed", name: own.trim() });
    setNote({ text: r.ok ? `Your discipline: ${own.trim()}.` : r.message, error: !r.ok });
    if (r.ok) {
      setOwn("");
      setRenaming(false);
    }
  };

  return (
    <Card title="Disciplines">
      <T muted>Core: {p.areas.main ?? "—"}</T>
      {p.studied.length > 0 ? <T>Studying: {p.studied.join(", ")}</T> : <T>Name at least one new discipline to study beside your core. Spirit Realm&apos;s tribulations wait for it.</T>}
      <Row>
        <Field label={p.studied.length > 0 ? "Another discipline" : "A new discipline"} value={studied} onChangeText={setStudied} maxLength={200} />
      </Row>
      <Button label="Study it" kind={p.studied.length > 0 ? "ghost" : "primary"} disabled={!studied.trim()} onPress={() => void addStudied()} />
      {step >= 3 ? (
        <>
          {p.ownDiscipline !== null && !renaming ? (
            <>
              <T>Your own discipline: {p.ownDiscipline}</T>
              <Button label="Rename it" kind="ghost" onPress={() => setRenaming(true)} />
            </>
          ) : (
            <>
              {p.ownDiscipline === null ? <T>Name your own discipline. Void God&apos;s tribulations wait for it.</T> : <T muted>A rename is free and logged in the integrity log.</T>}
              <Field label="Your own discipline" value={own} onChangeText={setOwn} maxLength={200} />
              <Row>
                <Button label={p.ownDiscipline === null ? "Name it" : "Rename"} disabled={!own.trim()} onPress={() => void nameOwn()} />
                {renaming ? <Button label="Cancel" kind="ghost" onPress={() => setRenaming(false)} /> : null}
              </Row>
            </>
          )}
        </>
      ) : null}
      <Note text={note?.text ?? null} error={note?.error} />
    </Card>
  );
}
