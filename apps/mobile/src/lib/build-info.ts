/**
 * What this build is: the app version, the build variant (ruling 187) and
 * the rules version. Shown in settings and carried by the debug bundle and
 * the error screen's debug info.
 */
import { Platform } from "react-native";
import Constants from "expo-constants";
import { RULES_V1 } from "@cultivation/rules";

export type Variant = "development" | "release";

const extra = (Constants.expoConfig?.extra ?? {}) as { variant?: string };

export const BUILD = {
  appVersion: Constants.expoConfig?.version ?? "unknown",
  /** From app.config.ts (APP_VARIANT). The web manifest leaves `extra` out, so there a production bundle is the release. */
  variant: (extra.variant === "release" || extra.variant === "development" ? extra.variant : __DEV__ ? "development" : "release") as Variant,
  rulesVersion: RULES_V1.version,
  platform: Platform.OS,
} as const;

/** "0.1.0 · release · rules 1.28.0 · android" */
export function buildLabel(): string {
  return `${BUILD.appVersion} · ${BUILD.variant} · rules ${BUILD.rulesVersion} · ${BUILD.platform}`;
}
