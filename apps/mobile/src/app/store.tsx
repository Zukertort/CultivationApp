/**
 * The Store (ruling 137): what is worn, with durability and repairs, then two
 * tabs: the Shop (the current realm's gear, provisional prices until Roadmap
 * part 3) and the Stash (gear not worn: wear, repair or sell it; and potions,
 * drunk from here; class wearables, worn from here), plus Services: vacations, class change and extensions
 * (rulings 159-163), and Scriptures (ruling 268). While dead no gear or potion is bought, sold or
 * repaired (ruling 150).
 */
import { useEffect, useState, type ReactNode } from "react";
import { Alert, View } from "react-native";
import { CLOSED_DOOR_OATH, NineMarvel, type GearSlot } from "@cultivation/schema";
import { DAY, GEAR_REALMS, RULES_V1, potionPrice, potionStatus, vacationDaysLeft, vacationPrice, repairPrice, sellPrice, shopPrice, stash, wearable, wornItem, type GearItem, type GearRealm } from "@cultivation/rules";
import { GearWarnings, LEGENDARY_COLOR, durability, gearName, gearStats, isDead } from "../lib/gear";
import { now as clockNow } from "../lib/clock";
import { Icon } from "../lib/icons";
import { useStore, type EventInput } from "../lib/store";
import { HAS_SCRIPTURES, ScripturesSection } from "../features/scriptures";
import { WearablesSection } from "../features/wearables";
import { OathPanel } from "../lib/oath";
import { Amount, Button, C, Card, Chip, Field, Meter, Note, Row, Screen, Segmented, T, cap, when, wholeNumber, words } from "../lib/ui";

const SLOTS: readonly GearSlot[] = ["armor", "weapon"];
const OFFERS: readonly { slot: GearSlot; kind: "robe" | "shop" }[] = [
  { slot: "armor", kind: "robe" },
  { slot: "armor", kind: "shop" },
  { slot: "weapon", kind: "shop" },
];
const gold = (n: number) => `${Math.ceil(n)} gold`;

