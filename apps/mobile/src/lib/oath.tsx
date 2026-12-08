/**
 * The oath as a button (ruling 231, amending 173): the oath's text and one
 * acknowledging button that acts, styled like the Soul tab's "Log a session"
 * panel. Closed-door rest and the tribulation claim use it; the onboarding
 * oath and NEW JOURNEY keep their typed confirmation.
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { Button, C, Card, T } from "./ui";

export function OathPanel({ title = "Oath", oath, label, onSwear, disabled, children }: { title?: string; oath: string; label: string; onSwear: () => void; disabled?: boolean; children?: ReactNode }) {
  return (
    <Card title={title}>
      <View style={{ borderLeftWidth: 2, borderLeftColor: C.gold, paddingLeft: 10 }}>
        <T style={{ fontStyle: "italic", color: C.gold }}>{oath}</T>
      </View>
      {children}
      <Button label={label} disabled={disabled} onPress={onSwear} />
    </Card>
  );
}
