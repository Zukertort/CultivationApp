/**
 * Home (MVP item 12, ruling 207): the minimal character screen (name, realm
 * and level, class, masteries and pose, companion and food meter, soul color
 * and heart demons, Qi and gold), the avatar and companion as static
 * placeholders drawn in code until the visual system (MVP item 9) replaces
 * them, the in-app notification list, and the integrity log behind a button.
 * The Cultivator Guidance box sits above the avatar (ruling 229).
 */
import { useState } from "react";
import { View } from "react-native";
import { RULES_V1, masteredCount, realmStatus } from "@cultivation/rules";
import { ART_READY, Avatar } from "../avatar";
import { GuidanceBox } from "../guidance";
import { InboxCard } from "../inbox";
import { IntegrityLogCard } from "../integrity";
import { PoseSummary } from "../skills";
import { JournalButton } from "../storyteller";
import { useStore } from "../../lib/store";
import { Amount, Button, C, Card, Row, SOUL_HEX, Screen, T, cap, words } from "../../lib/ui";

export function HomeScreen() {
  const { state } = useStore();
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
          <T>
            <Amount kind="qi" value={state.qi} size={18} />
          </T>
          <T>
            <Amount kind="gold" value={state.gold} size={18} />
          </T>
        </Row>
      </View>

      <GuidanceBox />

      <Avatar />
      {ART_READY ? null : <T muted>Placeholder art, drawn in code until the real art arrives.</T>}

      <JournalButton />

      <Card title="Character">
        <T>{`Class: ${state.class.id ? cap(state.class.id) : "chosen when leaving Foundation"}`}</T>
        <T>{`Masteries: ${masteredCount(state)}`}</T>
        <PoseSummary />
        <T>{`Stressful tasks conquered: ${state.main.stressfulConquered}`}</T>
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
