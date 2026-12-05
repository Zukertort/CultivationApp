/**
 * Home (MVP item 12, ruling 207): the minimal character screen (name, realm
 * and level, class, masteries and pose, companion and food meter, soul color
 * and heart demons, Qi and gold), the avatar and companion as static
 * placeholders drawn in code until the visual system (MVP item 9) replaces
 * them, the in-app notification list, and the integrity log behind a button.
 */
import { useState } from "react";
import { View } from "react-native";
import { RULES_V1, haloVisible, masteredCount, pose, realmStatus, wornItem, type CultivatorState } from "@cultivation/rules";
import { InboxCard } from "../inbox";
import { IntegrityLogCard } from "../integrity";
import { gearName } from "../../lib/gear";
import { useStore } from "../../lib/store";
import { Button, C, Card, Meter, Row, SOUL_HEX, Screen, T, cap, words } from "../../lib/ui";

/** The avatar's placeholder: a frame whose border is the soul's aura, with what the real art will show written inside. */
export function AvatarPlaceholder({ state, now }: { state: CultivatorState; now: number }) {
  const aura = SOUL_HEX[state.soul.color];
  const armor = wornItem(state, "armor");
  const weapon = wornItem(state, "weapon");
  const inv = state.inventory;
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-end" }}>
      <View
        accessibilityLabel="Avatar (placeholder)"
        style={{ flex: 1, minHeight: 150, borderRadius: 12, borderWidth: 3, borderColor: aura, backgroundColor: C.card, padding: 10, gap: 2, justifyContent: "flex-end" }}
      >
        {haloVisible(state, now) ? <T style={{ color: C.gold, textAlign: "center" }}>◯ halo</T> : null}
        <T style={{ fontWeight: "700" }}>{state.class.id ? cap(state.class.id) : "No class yet"}</T>
        <T muted>{`${cap(pose(state))} pose`}</T>
        <T muted>{armor ? gearName(armor) : "Ordinary clothes"}</T>
        {weapon ? <T muted>{gearName(weapon)}</T> : null}
        {inv.wings ? <T style={{ color: C.gold }}>Golden wings</T> : inv.scales > 0 ? <T muted>{`${inv.scales} of ${RULES_V1.scales.forWings} dragon scales`}</T> : null}
        {state.progress.diedAt !== null ? <T style={{ color: C.danger }}>Dead</T> : null}
      </View>
      <View accessibilityLabel="Companion (placeholder)" style={{ width: 96, minHeight: 80, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, padding: 8, justifyContent: "flex-end" }}>
        <T style={{ fontWeight: "700" }}>{cap(state.companion.tier)}</T>
        <Meter value={state.companion.food / RULES_V1.tiers[state.companion.tier].capacity} />
      </View>
    </View>
  );
}

export function HomeScreen() {
  const { state, now } = useStore();
  const [showLog, setShowLog] = useState(false);
  const status = realmStatus(state);
  const c = state.companion;
  const demons = Object.values(state.soul.demons);
  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <T style={{ fontSize: 26, fontWeight: "800" }}>{state.name}</T>
        <T style={{ color: C.gold, fontSize: 18, fontWeight: "700" }}>
          {words(state.main.realm)}
          {status.level ? ` · ${words(status.level)}` : ""}
          {status.tally !== null ? ` · tally ${status.tally}` : ""}
        </T>
        <Row gap={16}>
          <T>Qi {state.qi.toFixed(1)}</T>
          <T>Gold {state.gold.toFixed(1)}</T>
        </Row>
      </View>

      <AvatarPlaceholder state={state} now={now} />
      <T muted>Placeholder art: the animated avatar, companion and soul come with the visual system.</T>

      <Card title="Character">
        <T>{`Class: ${state.class.id ? cap(state.class.id) : "chosen when leaving Foundation"}`}</T>
        <T>{`Masteries: ${masteredCount(state)} · ${cap(pose(state))} pose`}</T>
        <T>{`Companion: ${cap(c.tier)}, ${Math.round(c.food)} of ${RULES_V1.tiers[c.tier].capacity} treats`}</T>
        <Row gap={8}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: SOUL_HEX[state.soul.color], borderWidth: 1, borderColor: C.border }} />
          <T>{`Soul: ${cap(state.soul.color)}`}</T>
        </Row>
        {demons.length === 0 ? <T muted>No heart demons named.</T> : null}
        {demons.map((d) => (
          <T key={d.name} muted>{`${d.name}: ${d.defeated ? "defeated" : `${Math.round(d.hp)}% HP`}`}</T>
        ))}
      </Card>

      <InboxCard />

      <Button label={showLog ? "Hide the integrity log" : `Integrity log (${state.main.flags.length})`} kind="ghost" onPress={() => setShowLog((v) => !v)} />
      {showLog ? <IntegrityLogCard /> : null}
    </Screen>
  );
}
