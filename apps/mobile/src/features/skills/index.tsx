/**
 * Skills (Body; ruling 219): the cultivator defines a skill with its ranks, the
 * last of which is what they call mastery (SkillDefined), and records ranks
 * as they reach them (SkillRankAchieved) with optional evidence, a photo or a
 * link like the claim form. The same rank can be recorded again with new
 * evidence; a lower rank is rejected (ranks are never lost). Masteries unlock
 * poses (never lost) and each grants a halo and a halo ticket.
 *
 * Also here: the pose summary (emblem, name, bonus, the next pose's
 * requirement) shown on Body and in Home's character card (ruling 230), and
 * the halo with its tickets.
 */
import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import * as Crypto from "expo-crypto";
import type { ClaimEvidence, Evidence } from "@cultivation/schema";
import { haloVisibleUntil, poseStatus, rankUpPaysAt, readyHaloTickets, RULES_V1, skillNamed } from "@cultivation/rules";
import { now as clockNow } from "../../lib/clock";
import { useDeviceSetting } from "../../lib/device-setting";
import { EvidencePicker } from "../../lib/evidence";
import { Icon } from "../../lib/icons";
import { useStore } from "../../lib/store";
import { Button, C, Card, Chip, Field, Note, Row, Spot, T, cap, useSpotlight, when } from "../../lib/ui";

/** The System's word for a paid rank-up, rotating (ruling 253). */
const RANK_UP_LINES = [
  (sk: string, rank: string) => `Rank up! '${sk}' reached ${rank}. Keep up the hard work!`,
  (sk: string, rank: string) => `'${sk}': ${rank}. Every rank is proof of your training.`,
  (sk: string, rank: string) => `Your body remembers what your will demanded. '${sk}' is now ${rank}.`,
];

const POSE_MARK = ["I", "II", "III", "IV", "V"];
const POSE_MEDAL = ["pose_1", "pose_2", "pose_3", "pose_4", "pose_5"] as const;
const pct = (x: number) => `+${Math.round(x * 100)}% Qi`;

/**
 * The pose medal (ruling 248, amends 230): Standing plain bronze, Heroic bronze laurel, Warrior silver swords,
 * Knight gold shield, King jade-gold crown. The old I-V mark is the fallback when the image is missing.
 */
export function PoseMedal({ index, size = 44 }: { index: number; size?: number }) {
  const medal = POSE_MEDAL[index];
  return medal ? <Icon name={medal} size={size} fallback={POSE_MARK[index]} /> : null;
}

/** Emblem, pose name and bonus, and what the next pose needs (ruling 230). */
export function PoseSummary() {
  const { state } = useStore();
  const p = poseStatus(state);
  return (
    <Row gap={10}>
      <PoseMedal index={p.index} />
      <View style={{ flex: 1, gap: 2 }}>
        <T>{`${cap(p.name)} pose${p.qiBonus > 0 ? ` · ${pct(p.qiBonus)} on every gain` : " · no bonus"}`}</T>
        <T muted>
          {p.next
            ? `Next: ${cap(p.next.name)} at ${p.next.minMastered} ${p.next.minMastered === 1 ? "mastery" : "masteries"} (${pct(p.next.qiBonus)}); ${p.next.minMastered - p.mastered} to go`
            : "The highest pose: poses are never lost."}
        </T>
      </View>
    </Row>
  );
}

/** Pose, halo and halo tickets on Body. */
export function PoseCard() {
  const { state, now } = useStore();
  const haloUntil = haloVisibleUntil(state, now);
  const tickets = readyHaloTickets(state, now);
  return (
    <Card title="Pose and halo" right={<T muted>{`${state.masteries.length} mastered`}</T>}>
      <PoseSummary />
      <T muted>
        {haloUntil !== null
          ? `Halo showing until ${when(haloUntil)} (${RULES_V1.halo.visibleDays} days after the last mastery).`
          : `No halo: it shows for ${RULES_V1.halo.visibleDays} days after each mastery.`}
      </T>
      {tickets.length === 0 ? (
        <T muted>{`No halo tickets ready. Each mastery grants one, kept ${RULES_V1.halo.ticketDays} days.`}</T>
      ) : (
        <>
          <T>{`Halo tickets ready: ${tickets.length}. The next level-up or breakthrough spends the one expiring first (+${Math.round(RULES_V1.halo.legendaryBonus * 100)}% legendary chance).`}</T>
          {tickets.map((t, i) => (
            <T key={`${t.grantedAt}-${i}`} muted>{`Ticket ${i + 1}: expires ${when(t.expiresAt)}${t.bonus !== undefined ? ` (legendary, +${Math.round(t.bonus * 100)}%)` : ""}`}</T>
          ))}
        </>
      )}
    </Card>
  );
}

function EvidenceView({ evidence }: { evidence: Evidence }) {
  if (evidence.kind === "link") return <T muted>{`Evidence: ${evidence.ref}`}</T>;
  if (evidence.ref.startsWith("web-photo:")) return <T muted>Evidence: a photo</T>;
  return (
    <Row>
      <T muted>Evidence:</T>
      <Image source={{ uri: evidence.ref }} style={{ width: 48, height: 48, borderRadius: 6 }} />
    </Row>
  );
}

