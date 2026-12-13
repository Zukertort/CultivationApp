import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Alert, View } from "react-native";
import * as Crypto from "expo-crypto";
import { REPENT_OATH, TRIBULATION_OATH, type ClaimEvidence } from "@cultivation/schema";
import {
  DAY,
  RULES_V1,
  completionCost,
  effectiveDeadline,
  isSetRealm,
  previousRealm,
  realmFactor,
  realmStatus,
  stepAhead,
  tribulationAddPrice,
  tribulationDeletePrice,
  tribulationEditPrice,
  tribulationStatus,
  type StepAheadMissing,
  type Tribulation,
} from "@cultivation/rules";
import { DisciplinesCard, disciplineMissing } from "../features/disciplines";
import { HallOfFameLink } from "../features/hall";
import { useAdvice, useAdvisor } from "../lib/advisor";
import { CompletionCard } from "../lib/completion";
import { EvidencePicker } from "../lib/evidence";
import { DateField, dayIn, daysLeft, endOfLocalDay } from "../lib/fields";
import { OathPanel } from "../lib/oath";
import { now as clockNow } from "../lib/clock";
import { useStore } from "../lib/store";
import { Button, C, Card, Field, Note, Row, Screen, Spot, T, Toggle, useSpotlight, when, words } from "../lib/ui";

type Result = (ok: boolean, text: string) => void;

/** What to do next in each realm and its self-check question, shown after a breakthrough (the realm intro). */
const REALM_INTRO: Record<string, { next: string; question: string }> = {
  foundation_establishment: {
    next: "Declare tribulations to conquer. The first three you complete raise you to mid, late and great circle (completing one costs 350 Qi; a claim with evidence completes at once). Then form your core: pick the core discipline and your class.",
    question: "Is this the field I want to pursue?",
  },
  core_formation: {
    next: "Declare the tribulations that would make you a professional. Levels come at 30, 60 and 90% of them completed (counted from 5), the breakthrough at 100%.",
    question: "Am I a professional yet, or what is missing?",
  },
  nascent_soul: {
    next: "Define the achievements that would make you an expert, then lock the set within 90 days. Claims open after the lock; completing every one transcends to Spirit Realm.",
    question: "Am I an expert, or am I lacking something?",
  },
  spirit_realm: {
    next: "Step 2. Name a new discipline to study beside your core, then define the set that combines them into your own dao and lock it within 90 days. Completing every one breaks through to Void God.",
    question: "Do I know the bases to create a new discipline?",
  },
  void_god: {
    next: "Name your own discipline, then define the set that earns it recognition and lock it within 90 days. Completing every one breaks through to Golden God.",
    question: "Is my discipline recognized as real?",
  },
  golden_god: { next: "Define the set that turns recognition into real-world achievements, and lock it within 90 days.", question: "Do people follow my path?" },
  true_god: { next: "Define the set that builds a community with its own rules, and lock it within 90 days.", question: "Do my followers pursue the path on their own?" },
  sovereign: { next: "Define the set that sustains your legacy over years, and lock it within 90 days. Completing it makes you Immortal.", question: "Is there anything left for me to learn or achieve?" },
  immortal: {
    next: "Immortal never breaks through. Declare tribulations that challenge your own dao, endlessly; each one completed adds to your tally and the hall of fame.",
    question: "Can any tribulation still break me?",
  },
};