export default function StoreScreen() {
  const { state, log, now: storeNow } = useStore();
  const now = Math.max(storeNow, clockNow());
  const [tab, setTab] = useState<"shop" | "stash" | "services" | "scriptures">("shop");
  const [vacationDays, setVacationDays] = useState("3");
  // Any realm's gear can be bought, kept in the stash until it can be worn (ruling 165).
  const [shopRealm, setShopRealm] = useState<GearRealm | null>(null);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const realm = state.main.realm;
  const gearRealm = (GEAR_REALMS as readonly string[]).includes(realm) ? (realm as GearRealm) : null;
  const dead = isDead(state);
  // Potions as they stand on the app's clock (lib/clock), re-rendered at the gain potion's expiry.
  const potions = potionStatus(state, now);
  const gainActive = potions.gainActiveUntil !== null;
  const [, rerender] = useState(0);
  useEffect(() => {
    if (potions.gainActiveUntil === null) return;
    const t = setTimeout(() => rerender((n) => n + 1), Math.max(0, potions.gainActiveUntil - clockNow()) + 50);
    return () => clearTimeout(t);
  }, [potions.gainActiveUntil, now]);

  const act = async (input: Parameters<typeof log>[0], ok: string) => {
    const r = await log(input);
    setNote(r.ok ? { text: ok, error: false } : { text: r.message, error: true });
  };

  return (
    <Screen>
      <Row gap={16}>
        <T style={{ fontSize: 22, fontWeight: "800" }}>Store</T>
        <T style={{ color: C.gold }}>
          <Amount kind="gold" value={state.gold} size={20} />
        </T>
      </Row>
      <GearWarnings />
      {dead ? <T muted>While dead nothing can be bought, sold or repaired, and nothing pays.</T> : null}

      <Card title="Wearing">
        {gearRealm === null ? <T muted>{`Ordinary clothes. Gear is worn from Foundation Establishment on, starting with a free white robe; any realm's gear can be bought now and kept in the stash.`}</T> : null}
        {SLOTS.map((slot) => {
          const item = wornItem(state, slot);
          return (
            <View key={slot} style={{ gap: 4 }}>
              <T muted>{words(slot)}</T>
              {item ? (
                <ItemView item={item}>
                  <Row>
                    {item.damageBp > 0 ? <Button label={`Repair (${gold(repairPrice(item))})`} kind="ghost" disabled={dead} onPress={() => void act({ type: "GearRepaired", itemId: item.id }, `Repaired the ${gearName(item)}.`)} /> : null}
                    <Button label="Take off" kind="ghost" onPress={() => void act({ type: "GearUnequipped", slot }, `The ${gearName(item)} is in the stash.`)} />
                  </Row>
                </ItemView>
              ) : (
                <T muted>Nothing worn.</T>
              )}
            </View>
          );
        })}
        <T muted>{`Armor takes the damage: each night the companion damages every armor worn that day (the Lion never does). A failed tribulation damages one item worn at its deadline by 20%, armor or weapon; nothing wears with use. With no armor worn all day, the companion takes Qi and gold instead, more than a repair would cost. At 100% an item is lost; damage never weakens it before that. A full repair costs a tenth of the Foundation item's value, in every realm.`}</T>
      </Card>

      <Note text={note?.text ?? null} error={note?.error} />

      <Segmented
        value={tab}
        options={[
          { value: "shop", label: "Shop" },
          { value: "stash", label: `Stash (${stash(state).length})` },
          { value: "services", label: "Services" },
          ...(HAS_SCRIPTURES ? [{ value: "scriptures" as const, label: "Scriptures" }] : []),
        ]}
        onChange={setTab}
      />

      {tab === "shop" ? (
        <Card title="Shop">
          <Row>
            {GEAR_REALMS.map((r) => (
              <Chip key={r} label={words(r)} on={(shopRealm ?? gearRealm ?? "foundation_establishment") === r} onPress={() => setShopRealm(r)} />
            ))}
          </Row>
          {(() => {
            const r = shopRealm ?? gearRealm ?? "foundation_establishment";
            const later = gearRealm === null || GEAR_REALMS.indexOf(r) > GEAR_REALMS.indexOf(gearRealm);
            return (
              <>
                {later ? <T muted>{`Bought now, kept in the stash, and worn from ${words(r)} on.`}</T> : null}
                {/* The realm's robe is the cheap way back into armor (ruling 157). */}
                {OFFERS.map(({ slot, kind }) => {
                  const item = { kind, slot, realm: r };
                  const price = shopPrice(slot, r, RULES_V1, kind);
                  const worn = !later && !wornItem(state, slot);
                  return (
                    <View key={`${kind}-${slot}`} style={{ gap: 4 }}>
                      <T style={{ fontWeight: "700" }}>{gearName(item)}</T>
                      <T muted>{gearStats(item)}</T>
                      <Button
                        label={`Buy (${gold(price)})`}
                        disabled={dead || state.gold < price}
                        onPress={() => void act({ type: "GearBought", slot, kind, realm: r }, worn ? `Bought and wearing the ${gearName(item)}.` : `Bought the ${gearName(item)}: it's in the stash.`)}
                      />
                    </View>
                  );
                })}
              </>
            );
          })()}
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="potion_gain" size={22} />
              <T style={{ fontWeight: "700" }}>Gain potion</T>
            </View>
            <T muted>+10% gold and Qi for 24 hours once drunk (from the Stash). Legendary potions are never sold.</T>
            <Button
              label={`Buy (${gold(potionPrice(state))})`}
              disabled={dead || state.gold < potionPrice(state)}
              onPress={() => void act({ type: "PotionBought", potion: "gain" }, "Bought a gain potion: it's in the Stash.")}
            />
          </View>
          <T muted>{`Provisional prices. Gear sells for 70% of its value less damage, robes included. Legendary gear and class wearables only drop.`}</T>
        </Card>
      ) : tab === "services" ? (
        <Services days={vacationDays} setDays={setVacationDays} act={act} />
      ) : tab === "scriptures" ? (
        <ScripturesSection act={act} />
      ) : (
        <Card title="Stash">
          {stash(state).length === 0 ? <T muted>Empty.</T> : null}
          {stash(state).map((item) => (
            <ItemView key={item.id} item={item}>
              {wearable(state, item) ? null : <T muted>{`A higher realm's gear: it can be worn again on reaching ${words(item.realm)}.`}</T>}
              <Row>
                {wearable(state, item) ? <Button label="Wear" kind="ghost" onPress={() => void act({ type: "GearEquipped", itemId: item.id }, `Wearing the ${gearName(item)}.`)} /> : null}
                {item.damageBp > 0 ? <Button label={`Repair (${gold(repairPrice(item))})`} kind="ghost" disabled={dead} onPress={() => void act({ type: "GearRepaired", itemId: item.id }, `Repaired the ${gearName(item)}.`)} /> : null}
                <Button
                  label={`Sell (${Math.floor(sellPrice(item))} gold)`}
                  kind="danger"
                  disabled={dead}
                  onPress={() =>
                    Alert.alert(`Sell the ${gearName(item)}?`, `It sells for ${sellPrice(item).toFixed(1)} gold.${item.kind === "robe" ? " A free robe is given only once per realm; the shop sells robes." : ""}`, [
                      { text: "Keep it", style: "cancel" },
                      { text: "Sell", style: "destructive", onPress: () => void act({ type: "GearSold", itemId: item.id }, `Sold the ${gearName(item)}.`) },
                    ])
                  }
                />
              </Row>
            </ItemView>
          ))}
          <WearablesSection />
          <T style={{ fontWeight: "700" }}>Potions</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="potion_gain" size={20} />
            <T muted style={{ flexShrink: 1 }}>{`Gain potions: ${potions.gainHeld}${gainActive ? ` (one active until ${new Date(potions.gainActiveUntil!).toLocaleTimeString()})` : ""}. +10% gold and Qi for 24 hours.`}</T>
          </View>
          <Button label="Drink a gain potion" kind="ghost" disabled={potions.gainHeld < 1 || gainActive} onPress={() => void act({ type: "PotionUsed", potion: "gain" }, "The gain potion is active for 24 hours.")} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="potion_legendary" size={20} />
            <T muted style={{ flexShrink: 1 }}>{`Legendary potions: ${potions.legendaryHeld}${potions.legendaryArmed ? " (one armed)" : ""}. Drunk, it adds 5% to the next realm breakthrough's legendary roll; one armed at a time.`}</T>
          </View>
          <Button
            label="Drink a legendary potion"
            kind="ghost"
            disabled={potions.legendaryHeld < 1 || potions.legendaryArmed}
            onPress={() => void act({ type: "PotionUsed", potion: "legendary" }, "Armed for the next realm breakthrough.")}
          />
        </Card>
      )}
    </Screen>
  );
}

