/**
 * Your data: the log export (the backup until the server exists, and the
 * debug bundle the simulator replays) and "Start a new journey" (ruling 188).
 */
import { useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { buildLabel } from "../../lib/build-info";
import { exportDebugBundle } from "../../lib/debug-bundle";
import { useJourney } from "../../lib/journey";
import { useStore } from "../../lib/store";
import { Button, C, Card, Field, Note, T } from "../../lib/ui";
import { NEW_JOURNEY_PHRASE, WHAT_IS_DELETED, WHAT_STAYS, wipeCultivator } from "./new-journey";

function ExportButton({ label, onDone }: { label: string; onDone?: () => void }) {
  const { events, state } = useStore();
  const { dbName } = useJourney();
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const run = async () => {
    try {
      const name = await exportDebugBundle(events, state, dbName);
      setNote({ text: `Exported ${name}. Keep it somewhere safe: it is your journey's only backup.`, error: false });
      onDone?.();
    } catch (e) {
      setNote({ text: `Export failed: ${e instanceof Error ? e.message : String(e)}`, error: true });
    }
  };
  return (
    <>
      <Button label={label} kind="ghost" onPress={() => void run()} />
      <Note text={note?.text ?? null} error={note?.error} />
    </>
  );
}

export function ExportCard() {
  const { events, state } = useStore();
  return (
    <Card title="Export the log">
      <T muted>
        {`A dated .json file with all ${events.length} events, this build (${buildLabel()}) and ${state.anomalies.length} replay anomalies. It is the backup of your journey: the log lives only on this phone until the server exists.`}
      </T>
      <ExportButton label="Export the log" />
    </Card>
  );
}

type Step = "closed" | "warn" | "confirm" | "wiping";

export function NewJourneyCard() {
  const db = useSQLiteContext();
  const { isRealLog, restart } = useJourney();
  const [step, setStep] = useState<Step>("closed");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Ruling 238: once "Export the log first" has opened the share sheet (it can't confirm the file was saved).
  const [exported, setExported] = useState(false);

  const wipe = async () => {
    setStep("wiping");
    try {
      const r = await wipeCultivator(db);
      if (r.problems.length > 0) console.warn(`New journey: the log is deleted, but: ${r.problems.join("; ")}`);
      restart();
    } catch (e) {
      setError(`Nothing was restarted: ${e instanceof Error ? e.message : String(e)}`);
      setStep("confirm");
    }
  };

  if (!isRealLog) {
    return (
      <Card title="Start a new journey">
        <T muted>A dev scenario is open. Go back to my log in the dev panel first; a scenario is reset by loading it again.</T>
      </Card>
    );
  }
  return (
    <Card title="Start a new journey">
      <T muted>Deletes everything and returns to the oath, as a new cultivator.</T>
      {step === "closed" ? <Button label="Start a new journey…" kind="ghost" onPress={() => setStep("warn")} /> : null}
      {step === "warn" ? (
        <>
          <T style={{ color: C.danger }}>This deletes, from this phone, with no way back:</T>
          {WHAT_IS_DELETED.map((w) => (
            <T key={w}>{`• ${w}`}</T>
          ))}
          <T muted>{WHAT_STAYS}</T>
          <T>Export the log first if you may want it later.</T>
          <ExportButton label="Export the log first" onDone={() => setExported(true)} />
          <Button label={exported ? "Continue" : "Continue without exporting"} kind="ghost" onPress={() => setStep("confirm")} />
          <Button label="Cancel" kind="ghost" onPress={() => setStep("closed")} />
        </>
      ) : null}
      {step === "confirm" || step === "wiping" ? (
        <>
          <T>{`Type ${NEW_JOURNEY_PHRASE} to delete everything and start over.`}</T>
          <Field label="Confirmation" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} maxLength={20} />
          <Note text={error} error />
          <Button
            label={step === "wiping" ? "Deleting…" : exported ? "Delete my past and start a new journey" : "Delete everything and start over"}
            kind="danger"
            onPress={() => void wipe()}
            disabled={typed.trim() !== NEW_JOURNEY_PHRASE || step === "wiping"}
          />
          <Button
            label="Cancel"
            kind="ghost"
            onPress={() => {
              setTyped("");
              setExported(false);
              setStep("closed");
            }}
            disabled={step === "wiping"}
          />
        </>
      ) : null}
    </Card>
  );
}