export default function Trials() {
  const { state, now, log } = useStore();
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const realm = state.main.realm;
  // The realm's guidance comes from the advisor (ruling 184): static text now, the LLM's later.
  const purpose = useAdvice((a) => a.tribulationGuidance(realm), realm);
  const p = state.progress;
  const result: Result = (ok, text) => setNote({ text, error: !ok });

  const items = Object.entries(state.tribulations.items).map(([id, t]) => ({ id, t, st: tribulationStatus(state, id)! }));
  const active = items.filter((x) => x.st === "open" || x.st === "failed");
  const passed = items.filter((x) => x.st === "passed" && x.t.realm === realm && x.t.closedAt === null);
  const past = items.filter((x) => !active.includes(x) && !passed.includes(x));
  const declarable = realm !== "qi_condensation";
  const previous = previousRealm(realm);
  const status = realmStatus(state);
  const { entered } = useLocalSearchParams<{ entered?: string }>();
  const intro = REALM_INTRO[realm];
  // What the realm assumes comes before anything else in it (rulings 241, 242).
  const discFirst = disciplineMissing(state) !== null;

  return (
    <Screen>
      <CompletionCard />
      {discFirst ? <DisciplinesCard /> : null}
      <HeadsUp />
      {entered === realm && intro ? (
        <Card title={`Breakthrough: ${words(realm)}`}>
          <T>{intro.next}</T>
          <T muted>Ask yourself: {intro.question}</T>
          <Button label="Got it" kind="ghost" onPress={() => router.setParams({ entered: undefined })} />
        </Card>
      ) : null}
      <Card title={`${words(realm)} tribulations`}>
        {purpose ? (
          <>
            <T>{purpose.purpose}</T>
            {purpose.good.length ? <T muted>Good: {purpose.good.join("; ")}.</T> : null}
            {purpose.bad.length ? <T muted>Not tribulations: {purpose.bad.join("; ")}.</T> : null}
            {purpose.selfCheck ? <T muted>Ask yourself: {purpose.selfCheck}</T> : null}
            <T muted>{purpose.note}</T>
          </>
        ) : null}
        {status.tally !== null ? <T style={{ color: C.gold }}>{`Immortal tally: ${status.tally} tribulation${status.tally === 1 ? "" : "s"} completed`}</T> : null}
        <HallOfFameLink />
      </Card>

      {discFirst ? null : <DisciplinesCard />}

      <Note text={note?.text ?? null} error={note?.error} />

      {isSetRealm(realm) && p.lockedAt === null ? (
        <Card title="Lock the set">
          <T muted>
            Until the lock, edits and deletions are free and claims wait. Lock by {when(p.enteredAt + RULES_V1.realms.lockWithinDays * DAY)}, or the set locks as it stands. After
            it, {realm === "nascent_soul" ? "adding stays free" : `adding costs ${RULES_V1.tribulations.addAfterLockQi * realmFactor(realm)} Qi`} and edits and deletions cost the normal prices.
          </T>
          <Button
            label="Lock the set"
            onPress={() =>
              Alert.alert(`Lock ${words(realm)}'s set?`, "Claims open; edits and deletions start to cost.", [
                { text: "Not yet", style: "cancel" },
                { text: "Lock", onPress: () => void log({ type: "TribulationSetLocked" }).then((r) => result(r.ok, r.ok ? "The set is locked." : r.message)) },
              ])
            }
          />
        </Card>
      ) : null}

      {active.map(({ id, t, st }) => (
        <Spot key={id} id={id}>
          <TribulationCard id={id} t={t} st={st} onResult={result} />
        </Spot>
      ))}
      {passed.length > 0 ? (
        <Card title="Passed in this realm">
          {passed.map(({ id, t }) => (
            <PassedRow key={id} id={id} t={t} onResult={result} />
          ))}
        </Card>
      ) : null}

      {declarable ? <Declare onResult={result} /> : null}
      {previous ? <Repent previous={previous} onResult={result} /> : null}

      {past.length > 0 ? (
        <Card title="Record">
          {past.map(({ id, t, st }) => (
            <T key={id} muted>
              {t.title} · {words(t.realm)} · {st}
              {t.passedAt ? ` ${when(t.passedAt)}` : ""}
            </T>
          ))}
        </Card>
      ) : null}
      <T muted>{when(now)}</T>
    </Screen>
  );
}

/** What a step ahead still waits for besides completions (ruling 240). */
function missingText(m: StepAheadMissing): string {
  switch (m.kind) {
    case "core_min_set":
      return `Core Formation counts from a set of ${m.min}: declare ${m.min - m.declared} more (now ${m.declared}).`;
    case "lock":
      return "Lock the set: claims wait for it.";
    case "choice":
      return "Form your core: pick the core discipline and your class (Realm).";
    case "discipline":
      return "Name and describe your own discipline (Disciplines, above).";
  }
}

/**
 * Ruling 240: before the next completion levels up or breaks through, say so, naming where it leads, what is still
 * missing, and the open and failed tribulations the breakthrough closes at no cost (ruling 109).
 */