function ItemView({ item, children }: { item: GearItem; children?: ReactNode }) {
  const left = durability(item);
  const legendary = item.kind === "legendary";
  return (
    <View style={{ gap: 4 }}>
      <T style={{ fontWeight: "700", ...(legendary ? { color: LEGENDARY_COLOR } : {}) }}>{gearName(item)}</T>
      {legendary ? <T muted>Legendary: drop only, never sold in the shop. Sells for 70% of double the shop price, less damage.</T> : null}
      {gearStats(item) ? <T muted>{gearStats(item)}</T> : null}
      <Meter value={left} color={left <= 0.05 ? C.danger : left <= 0.25 ? C.gold : C.good} />
      <T muted>Durability {Math.round(left * 100)}%</T>
      {children}
    </View>
  );
}

/** "The Lake of Ten Thousand Stars" (ruling 270). */
const marvelName = (m: NineMarvel) => `The ${m.split("_").map((w) => (["of", "the", "a"].includes(w) ? w : cap(w))).join(" ")}`;

/** Services (rulings 159-163): a vacation bought here; class change and extensions, priced here, are bought where they're used. */
function Services({ days, setDays, act }: { days: string; setDays: (d: string) => void; act: (input: EventInput, ok: string) => Promise<void> }) {
  const { state, now } = useStore();
  const r = RULES_V1.rest;
  const n = wholeNumber(days) ?? 0;
  const left = vacationDaysLeft(state, now);
  const price = vacationPrice(state, Math.max(1, n));
  const resting = state.rest !== null && now < state.rest.end;
  const [marvel, setMarvel] = useState<NineMarvel | null>(null);
  return (
    <>
      <Card title="Vacation">
        <T muted>{`The avatar travels to visit the Nine Marvels: no tax, the companion sleeps and the soul is frozen, while tasks still pay. Tribulation deadlines keep their dates. At most ${r.vacationMaxDays} days at a time and ${r.vacationMaxDaysPerWindow} days in any ${r.vacationWindowDays}.`}</T>
        {state.progress.diedAt !== null ? <T muted>While dead nothing can be bought, a vacation included; closed-door rest stays free.</T> : null}
        {resting ? (
          <>
            <T>{`${state.rest!.kind === "vacation" ? "On vacation" : "In closed-door cultivation"} until ${when(state.rest!.end)}.`}</T>
            <Button label="End the rest now" kind="ghost" onPress={() => void act({ type: "RestEnded" }, "Back to cultivation.")} />
          </>
        ) : (
          <>
            <T muted>{`${vacationPrice(state, 1)} gold a day here. ${left} vacation days available now.`}</T>
            <Field label="Days" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={2} />
            <T muted>Where to? Optional: without one, the storyteller picks a place that fits the story.</T>
            <Row>
              {NineMarvel.options.map((m) => (
                <Chip key={m} label={marvelName(m)} on={marvel === m} onPress={() => setMarvel(marvel === m ? null : m)} />
              ))}
            </Row>
            <Button
              label={n >= 1 ? `Start a ${n}-day vacation (${Math.ceil(price)} gold)` : "Start a vacation"}
              disabled={state.progress.diedAt !== null || n < 1 || n > left || state.gold < price}
              onPress={() => void act({ type: "RestStarted", kind: "vacation", until: now + n * DAY, ...(marvel ? { destination: marvel } : {}) }, `On vacation for ${n} days${marvel ? `, at ${marvelName(marvel)}` : ""}.`)}
            />
          </>
        )}
      </Card>
      <ClosedDoor act={act} />
      <Card title="Class change">
        <T muted>{`Changing class costs ${RULES_V1.classes.changeGold} gold and forfeits held class wearables. It is chosen on the Realm screen, from Core Formation until Spirit Realm locks it.`}</T>
      </Card>
      <Card title="Extensions">
        <T muted>{`An expired one-time task or quest can be extended once, within ${RULES_V1.main.extension.windowDays} days, for its base gold (at least ${RULES_V1.main.extension.minPrice}), no longer than its original duration. It is bought on the Tasks tab.`}</T>
      </Card>
    </>
  );
}

