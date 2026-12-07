/**
 * Golden tickets (Body; ruling 176): with the Lion at a full meter, each
 * completed routine earns a ticket; a spin uses one and pays a prize from
 * the odds table. The roll stands in for the server's (the temporary
 * on-device roller writes the prize into the RouletteSpun event), so
 * replaying never re-rolls it. The roulette gives at most one legendary item
 * per 365 rolling days; a legendary hit inside that window pays the gold
 * prize instead, and the card says until when.
 */
import { useState } from "react";
import { View } from "react-native";
import type { RoulettePrize } from "@cultivation/schema";
import { RULES_V1, legendaryCapEndsAt, type CultivatorState } from "@cultivation/rules";
import { Icon } from "../../lib/icons";
import { spinRoulette } from "../../lib/roller";
import { useStore, type LogResult } from "../../lib/store";
import { Button, C, Card, Note, T, when } from "../../lib/ui";

const PRIZE_LABEL: Record<RoulettePrize, string> = {
  gold: "Gold",
  qi: "Qi",
  gain_potion: "A gain potion",
  legendary_potion: "A legendary potion",
  legendary: "Legendary!",
  scale: "A golden dragon scale!",
};

type Band = keyof typeof RULES_V1.roulette.oddsBp;
const BAND_LABEL: Record<Band, string> = {
  gold: `${RULES_V1.roulette.goldPrize} gold (with bonuses)`,
  qi: `${RULES_V1.roulette.qiPrize} Qi (with bonuses)`,
  potion: "A potion (gain or legendary)",
  legendary: "A legendary item of your realm",
  scale: "A golden dragon scale",
};

/** The odds table as shown, from the config. */
export function rouletteOdds(): { band: Band; label: string; percent: number }[] {
  const o = RULES_V1.roulette.oddsBp;
  return (Object.keys(o) as Band[]).map((b) => ({ band: b, label: BAND_LABEL[b], percent: o[b] / 100 }));
}

/** What a spin paid, from the state before and after. */
export function describeSpin(r: Extract<LogResult, { ok: true }>, prize: RoulettePrize): string {
  const b = r.before;
  const a = r.after;
  const gold = a.gold - b.gold;
  const qi = a.qi - b.qi;
  switch (prize) {
    case "gold":
      return `+${gold.toFixed(1)} gold.`;
    case "qi":
      return `+${qi.toFixed(1)} Qi.`;
    case "gain_potion":
      return "In the stash: +10% gold and Qi for 24 hours once drunk.";
    case "legendary_potion":
      return "In the stash: drunk, it adds 5% to the next realm breakthrough's legendary roll.";
    case "legendary":
      return a.gear.items.length > b.gear.items.length ? "Legendary! A legendary item of your realm: see the Store." : `The roulette's legendary item is still capped: the gold prize instead, +${gold.toFixed(1)} gold.`;
    case "scale":
      return a.inventory.wings && !b.inventory.wings
        ? "The nine scales merge into golden wings: +50% Qi and +100% gold."
        : `+${Math.round(RULES_V1.scales.qiBonusEach * 100)}% Qi and +${Math.round(RULES_V1.scales.goldBonusEach * 100)}% gold, compounding with each scale (${a.inventory.scales} of ${RULES_V1.scales.forWings} for the wings).`;
  }
}

export function legendaryCapText(state: CultivatorState, now: number): string {
  const ends = legendaryCapEndsAt(state, "roulette", now);
  return ends === null
    ? `The roulette can give a legendary item now (${(RULES_V1.roulette.oddsBp.legendary / 100).toFixed(1)}% a spin).`
    : `The roulette gave a legendary item in the last ${RULES_V1.gear.legendaryCapDays} days: until ${when(ends)}, a legendary hit pays the gold prize instead.`;
}

export function GoldenTicketsCard() {
  const { state, now, log } = useStore();
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const tickets = state.goldenTickets;
  const lionFull = state.companion.tier === "lion";

  const spin = async () => {
    const input = spinRoulette();
    const r = await log(input);
    setNote(r.ok ? { text: `${PRIZE_LABEL[input.prize]}: ${describeSpin(r, input.prize)}`, error: false } : { text: r.message, error: true });
  };

  return (
    <Card title="Golden tickets" right={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="golden_ticket" size={20} />
          <T style={{ color: C.gold }}>{String(tickets)}</T>
        </View>
      }>
      <T muted>
        {lionFull
          ? "At Lion with a full meter, every completed routine earns a golden ticket."
          : "Golden tickets come at Lion: with its meter full, every completed routine earns one."}
      </T>
      <Button label={tickets > 0 ? "Spin the roulette" : "No ticket to spin"} onPress={() => void spin()} disabled={tickets < 1} />
      <Note text={note?.text ?? null} error={note?.error} />
      <View style={{ gap: 2 }}>
        {rouletteOdds().map((o) => (
          <T key={o.band} muted>{`${o.label}: ${o.percent}%`}</T>
        ))}
      </View>
      <T muted>{legendaryCapText(state, now)}</T>
    </Card>
  );
}