function HeadsUp() {
  const { state } = useStore();
  const a = stepAhead(state);
  if (!a || a.completionsLeft > 1) return null;
  const where = `${words(a.realm)}${a.level ? `, ${a.level.replace(/_/g, " ")}` : ""}`;
  const verb = a.kind === "breakthrough" ? `breaks you through to ${where}` : `raises you to ${where}`;
  const lead =
    a.completionsLeft === 1
      ? a.missing.length === 0
        ? `Your next completed tribulation ${verb}.`
        : `Your next completed tribulation ${verb}, once the rest below is done.`
      : `The tribulations it needs are completed: once the rest below is done, it ${verb}.`;
  return (
    <Card title={a.kind === "breakthrough" ? "Breakthrough ahead" : "Level-up ahead"}>
      <T style={{ color: C.gold }}>{lead}</T>
      {a.missing.map((m) => (
        <T key={m.kind}>{`Still missing: ${missingText(m)}`}</T>
      ))}
      {a.closes.length > 0 ? (
        <>
          <T muted>The breakthrough closes these at no cost; they stay in the record:</T>
          {a.closes.map((c) => (
            <T key={c.tribulationId}>{`• ${c.title} (${c.status})`}</T>
          ))}
        </>
      ) : null}
    </Card>
  );
}

function Declare({ onResult }: { onResult: Result }) {
  const { state, log } = useStore();
  const spotlight = useSpotlight();
  const addQi = tribulationAddPrice(state);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [criteria, setCriteria] = useState("");
  const [due, setDue] = useState(() => dayIn(30));
  const [error, setError] = useState<string | null>(null);
  if (!open) return <Button label="Declare a tribulation" onPress={() => setOpen(true)} />;
  // Closes on save and points at the new tribulation; a refusal keeps the input (ruling 228).
  const declare = async () => {
    const tribulationId = Crypto.randomUUID();
    const r = await log({ type: "TribulationDeclared", tribulationId, title: title.trim(), criteria: criteria.trim(), deadline: endOfLocalDay(due) });
    if (!r.ok) return setError(r.message);
    setError(null);
    setTitle("");
    setCriteria("");
    setOpen(false);
    onResult(true, "");
    spotlight(tribulationId, `Declared: ${title.trim()}. The criteria are locked now; edits cost Qi after the first hour.`);
  };
  return (
    <Card title="Declare a tribulation">
      <T muted>A specific, checkable result and a deadline, written before you start. There are no extensions: a missed deadline fails and costs Qi and gold.</T>
      {addQi > 0 ? <T muted>{`The set is locked: adding to it costs ${addQi} Qi.`}</T> : null}
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={120} />
      <Field label="Criteria: what exactly counts as passing" value={criteria} onChangeText={setCriteria} multiline maxLength={2000} />
      <DateField title="Deadline (at least 24 hours out, at most a year)" value={due} onChange={setDue} minDays={1} />
      <Note text={error} error />
      <Row>
        <Button label="Declare" onPress={() => void declare()} disabled={!title.trim() || !criteria.trim()} />
        <Button label="Close" kind="ghost" onPress={() => setOpen(false)} />
      </Row>
    </Card>
  );
}

const price = (p: { qi: number; gold: number }) => (p.qi === 0 && p.gold === 0 ? "free" : `${p.qi.toFixed(1)} Qi${p.gold ? ` and ${p.gold.toFixed(1)} gold` : ""}`);