/** Closed-door cultivation (rulings 70, 173, 231): free, capped like before, and entered by swearing the oath with one button; available while dead. */
function ClosedDoor({ act }: { act: (input: EventInput, ok: string) => Promise<void> }) {
  const { state, now } = useStore();
  const r = RULES_V1.rest;
  const [days, setDays] = useState("3");
  const n = wholeNumber(days) ?? 0;
  if (state.rest !== null && now < state.rest.end) return null;
  return (
    <Card title="Closed-door cultivation">
      <T muted>{`For illness or burnout: free, at most ${r.closedDoorMaxDays} days at a time and ${r.closedDoorMaxDaysPerWindow} in any ${r.closedDoorWindowDays}. Open tribulation deadlines move back by the time inside. Starting it within 3 days of a vacation's end is noted in the integrity log.`}</T>
      <Field label="Days" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={2} />
      <OathPanel
        title="The closed-door oath"
        oath={CLOSED_DOOR_OATH}
        label={n >= 1 ? `I swear it: enter for ${n} days` : "I swear it"}
        disabled={n < 1 || n > r.closedDoorMaxDays}
        onSwear={() => void act({ type: "RestStarted", kind: "closed_door", until: now + n * DAY, oath: CLOSED_DOOR_OATH }, `In closed-door cultivation for ${n} days.`)}
      />
    </Card>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from "../lib/error-boundary";