/** Every skill with its current rank and mastery, and a panel to record a rank. */
export function SkillsCard() {
  const { state } = useStore();
  const skills = Object.entries(state.skills);
  return (
    <Card title="Skills">
      <T muted>Your Body discipline&apos;s skills and their ranks. The last rank is your mastery: it unlocks poses and grants a halo. Ranks are never lost.</T>
      {skills.length === 0 ? <T muted>No skills yet. Define one below.</T> : null}
      {skills.map(([id, sk]) => (
        <Spot key={id} id={id}>
          <SkillRow id={id} />
        </Spot>
      ))}
    </Card>
  );
}

function SkillRow({ id }: { id: string }) {
  const { state, log } = useStore();
  const spotlight = useSpotlight();
  const sk = state.skills[id]!;
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const [evidence, setEvidence] = useState<ClaimEvidence[]>([]);
  const [error, setError] = useState<string | null>(null);
  const top = sk.ranks.length - 1;
  const mastered = sk.rank === top;
  const current = sk.rank;

  const record = async () => {
    if (pick === null) return;
    const ev = evidence[0];
    const r = await log({
      type: "SkillRankAchieved",
      skillId: id,
      rankIndex: pick,
      ...(ev && ev.kind !== "file" ? { evidence: { kind: ev.kind, ref: ev.ref } } : {}),
    });
    if (!r.ok) return setError(r.message);
    const rank = sk.ranks[pick]!;
    setOpen(false);
    setPick(null);
    setEvidence([]);
    setError(null);
    const newMastery = r.after.masteries.length > r.before.masteries.length;
    const posed = poseStatus(r.after).name !== poseStatus(r.before).name;
    // A paid rank-up (ruling 253): the rotating line, the gold, the reward sound and a small burst.
    const paid = r.after.skills[id]!.rankPaidAt !== sk.rankPaidAt;
    const gold = r.after.gold - r.before.gold;
    const mastery = `Mastery of ${sk.name}! A halo and a halo ticket are yours${posed ? `, and the ${cap(poseStatus(r.after).name)} pose` : ""}.`;
    if (pick === current) spotlight(id, `"${rank}" in ${sk.name}: new evidence recorded.`);
    else if (paid) {
      const line = RANK_UP_LINES[pick % RANK_UP_LINES.length]!(sk.name, rank);
      spotlight(id, `${newMastery ? `${mastery} ` : ""}${line}${gold > 0 ? ` (+${gold.toFixed(1)} gold)` : ""}`, { celebrate: true });
    } else {
      const next = rankUpPaysAt(r.after.skills[id]!, RULES_V1);
      const unpaid = Number.isFinite(next) && next > clockNow() ? ` One paid rank-up a week per skill: the next pays from ${when(next)}.` : "";
      spotlight(id, newMastery ? `${mastery}${unpaid}` : `${sk.name}: rank "${rank}" reached.${unpaid}`);
    }
  };

  const sameRank = pick !== null && pick === current;
  return (
    <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
      <Row>
        <T style={{ fontWeight: "700" }}>{sk.name}</T>
        {mastered ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="skill_mastered" size={22} fallback="✓" />
            <T style={{ color: C.gold, fontWeight: "700" }}>Mastered</T>
          </View>
        ) : null}
      </Row>
      {sk.discipline !== null && sk.discipline !== state.progress.areas.body ? <T muted>{`from ${sk.discipline}`}</T> : null}
      <T muted>{`Rank: ${current === null ? "none yet" : `${sk.ranks[current]} (${current + 1} of ${sk.ranks.length})`} · Mastery: ${sk.ranks[top]}`}</T>
      {!mastered ? <RankUpPay paysAt={rankUpPaysAt(sk, RULES_V1)} /> : null}
      {sk.evidence ? <EvidenceView evidence={sk.evidence} /> : null}
      {open ? (
        <View style={{ gap: 8 }}>
          <T muted>Which rank? A lower one can&apos;t be recorded; your current one again needs new evidence.</T>
          <Row>
            {sk.ranks.map((r, i) => {
              const lower = current !== null && i < current;
              return (
                <Chip
                  key={`${r}-${i}`}
                  label={`${i === top ? "★ " : ""}${r}${i === current ? " (now)" : ""}`}
                  on={pick === i}
                  onPress={() => (lower ? setError("Ranks are never lost: a lower rank can't be recorded.") : (setPick(i), setError(null)))}
                />
              );
            })}
          </Row>
          <EvidencePicker
            value={evidence}
            onChange={setEvidence}
            max={1}
            intro={sameRank ? "New evidence (required for the same rank): a photo or a link." : "Evidence (optional): a photo of the belt or credential, or a link to a video. Photos stay on this phone."}
          />
          <Note text={error} error />
          <Row>
            <Button label={pick === null ? "Pick a rank" : `Record "${sk.ranks[pick]}"`} onPress={() => void record()} disabled={pick === null || (sameRank && evidence.length === 0)} />
            <Button
              label="Close"
              kind="ghost"
              onPress={() => {
                setOpen(false);
                setError(null);
              }}
            />
          </Row>
        </View>
      ) : (
        <Button label={mastered ? "Record new evidence" : "Record a rank"} kind="ghost" onPress={() => (setOpen(true), setPick(mastered ? top : null))} />
      )}
    </View>
  );
}

