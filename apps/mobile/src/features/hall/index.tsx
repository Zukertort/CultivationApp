/**
 * The Hall of Fame (rulings 96, 203, 237): every completed tribulation by
 * realm, newest first, with its criteria, dates, evidence and the
 * breakthrough it counted toward, and the Immortal tally. Evidence can be
 * added later (TribulationEvidenceAdded): a record only, never a payment or a
 * completion. Each entry keeps an empty tale slot for Roadmap 8, where the
 * LLM writes a tale from the logs and evidence; the hall is also context for
 * the main story.
 */
import { useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { router } from "expo-router";
import type { ClaimEvidence } from "@cultivation/schema";
import { REALMS, RULES_V1, hallOfFame, type EvidenceRef, type HallEntry, type Realm } from "@cultivation/rules";
import { EvidencePicker } from "../../lib/evidence";
import { useStore } from "../../lib/store";
import { Button, C, Card, Note, Row, Screen, T, when, words } from "../../lib/ui";

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

function countedText(c: HallEntry["counted"]): string {
  switch (c.kind) {
    case "step":
      return c.tally ? `Counted in the Immortal tally (${day(c.at)})` : `Counted toward the breakthrough into ${words(c.entered)} (${day(c.at)})`;
    case "pending":
      return c.toward ? `Counts toward the breakthrough into ${words(c.toward)}` : "Counts in this realm";
    case "none":
      return "Closed by a core discipline change before any breakthrough";
  }
}

function EvidenceItem({ e }: { e: EvidenceRef }) {
  const tag = e.later ? ` · added ${day(e.at)}` : "";
  if (e.kind === "link" || e.kind === "file") {
    return (
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(e.ref).catch(() => {})}>
        <T muted>{`🔗 ${e.ref}${tag}`}</T>
      </Pressable>
    );
  }
  if (e.ref.startsWith("web-photo:")) return <T muted>{`A photo${tag}`}</T>;
  return (
    <Row>
      <Image source={{ uri: e.ref }} style={{ width: 56, height: 56, borderRadius: 6 }} />
      {tag ? <T muted>{tag.slice(3)}</T> : null}
    </Row>
  );
}

function Entry({ x }: { x: HallEntry }) {
  const { log } = useStore();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<ClaimEvidence[]>([]);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const room = RULES_V1.tribulations.maxEvidence - x.evidence.length;
  const add = async () => {
    const r = await log({ type: "TribulationEvidenceAdded", tribulationId: x.tribulationId, evidence: picked });
    setNote({ text: r.ok ? "Added to the record." : r.message, error: !r.ok });
    if (r.ok) {
      setPicked([]);
      setAdding(false);
    }
  };
  return (
    <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
      <T style={{ fontWeight: "700", color: C.gold }}>{x.title}</T>
      <T>{x.criteria}</T>
      <T muted>{`Declared ${day(x.declaredAt)} · passed ${when(x.passedAt)}${x.completedAt !== x.passedAt ? ` · completed ${day(x.completedAt)}` : ""}`}</T>
      <T muted>{countedText(x.counted)}</T>
      {x.evidence.length > 0 ? x.evidence.map((e, i) => <EvidenceItem key={`${e.ref}-${i}`} e={e} />) : <T muted>No evidence yet.</T>}
      {/* The tale slot (Roadmap 8): written by the LLM from the logs and evidence, read here. */}
      <T muted style={{ fontStyle: "italic" }}>Tale: not written yet. The chronicler comes with the story.</T>
      {adding ? (
        <View style={{ gap: 6 }}>
          <EvidencePicker
            value={picked}
            onChange={setPicked}
            max={Math.min(10, room)}
            intro="Evidence for the record: photos stay on this phone, links are kept for a future check. It pays nothing and changes no reward."
          />
          <Row>
            <Button label="Add to the record" disabled={picked.length === 0} onPress={() => void add()} />
            <Button label="Cancel" kind="ghost" onPress={() => setAdding(false)} />
          </Row>
        </View>
      ) : room > 0 ? (
        <Button label="Add evidence" kind="ghost" onPress={() => setAdding(true)} />
      ) : null}
      <Note text={note?.text ?? null} error={note?.error} />
    </View>
  );
}

export function HallOfFameScreen() {
  const { state } = useStore();
  const hall = hallOfFame(state);
  const byRealm = new Map<Realm, HallEntry[]>();
  for (const x of hall.entries) byRealm.set(x.realm, [...(byRealm.get(x.realm) ?? []), x]);
  const realms = [...REALMS].reverse().filter((r) => byRealm.has(r));
  return (
    <Screen>
      <Card title="Hall of Fame">
        <T muted>Every tribulation you completed, by realm, newest first. Evidence can be added later: it is a record only and never pays.</T>
        {hall.immortalTally > 0 || state.main.realm === "immortal" ? (
          <T style={{ color: C.gold }}>{`Immortal tally: ${hall.immortalTally} tribulation${hall.immortalTally === 1 ? "" : "s"}`}</T>
        ) : null}
        {hall.entries.length === 0 ? <T>Nothing yet: your first completed tribulation will stand here.</T> : null}
        <Button label="Back to Trials" kind="ghost" onPress={() => router.navigate("/trials")} />
      </Card>
      {realms.map((r) => (
        <Card key={r} title={words(r)} right={<T muted>{`${byRealm.get(r)!.length}`}</T>}>
          {byRealm.get(r)!.map((x) => (
            <Entry key={x.tribulationId} x={x} />
          ))}
        </Card>
      ))}
    </Screen>
  );
}

/** A one-line link to the hall, for Trials and Realm. */
export function HallOfFameLink() {
  const { state } = useStore();
  const n = hallOfFame(state).entries.length;
  return <Button label={`Hall of Fame (${n})`} kind="ghost" onPress={() => router.navigate("/hall")} />;
}
