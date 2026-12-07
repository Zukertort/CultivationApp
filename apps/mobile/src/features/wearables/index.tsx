/**
 * Class wearables (rulings 118, 125, 177): what is held, legendary ones
 * marked, and wearing them (WearableUsed). A soul wearable is worn on a
 * chosen demon: it freezes its growth for 7 days (a legendary one also adds
 * 50% to every hit on it meanwhile). A keep pet wearable holds the
 * companion's tier for 30 days (legendary: +5% gold meanwhile), one at a
 * time. A halo pet wearable becomes a halo ticket for the next legendary roll
 * (+10%, legendary +15%). Effects running now are shown above the list.
 * A class change forfeits held wearables; worn ones keep running.
 */
import { useState } from "react";
import { View } from "react-native";
import type { EventOf } from "@cultivation/schema";
import { RULES_V1, activeHaloTickets, type CultivatorState } from "@cultivation/rules";
import { LEGENDARY_COLOR } from "../../lib/gear";
import { Icon } from "../../lib/icons";
import { useStore } from "../../lib/store";
import { Button, C, Chip, Note, Row, T, when } from "../../lib/ui";

type Kind = EventOf<"WearableUsed">["wearable"];

interface Held {
  kind: Kind;
  legendary: boolean;
  label: string;
  n: number;
  what: string;
}

const w = RULES_V1.classes.wearables;

export function heldWearables(state: CultivatorState): Held[] {
  const inv = state.inventory;
  const all: Held[] = [
    { kind: "soul", legendary: false, label: "Soul wearable", n: inv.soulWearables, what: `freezes a demon's growth for ${w.freezeDays} days` },
    {
      kind: "soul",
      legendary: true,
      label: "Legendary soul wearable",
      n: inv.legendarySoulWearables,
      what: `freezes a demon for ${w.freezeDays} days, and every hit on it does ${Math.round(w.legendary.soulDamageBonus * 100)}% more meanwhile`,
    },
    { kind: "pet_keep", legendary: false, label: "Keep pet wearable", n: inv.petKeepWearables, what: `keeps the companion's tier for ${w.keepDays} days` },
    {
      kind: "pet_keep",
      legendary: true,
      label: "Legendary keep pet wearable",
      n: inv.legendaryPetKeepWearables,
      what: `keeps the tier for ${w.keepDays} days, with +${Math.round(w.legendary.keepGoldBonus * 100)}% gold meanwhile`,
    },
    { kind: "pet_halo", legendary: false, label: "Halo pet wearable", n: inv.petHaloWearables, what: `a halo ticket: +${Math.round(RULES_V1.halo.legendaryBonus * 100)}% on the next legendary roll` },
    {
      kind: "pet_halo",
      legendary: true,
      label: "Legendary halo pet wearable",
      n: inv.legendaryPetHaloWearables,
      what: `a halo ticket: +${Math.round(w.legendary.haloBonus * 100)}% on the next legendary roll`,
    },
  ];
  return all.filter((h) => h.n > 0);
}

/** Effects of worn wearables still running at `now`. */
export function activeWearableEffects(state: CultivatorState, now: number): string[] {
  const out: string[] = [];
  for (const d of Object.values(state.soul.demons)) {
    if (d.frozenUntil !== null && now < d.frozenUntil) {
      out.push(`${d.name}: frozen until ${when(d.frozenUntil)}${d.boostedUntil !== null && now < d.boostedUntil ? ", hits do more (legendary)" : ""}`);
    }
  }
  const kept = state.companion.tierKeptUntil;
  if (kept !== null && now < kept) {
    const gold = state.class.keepGoldUntil !== null && now < state.class.keepGoldUntil;
    out.push(`The ${state.companion.tier} is kept until ${when(kept)}${gold ? `, +${Math.round(w.legendary.keepGoldBonus * 100)}% gold (legendary)` : ""}`);
  }
  const tickets = activeHaloTickets(state, now);
  if (tickets > 0) out.push(`${tickets} halo ticket${tickets === 1 ? "" : "s"} ready for the next legendary roll`);
  return out;
}

export function WearablesSection() {
  const { state, now, log } = useStore();
  const [demonFor, setDemonFor] = useState<boolean | null>(null);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const held = heldWearables(state);
  const effects = activeWearableEffects(state, now);
  const demons = Object.entries(state.soul.demons).filter(([, d]) => d.frozenUntil === null || now >= d.frozenUntil);
  const keepRunning = state.companion.tierKeptUntil !== null && now < state.companion.tierKeptUntil;

  const wear = async (kind: Kind, legendary: boolean, demonId?: string) => {
    const r = await log({ type: "WearableUsed", wearable: kind, ...(legendary ? { legendary: true } : {}), ...(demonId ? { demonId } : {}) });
    setDemonFor(null);
    if (!r.ok) return setNote({ text: r.message, error: true });
    const name = demonId ? state.soul.demons[demonId]?.name : null;
    setNote({
      text: kind === "soul" ? `${name ?? "The demon"} is frozen for ${w.freezeDays} days.` : kind === "pet_keep" ? `The ${state.companion.tier} is kept for ${w.keepDays} days.` : "A halo ticket is ready for the next legendary roll.",
      error: false,
    });
  };

  return (
    <View style={{ gap: 8 }}>
      <T style={{ fontWeight: "700" }}>Class wearables</T>
      {effects.map((e) => (
        <T key={e} style={{ color: C.good }}>
          {e}
        </T>
      ))}
      {held.length === 0 ? <T muted>None held. They drop from passed tribulations, by class (Soul, Body and Hybrid classes).</T> : null}
      {held.map((h) => (
        <View key={h.label} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name={`wearable_${h.kind}`} size={22} />
            <T style={h.legendary ? { color: LEGENDARY_COLOR, fontWeight: "700" } : { fontWeight: "700" }}>{`${h.legendary ? "★ " : ""}${h.label} x${h.n}`}</T>
          </View>
          <T muted>{`${h.what[0]!.toUpperCase()}${h.what.slice(1)}.`}</T>
          {h.kind === "soul" ? (
            demonFor === h.legendary ? (
              <>
                <T muted>Freeze which demon?</T>
                {demons.length === 0 ? <T muted>No demon to freeze (every one is already frozen, or none exists).</T> : null}
                <Row>
                  {demons.map(([id, d]) => (
                    <Chip key={id} label={`${d.name} ${Math.round(d.hp)}%`} onPress={() => void wear("soul", h.legendary, id)} />
                  ))}
                </Row>
                <Button label="Cancel" kind="ghost" onPress={() => setDemonFor(null)} />
              </>
            ) : (
              <Button label="Wear on a demon…" kind="ghost" onPress={() => setDemonFor(h.legendary)} />
            )
          ) : (
            <Button
              label={h.kind === "pet_keep" ? "Wear: keep the companion's tier" : "Wear: take the halo ticket"}
              kind="ghost"
              disabled={h.kind === "pet_keep" && keepRunning}
              onPress={() => void wear(h.kind, h.legendary)}
            />
          )}
          {h.kind === "pet_keep" && keepRunning ? <T muted>One keep at a time: this one waits until the current keep ends.</T> : null}
        </View>
      ))}
      <Note text={note?.text ?? null} error={note?.error} />
      {held.length > 0 ? <T muted>A class change forfeits held wearables; worn ones keep running.</T> : null}
    </View>
  );
}