/** What the next new rank pays, or when it pays again (ruling 253). */
function RankUpPay({ paysAt }: { paysAt: number }) {
  const { now, state } = useStore();
  if (state.progress.diedAt !== null) return <T muted>While dead, a new rank pays nothing.</T>;
  return paysAt > now ? (
    <T muted>{`A new rank is recorded now, but pays nothing until ${when(paysAt)} (one paid rank-up a week per skill).`}</T>
  ) : (
    <T muted>{`The next new rank pays ${RULES_V1.skills.rankUpGold} gold, with your gold bonuses.`}</T>
  );
}

/** Define a skill: its name and its ranks in order; the last is mastery. Closes on save (ruling 228). */
/** What a skill is (ruling 259), shown above the form's fields the first time, then behind a "?". */
const skillGuidance = (discipline: string) =>
  `A skill is part of your Body discipline (${discipline}): something you train and can demonstrate with your body, like a technique, a lift or a form. Ranks are its milestones, in order, from your first to mastery (the last rank): a belt, a weight, a distance, a form performed cleanly. 2 to 10 ranks. Keep one skill per technique: a new milestone is a rank, not a new skill. If you master a skill and keep progressing, continue it as a new skill ('Deadlift 2'). Other activities belong elsewhere: artistic practice in Soul, study and work in Main.`;

export function NewSkillCard() {
  const { log, state } = useStore();
  const spotlight = useSpotlight();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useDeviceSetting<boolean>("skill_guidance_seen", false);
  const [help, setHelp] = useState(false);
  // Once the form has shown the guidance in full, later opens keep it behind the "?".
  useEffect(() => {
    if (open && !seen) return () => setSeen(true);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const discipline = state.progress.areas.body;
  const [name, setName] = useState("");
  const [ranksText, setRanksText] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!open) return <Button label="New skill" kind="ghost" onPress={() => setOpen(true)} />;

  const ranks = ranksText
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);
  const tooLong = ranks.find((r) => r.length > 40);
  // Unique names and at least two ranks (ruling 252), said before saving.
  const taken = name.trim() && skillNamed(state, name) ? name.trim() : null;
  const minRanks = RULES_V1.skills.minRanks;

  const define = async () => {
    if (taken) return;
    if (ranks.length < minRanks) return setError(`List at least ${minRanks} ranks, lowest first: mastery means progressing past a first rank.`);
    if (ranks.length > RULES_V1.skills.maxRanks) return setError(`At most ${RULES_V1.skills.maxRanks} ranks.`);
    if (tooLong) return setError(`"${tooLong.slice(0, 20)}…" is longer than 40 characters.`);
    const skillId = Crypto.randomUUID();
    const r = await log({ type: "SkillDefined", skillId, name: name.trim(), ranks, ...(discipline ? { discipline } : {}) });
    if (!r.ok) return setError(r.message);
    setOpen(false);
    setName("");
    setRanksText("");
    setError(null);
    spotlight(skillId, `Skill "${name.trim()}" defined. Mastery is "${ranks[ranks.length - 1]}".`);
  };

  return (
    <Card title="New skill" right={seen ? <Button label={help ? "Hide ?" : "?"} kind="ghost" onPress={() => setHelp(!help)} /> : undefined}>
      <T style={{ fontWeight: "700" }}>{`Body discipline: ${discipline ?? "not decided yet"}`}</T>
      {!seen || help ? <T muted>{skillGuidance(discipline ?? "your Body area")}</T> : null}
      <Field label="Skill" value={name} onChangeText={setName} maxLength={80} placeholder="BJJ" />
      {taken ? <T style={{ color: C.danger }}>{`You already have a skill named '${taken}'. If this is a new skill, give it a different name (e.g. '${taken} 2').`}</T> : null}
      <Field label="Ranks, lowest first, one per line" value={ranksText} onChangeText={setRanksText} multiline placeholder={"White belt\nBlue belt"} />
      {ranks.length > 0 ? <T>{`${ranks.length} rank${ranks.length === 1 ? "" : "s"} · Mastery: ${ranks[ranks.length - 1]}`}</T> : null}
      <T muted>{`At least ${minRanks} ranks; the last is your mastery. Ranks can't be changed after saving.`}</T>
      <Note text={error} error />
      <Row>
        <Button label="Define the skill" onPress={() => void define()} disabled={!name.trim() || !!taken || ranks.length < minRanks} />
        <Button label="Close" kind="ghost" onPress={() => setOpen(false)} />
      </Row>
    </Card>
  );
}
