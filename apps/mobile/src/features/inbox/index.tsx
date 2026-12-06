/**
 * The in-app notification list (design: Notifications; ruling 207): what is
 * not urgent enough for a push, read when the app opens. "Since your last
 * visit": level-ups, breakthroughs and Immortal tallies, legendary items (or
 * the gold paid instead under the cap), and new integrity-log entries.
 * "Coming up": tax charged within 3 days, one-time tasks due within 3 days,
 * claims awaiting completion, golden tickets and wearables waiting, and worn
 * gear that needs care. All of it is derived from the state; only the time of
 * the last visit is kept, in the meta table.
 */
import { useEffect, useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { View } from "react-native";
import { DAY, RULES_V1, awaitingCompletion, effectiveDeadline, mainTaskStatus, taxForecast, wornItem, type CultivatorState } from "@cultivation/rules";
import { getMeta, setMeta } from "../../lib/db";
import { useStore } from "../../lib/store";
import { C, Card, T, when, words } from "../../lib/ui";

export const INBOX_SEEN_KEY = "inbox_seen_at";
const AHEAD = 3 * DAY;
const MAX_NEWS = 10;
const SOURCE: Record<string, string> = { step: "a milestone roll", class: "your class", roulette: "the roulette", soul: "a soul drop" };

export interface InboxItem {
  kind: "news" | "coming";
  at: number;
  text: string;
}

const heldWearables = (s: CultivatorState) => {
  const i = s.inventory;
  return i.soulWearables + i.petKeepWearables + i.petHaloWearables + i.legendarySoulWearables + i.legendaryPetKeepWearables + i.legendaryPetHaloWearables;
};

/** Everything for the list, newest news first, then what comes up soonest. */
export function inboxItems(s: CultivatorState, now: number, seenAt: number): InboxItem[] {
  const news: InboxItem[] = [];
  for (const x of s.progress.steps) {
    if (x.at <= seenAt || x.repented) continue;
    if (x.kind === "level") news.push({ kind: "news", at: x.at, text: `Level-up: ${words(x.realm)}, ${words(x.level ?? "")}` });
    if (x.kind === "breakthrough") news.push({ kind: "news", at: x.at, text: `Breakthrough into ${words(x.realm)}${x.legendary ? ", with a legendary item" : ""}` });
    if (x.kind === "tally") news.push({ kind: "news", at: x.at, text: "An Immortal tribulation completed: the tally grows" });
  }
  for (const r of s.gear.legendary) {
    if (r.at <= seenAt) continue;
    news.push({ kind: "news", at: r.at, text: r.itemId !== null ? `Legendary ${r.slot} from ${SOURCE[r.source] ?? r.source}` : `A legendary hit from ${SOURCE[r.source] ?? r.source} paid ${r.gold.toFixed(1)} gold (the 365-day cap)` });
  }
  const flags = s.main.flags.filter((f) => f.at > seenAt);
  if (flags.length > 0) news.push({ kind: "news", at: flags.at(-1)!.at, text: `${flags.length} new integrity-log entr${flags.length === 1 ? "y" : "ies"}` });
  news.sort((a, b) => b.at - a.at);
  // A first visit to a long log shows the latest ten.
  if (news.length > MAX_NEWS) news.splice(MAX_NEWS, news.length - MAX_NEWS, { kind: "news", at: news[MAX_NEWS]!.at, text: `and ${news.length - MAX_NEWS} earlier` });

  const coming: InboxItem[] = [];
  const tax = taxForecast(s).filter((c) => c.at !== null && c.at >= now && c.at <= now + AHEAD);
  if (tax.length > 0) {
    const qi = tax.reduce((a, c) => a + c.qi, 0);
    const gold = tax.reduce((a, c) => a + c.gold, 0);
    coming.push({ kind: "coming", at: Math.min(...tax.map((c) => c.at!)), text: `Tax within 3 days if nothing changes: ${qi.toFixed(1)} Qi, ${gold.toFixed(1)} gold` });
  }
  for (const [id, t] of Object.entries(s.main.tasks)) {
    if (t.recurring || !t.due || mainTaskStatus(s, id) !== "open") continue;
    const due = effectiveDeadline(t.due, s.rest, now);
    if (due >= now && due <= now + AHEAD) coming.push({ kind: "coming", at: due, text: `"${t.name}" is due ${when(due)}` });
  }
  for (const a of awaitingCompletion(s)) {
    coming.push({ kind: "coming", at: now, text: a.ready ? `"${a.title}" can be completed now (${a.cost} Qi)` : `"${a.title}" waits for ${a.cost} Qi to complete` });
  }
  if (s.goldenTickets > 0) coming.push({ kind: "coming", at: now, text: `${s.goldenTickets} golden ticket${s.goldenTickets === 1 ? "" : "s"} to spin (Body, the 💪 button)` });
  const held = heldWearables(s);
  if (held > 0) coming.push({ kind: "coming", at: now, text: `${held} class wearable${held === 1 ? "" : "s"} to wear (Store, Stash)` });
  for (const slot of ["armor", "weapon"] as const) {
    const item = wornItem(s, slot);
    if (item && item.damageBp >= RULES_V1.gear.careAtBp) coming.push({ kind: "coming", at: now, text: `Your ${slot} is ${Math.round(item.damageBp / 100)}% damaged (repair it in the Store)` });
  }
  coming.sort((a, b) => a.at - b.at);
  return [...news, ...coming];
}

/** The list on Home: marks it read when shown, but keeps showing what was new on this visit. */
export function InboxCard() {
  const db = useSQLiteContext();
  const { state, now } = useStore();
  const [seenAt, setSeenAt] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    // A database closing under these (a new journey, a dev scenario switch) just skips the update.
    getMeta(db, INBOX_SEEN_KEY)
      .then((v) => {
        if (cancelled) return;
        setSeenAt(v === null ? 0 : Number(v));
        return setMeta(db, INBOX_SEEN_KEY, String(now));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Read once per visit: later events in this visit show as news until the next one.
  }, [db]); // eslint-disable-line react-hooks/exhaustive-deps
  if (seenAt === null) return null;
  const items = inboxItems(state, now, seenAt);
  const news = items.filter((i) => i.kind === "news");
  const coming = items.filter((i) => i.kind === "coming");
  return (
    <Card title="Notifications">
      {items.length === 0 ? <T muted>Nothing new, nothing waiting.</T> : null}
      {news.length > 0 ? <T style={{ fontWeight: "700" }}>Since your last visit</T> : null}
      {news.map((i, k) => (
        <View key={`n${k}`}>
          <T style={{ color: C.gold }}>{i.text}</T>
          <T muted>{when(i.at)}</T>
        </View>
      ))}
      {coming.length > 0 ? <T style={{ fontWeight: "700" }}>Coming up</T> : null}
      {coming.map((i, k) => (
        <T key={`c${k}`}>{i.text}</T>
      ))}
    </Card>
  );
}
