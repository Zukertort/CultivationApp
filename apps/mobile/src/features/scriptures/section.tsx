/** Store > Scriptures (rulings 268, 278): every scripture by realm; the unlocked ones reread here, the fragments bought here. */
import { View } from "react-native";
import { REALMS, fragmentPrice } from "@cultivation/rules";
import { isDead } from "../../lib/gear";
import { useStore, type EventInput } from "../../lib/store";
import { Button, C, Card, T, words } from "../../lib/ui";
import { SHOWN, type ShownScripture } from "./catalog";
import { useReader } from "./reader";

/** False in a build with no finished text: the Store hides the section. */
export const HAS_SCRIPTURES = SHOWN.length > 0;

function how(x: ShownScripture): string {
  if (x.kind === "fragment") return "A Fragment of the Old World: the story only, never an advantage.";
  if (x.moment === "vow") return "Unlocks with the vow.";
  return x.moment === "breakthrough" ? `Unlocks on breaking through to ${words(x.realm)}.` : `Unlocks with the first tribulation completed in ${words(x.realm)}.`;
}

export function ScripturesSection({ act }: { act: (input: EventInput, ok: string) => Promise<void> }) {
  const { state } = useStore();
  const open = useReader();
  const { unlocked, read } = state.scriptures;
  return (
    <Card title="Scriptures">
      <T muted>Once yours, a scripture is never lost: only a new journey closes the shelf.</T>
      {REALMS.map((realm) => {
        const items = SHOWN.filter((x) => x.realm === realm);
        if (items.length === 0) return null;
        return (
          <View key={realm} style={{ gap: 10 }}>
            <T style={{ color: C.gold, fontWeight: "700" }}>{words(realm)}</T>
            {items.map((x) => {
              const mine = unlocked[x.id] !== undefined;
              const price = x.kind === "fragment" ? fragmentPrice(x.id) : null;
              return (
                <View key={x.id} style={{ gap: 4 }}>
                  <T style={{ fontWeight: "700", ...(mine ? {} : { color: C.muted }) }}>{x.title}</T>
                  {mine ? null : <T muted>{how(x)}</T>}
                  {mine ? (
                    <Button label={read[x.id] === undefined ? "Read (new)" : "Read again"} kind={read[x.id] === undefined ? "primary" : "ghost"} onPress={() => open(x.id)} />
                  ) : price !== null ? (
                    <Button label={`Buy (${Math.ceil(price)} gold)`} disabled={isDead(state) || state.gold < price} onPress={() => void act({ type: "ScriptureBought", scriptureId: x.id }, `${x.title} is yours.`)} />
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}
    </Card>
  );
}
