/**
 * Each tab screen exports this as its Expo Router ErrorBoundary, so a crash
 * in one screen shows a message and "Copy debug info" instead of taking down
 * the app; the other tabs keep working.
 */
import { useState } from "react";
import { View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { usePathname, type ErrorBoundaryProps } from "expo-router";
import { buildLabel } from "./build-info";
import { Button, C, Card, Note, Screen, T } from "./ui";

/** Plain text for a bug report: what broke, where, and on which build. No log content. */
export function debugInfo(error: Error, where: string, at: number = Date.now()): string {
  return [
    `Cultivation debug info · ${new Date(at).toISOString()}`,
    `Build: ${buildLabel()}`,
    `Screen: ${where}`,
    `Error: ${error.name}: ${error.message}`,
    "",
    (error.stack ?? "(no stack)").split("\n").slice(0, 30).join("\n"),
  ].join("\n");
}

export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const where = usePathname();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(debugInfo(error, where));
    setCopied(true);
  };
  return (
    <Screen>
      <Card title="This screen crashed">
        <T>Your log is safe: nothing was written. The other tabs still work.</T>
        <T style={{ color: C.danger }}>{error.message}</T>
        <T muted>Copy the debug info and keep it with a note of what you tapped; with the exported log (Settings) it is enough to find the bug.</T>
        <View style={{ gap: 8 }}>
          <Button label="Copy debug info" onPress={() => void copy()} />
          <Button label="Try again" kind="ghost" onPress={() => void retry()} />
        </View>
        <Note text={copied ? "Copied." : null} />
      </Card>
    </Screen>
  );
}
