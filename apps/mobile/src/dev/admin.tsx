/**
 * DEV ONLY. Admin controls, shown only while the dev panel's admin mode is on
 * (lib/admin). They write events that are not a player option: the game stays
 * finishable through fixes, not self-overrides (ruling 84).
 */
import { useState } from "react";
import { Alert } from "react-native";
import type { ClassId } from "@cultivation/schema";
import { REALM_STEP, nextRealm, ownDisciplineDecided, realmStatus, type Realm } from "@cultivation/rules";
import type { AdminControls, Result } from "../lib/admin";
import { ClassPicker } from "../lib/classes";
import { useStore } from "../lib/store";
import { Button, Card, Field, Row, T } from "../lib/ui";

/**
 * Ruling 84: advance one step for free, logged. Out of Foundation it must pick the class (ruling 113); into Spirit
 * Realm or above it names a studied discipline, into Void God or above the own one with its description (ruling 242).
 */
function RealmOverride({ realm, onResult }: { realm: Realm; onResult: Result }) {
  const { state, log } = useStore();
  const [open, setOpen] = useState(false);
  const [cls, setCls] = useState<ClassId | null>(null);
  const [studied, setStudied] = useState("");
  const [ownName, setOwnName] = useState("");
  const [ownDescription, setOwnDescription] = useState("");
  const status = realmStatus(state);
  if (!status.next) return null;
  const leavingFoundation = realm === "foundation_establishment" && status.next.kind === "breakthrough" && state.class.id === null;
  const into = status.next.kind === "breakthrough" ? nextRealm(realm) : undefined;
  const needsStudied = into !== undefined && REALM_STEP[into] >= 2 && state.progress.studied.length === 0;
  const needsOwn = into !== undefined && REALM_STEP[into] >= 3 && !ownDisciplineDecided(state);
  const blocked = (leavingFoundation && cls === null) || (needsStudied && !studied.trim()) || (needsOwn && (!ownName.trim() || !ownDescription.trim()));
  const payload = {
    ...(cls ? { class: cls } : {}),
    ...(needsStudied ? { studied: [studied.trim()] } : {}),
    ...(needsOwn ? { ownDiscipline: { name: ownName.trim(), description: ownDescription.trim() } } : {}),
  };
  if (!open) return <Button label="Admin: manual override…" kind="ghost" onPress={() => setOpen(true)} />;
  return (
    <Card title="Admin: manual override">
      <T muted>Admin tool, not a player option. Advances one level or realm, ignoring Qi and tribulations. It costs nothing and earns no legendary roll, but it stays in the integrity log.</T>
      {leavingFoundation ? <ClassPicker value={cls} onChange={setCls} /> : null}
      {needsStudied ? <Field label="A discipline studied beside the core (Spirit Realm assumes one)" value={studied} onChangeText={setStudied} maxLength={200} /> : null}
      {needsOwn ? (
        <>
          <Field label="Your own discipline (Void God assumes it)" value={ownName} onChangeText={setOwnName} maxLength={200} />
          <Field label="What it is and its scope" value={ownDescription} onChangeText={setOwnDescription} multiline maxLength={2000} />
        </>
      ) : null}
      <Row>
        <Button
          label="Override"
          kind="danger"
          disabled={blocked}
          onPress={() =>
            Alert.alert("Advance by override?", "It is logged in the integrity log.", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Override",
                style: "destructive",
                onPress: () =>
                  void log({ type: "RealmOverride", ...payload }).then((r) => {
                    onResult(r.ok, r.ok ? "Advanced by override (logged)." : r.message);
                    if (r.ok) setOpen(false);
                  }),
              },
            ])
          }
        />
        <Button label="Close" kind="ghost" onPress={() => setOpen(false)} />
      </Row>
    </Card>
  );
}

export const ADMIN_CONTROLS: AdminControls = { RealmOverride };