function TribulationCard({ id, t, st, onResult }: { id: string; t: Tribulation; st: string; onResult: Result }) {
  const { state, now, log } = useStore();
  const advisor = useAdvisor();
  const [mode, setMode] = useState<"none" | "claim" | "edit" | "reschedule">("none");
  const [evidence, setEvidence] = useState<ClaimEvidence[]>([]);
  const [title, setTitle] = useState(t.title);
  const [criteria, setCriteria] = useState(t.criteria);
  const [due, setDue] = useState(() => dayIn(14));
  const deadline = t.due ? effectiveDeadline(t.due, state.rest, now) : null;

  const claim = async () => {
    // The optional review (ruling 69) goes through the advisor: "skipped" until the part 7 LLM provider.
    const review = await advisor.reviewClaim({ realm: t.realm, title: t.title, criteria: t.criteria, evidence: evidence.length }).catch(() => ({ marker: "skipped" as const, notes: [] }));
    const r = await log({
      type: "TribulationClaimed",
      tribulationId: id,
      oath: TRIBULATION_OATH,
      llmReview: review.marker,
      ...(evidence.length > 0 ? { evidence } : {}),
    });
    const fastTrack = r.ok && t.realm === "foundation_establishment" && evidence.length > 0;
    onResult(r.ok, r.ok ? (fastTrack ? `Passed and completed by its evidence: ${t.title} (logged as fast track).` : `Passed: ${t.title}.`) : r.message);
    if (r.ok) {
      setMode("none");
      setEvidence([]);
    }
  };
  /** Rulings 76 and 169: in Foundation the evidence completes the tribulation at once; elsewhere it is stored with the claim. */
  const claimNote = () => {
    const cost = completionCost(t.realm);
    const n = evidence.length;
    return t.realm === "foundation_establishment" && n > 0
        ? `With ${n === 1 ? "this evidence" : `these ${n} pieces of evidence`}, the tribulation completes at once: no Qi is spent. The claim is logged in the integrity log as a fast-track claim.`
        : n > 0
          ? `The evidence is stored with the claim.${cost > 0 ? ` Completing it still costs ${cost} Qi from your balance, when you choose.` : ""}`
          : cost > 0
            ? `Completing it then costs ${cost} Qi from your balance, when you choose.${t.realm === "foundation_establishment" ? " With evidence, a Foundation claim completes at once for free." : ""}`
            : "";
  };
  const edit = async () => {
    const changes = { ...(title.trim() !== t.title ? { title: title.trim() } : {}), ...(criteria.trim() !== t.criteria ? { criteria: criteria.trim() } : {}) };
    const r = await log({ type: "TribulationEdited", tribulationId: id, ...changes });
    onResult(r.ok, r.ok ? "Edited (logged in the integrity log)." : r.message);
    if (r.ok) setMode("none");
  };
  const reschedule = async () => {
    const r = await log({ type: "TribulationRescheduled", tribulationId: id, deadline: endOfLocalDay(due) });
    onResult(r.ok, r.ok ? "A new date is set; the attempt starts over." : r.message);
    if (r.ok) setMode("none");
  };
  const del = () => {
    const pr = tribulationDeletePrice(state, id, clockNow());
    Alert.alert(`Tribulation: ${t.title}`, `Delete this tribulation? It costs ${price(pr)}${pr.kind === "open" ? " (taken like a failure, more than failing)" : ""} and is logged in the integrity log.`, [
      { text: "Keep it", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void log({ type: "TribulationDeleted", tribulationId: id }).then((r) => onResult(r.ok, r.ok ? "Deleted (logged)." : r.message)) },
    ]);
  };

  const editPrice = tribulationEditPrice(state, id, now);
  return (
    <Card title={t.title} right={<T style={{ color: st === "failed" ? C.danger : C.gold }}>{st}</T>}>
      <T>{t.criteria}</T>
      <T muted>
        {words(t.realm)}
        {deadline ? ` · due ${when(deadline)} · ${daysLeft(deadline, now)}` : " · no date: set a new one"}
        {t.failures ? ` · failed ${t.failures}x` : ""}
        {t.edits ? ` · edited ${t.edits}x` : ""}
      </T>
      {mode === "claim" ? (
        <View style={{ gap: 8 }}>
          <EvidencePicker value={evidence} onChange={setEvidence} />
          {/* The oath as a button (ruling 231): the text and one acknowledging button that claims. */}
          <OathPanel title="The claim oath" oath={TRIBULATION_OATH} label="I swear it: claim" onSwear={() => void claim()}>
            {claimNote() ? <T muted>{claimNote()}</T> : null}
          </OathPanel>
          <Button label="Back" kind="ghost" onPress={() => setMode("none")} />
        </View>
      ) : mode === "edit" ? (
        <View style={{ gap: 8 }}>
          <Field label="Title" value={title} onChangeText={setTitle} maxLength={120} />
          <Field label="Criteria" value={criteria} onChangeText={setCriteria} multiline maxLength={2000} />
          <T muted>
            This edit costs {price(editPrice)}
            {editPrice.kind === "late" ? " (last quarter: the cost of a failure)" : ""}.
          </T>
          <Row>
            <Button label="Save edit" onPress={() => void edit()} disabled={title.trim() === t.title && criteria.trim() === t.criteria} />
            <Button label="Back" kind="ghost" onPress={() => setMode("none")} />
          </Row>
        </View>
      ) : mode === "reschedule" ? (
        <View style={{ gap: 8 }}>
          <DateField title="New deadline" value={due} onChange={setDue} minDays={1} />
          <Row>
            <Button label="Set the date" onPress={() => void reschedule()} />
            <Button label="Back" kind="ghost" onPress={() => setMode("none")} />
          </Row>
        </View>
      ) : (
        <Row>
          {st === "open" ? <Button label="Claim" onPress={() => setMode("claim")} /> : null}
          {st === "failed" ? <Button label="New date" onPress={() => setMode("reschedule")} /> : null}
          <Button label="Edit" kind="ghost" onPress={() => setMode("edit")} />
          <Button label="Delete" kind="danger" onPress={del} />
        </Row>
      )}
    </Card>
  );
}

