/**
 * Disciplines (rulings 201, 241, 242). Studied disciplines beside the core
 * (DisciplinesStudied): optional from Nascent Soul, at least one before
 * Spirit Realm's tribulations. The own discipline (OwnDisciplineNamed, with
 * its description; OwnDisciplineDescribed to define, widen or narrow it):
 * named from Spirit Realm on and required before its breakthrough, so Void
 * God starts with it decided. It can't be removed or emptied; renames and new
 * descriptions are free and logged in the integrity log.
 */
import { useState } from "react";
import { REALM_STEP, ownDisciplineDecided } from "@cultivation/rules";
import { useStore } from "../../lib/store";
import { Button, C, Card, Field, Note, Row, T } from "../../lib/ui";

/** What the realm still needs before anything else (after an override, or a log from before ruling 241). */
export function disciplineMissing(state: ReturnType<typeof useStore>["state"]): "studied" | "own" | null {
  const step = REALM_STEP[state.main.realm];
  if (step >= 2 && state.progress.studied.length === 0) return "studied";
  if (step >= 3 && !ownDisciplineDecided(state)) return "own";
  return null;
}

export function DisciplinesCard() {
  const { state, log } = useStore();
  const [studied, setStudied] = useState("");
  const [own, setOwn] = useState("");
  const [description, setDescription] = useState("");
  const [editing, setEditing] = useState<"none" | "rename" | "describe">("none");
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const realm = state.main.realm;
  const step = REALM_STEP[realm];
  if (step < 2 && realm !== "nascent_soul") return null;
  const p = state.progress;
  const missing = disciplineMissing(state);
  const result = (ok: boolean, text: string) => setNote({ text, error: !ok });

  const addStudied = async () => {
    const r = await log({ type: "DisciplinesStudied", disciplines: [studied.trim()] });
    result(r.ok, r.ok ? `Studying ${studied.trim()}.` : r.message);
    if (r.ok) setStudied("");
  };
  const nameOwn = async () => {
    const r = await log({ type: "OwnDisciplineNamed", name: own.trim(), ...(description.trim() ? { description: description.trim() } : {}) });
    result(r.ok, r.ok ? `Your discipline: ${own.trim()}.` : r.message);
    if (r.ok) {
      setOwn("");
      setDescription("");
      setEditing("none");
    }
  };
  const describe = async () => {
    const r = await log({ type: "OwnDisciplineDescribed", description: description.trim() });
    result(r.ok, r.ok ? "The discipline is redefined (logged in the integrity log)." : r.message);
    if (r.ok) {
      setDescription("");
      setEditing("none");
    }
  };

  const naming = p.ownDiscipline === null || editing === "rename";
  const describing = p.ownDiscipline !== null && (p.ownDescription === null || editing === "describe");

  return (
    <Card title={missing ? "First, your disciplines" : "Disciplines"} right={missing ? <T style={{ color: C.gold }}>needed</T> : undefined}>
      <T muted>Core: {p.areas.main ?? "—"}</T>
      {p.studied.length > 0 ? (
        <T>Studying: {p.studied.join(", ")}</T>
      ) : step < 2 ? (
        <T muted>You may name the new discipline you&apos;ll study in Spirit Realm now; it is needed there before its tribulations.</T>
      ) : (
        <T style={{ color: C.gold }}>Name at least one new discipline to study beside your core. Spirit Realm&apos;s tribulations wait for it.</T>
      )}
      <Field label={p.studied.length > 0 ? "Another discipline" : "A new discipline"} value={studied} onChangeText={setStudied} maxLength={200} />
      <Button label="Study it" kind={p.studied.length > 0 || step < 2 ? "ghost" : "primary"} disabled={!studied.trim()} onPress={() => void addStudied()} />

      {step >= 2 ? (
        <>
          {p.ownDiscipline !== null ? (
            <>
              <T style={{ fontWeight: "700" }}>{`Your own discipline: ${p.ownDiscipline}`}</T>
              {p.ownDescription !== null ? <T>{p.ownDescription}</T> : null}
            </>
          ) : (
            <T style={{ color: step >= 3 ? C.gold : C.text }}>
              {step >= 3
                ? "Name and describe your own discipline. This realm's tribulations wait for it."
                : "Name and describe your own discipline before Spirit Realm's breakthrough: it waits for it, so Void God starts with it decided."}
            </T>
          )}
          {naming ? (
            <>
              {p.ownDiscipline !== null ? <T muted>A rename is free and logged in the integrity log.</T> : null}
              <Field label="Your own discipline" value={own} onChangeText={setOwn} maxLength={200} />
              {p.ownDiscipline === null ? (
                <Field label="What it is and its scope" value={description} onChangeText={setDescription} multiline maxLength={2000} />
              ) : null}
              <Row>
                <Button label={p.ownDiscipline === null ? "Name it" : "Rename"} disabled={!own.trim() || (p.ownDiscipline === null && !description.trim())} onPress={() => void nameOwn()} />
                {editing === "rename" ? <Button label="Cancel" kind="ghost" onPress={() => setEditing("none")} /> : null}
              </Row>
            </>
          ) : describing ? (
            <>
              <T muted>
                {p.ownDescription === null ? "Describe it: what it is and its scope." : "Define, widen or narrow it. Free, and logged in the integrity log; it can't be left empty."}
              </T>
              <Field label="What it is and its scope" value={description} onChangeText={setDescription} multiline maxLength={2000} />
              <Row>
                <Button label="Save the description" disabled={!description.trim()} onPress={() => void describe()} />
                {editing === "describe" ? <Button label="Cancel" kind="ghost" onPress={() => setEditing("none")} /> : null}
              </Row>
            </>
          ) : (
            <Row>
              <Button label="Rename it" kind="ghost" onPress={() => setEditing("rename")} />
              <Button
                label="Edit the description"
                kind="ghost"
                onPress={() => {
                  setDescription(p.ownDescription ?? "");
                  setEditing("describe");
                }}
              />
            </Row>
          )}
        </>
      ) : null}
      <Note text={note?.text ?? null} error={note?.error} />
    </Card>
  );
}