/** A pass of the current realm can be deleted as faked (ruling 126). */
function PassedRow({ id, t, onResult }: { id: string; t: Tribulation; onResult: Result }) {
  const { state, log } = useStore();
  const fake = () => {
    const pr = tribulationDeletePrice(state, id, clockNow());
    Alert.alert(
      `Tribulation: ${t.title}`,
      `Was this pass faked? Deleting it costs ${price(pr)} and logs it as faked. Your level stays; the count toward the next step drops until another pass replaces it.`,
      [
        { text: "Keep it", style: "cancel" },
        { text: "It was faked", style: "destructive", onPress: () => void log({ type: "TribulationDeleted", tribulationId: id }).then((r) => onResult(r.ok, r.ok ? "Deleted as faked (logged)." : r.message)) },
      ],
    );
  };
  return (
    <Row>
      <T>{t.title}</T>
      <T muted>{t.passedAt ? when(t.passedAt) : ""}</T>
      <Button label="It was faked" kind="danger" onPress={fake} />
    </Row>
  );
}

/** Rulings 101-107: admit faked tribulations of the previous realm and drop back to it. */
function Repent({ previous, onResult }: { previous: string; onResult: Result }) {
  const { state, log } = useStore();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const candidates = Object.entries(state.tribulations.items).filter(([, t]) => t.realm === previous && t.status === "passed" && t.closedAt === null);
  const count = state.progress.repents[state.main.realm] ?? 0;
  if (!open) return <Button label="Repent…" kind="ghost" onPress={() => setOpen(true)} />;
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const repent = () =>
    Alert.alert(
      "Repent?",
      `You drop to ${words(previous)}; the marked tribulations fail and need new dates, with no Qi refund. This would be repent ${count + 1} in this realm; from the 2nd on it costs items, gold and Qi, and the 5th kills the avatar.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Repent",
          style: "destructive",
          onPress: () =>
            void log({ type: "Repented", oath: REPENT_OATH, faked: picked }).then((r) => {
              onResult(r.ok, r.ok ? `Repented. Back to ${words(previous)}.` : r.message);
              if (r.ok) setOpen(false);
            }),
        },
      ],
    );
  return (
    <Card title="Repent">
      <T muted>For tribulations of {words(previous)} you passed by faking them. Mark them (none only if you entered this realm by override).</T>
      <Row>
        {candidates.map(([id, t]) => (
          <Toggle key={id} label={t.title} on={picked.includes(id)} onChange={() => toggle(id)} />
        ))}
      </Row>
      <T style={{ fontStyle: "italic", color: C.gold }}>{REPENT_OATH}</T>
      <Row>
        <Button label="I swear it" kind="danger" onPress={repent} />
        <Button label="Close" kind="ghost" onPress={() => setOpen(false)} />
      </Row>
    </Card>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from "../lib/error-boundary";
