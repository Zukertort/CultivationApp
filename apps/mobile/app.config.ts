/**
 * Two build variants (ruling 187), chosen by APP_VARIANT at prebuild and
 * bundle time:
 *
 * - development (the default): io.github.zukertort.cultivation.dev, with
 *   expo-dev-client, the dev panel, scenarios, time travel and admin mode.
 *   It replaces Expo Go.
 * - release (APP_VARIANT=release): io.github.zukertort.cultivation, the real
 *   log, no dev tools (check:release), signed with the release keystore that
 *   lives outside the repo (ruling 186; plugins/with-release-signing.js).
 *
 * Separate package ids give each variant its own data on the phone. android/
 * comes from `expo prebuild` and is gitignored; switch variants with
 * `--clean` (scripts/build-android.mjs does it).
 */
import type { ConfigContext, ExpoConfig } from "expo/config";

export type Variant = "development" | "release";

const VARIANT: Variant = process.env.APP_VARIANT === "release" ? "release" : "development";
const RELEASE = VARIANT === "release";
const PACKAGE = "io.github.zukertort.cultivation";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: RELEASE ? "Cultivation" : "Cultivation Dev",
  slug: "cultivation",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "dark",
  // Separate schemes, so a link never opens the wrong variant.
  scheme: RELEASE ? "cultivation" : "cultivation-dev",
  ios: {
    supportsTablet: true,
    bundleIdentifier: RELEASE ? PACKAGE : `${PACKAGE}.dev`,
  },
  android: {
    package: RELEASE ? PACKAGE : `${PACKAGE}.dev`,
    adaptiveIcon: {
      backgroundColor: "#10122A",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    // Timed tasks notify at their minute (ruling 236): without this, Android 12+ schedules inexact alarms that One UI holds up to an hour.
    permissions: ["android.permission.SCHEDULE_EXACT_ALARM"],
  },
  web: {
    favicon: "./assets/favicon.png",
    output: "single",
    bundler: "metro",
  },
  plugins: [
    [
      "expo-router",
      {
        headers: {
          "Cross-Origin-Embedder-Policy": "credentialless",
          "Cross-Origin-Opener-Policy": "same-origin",
        },
      },
    ],
    // The splash icon on night blue (ruling 214).
    ["expo-splash-screen", { image: "./assets/splash-icon.png", imageWidth: 200, resizeMode: "contain", backgroundColor: "#10122A" }],
    "expo-sqlite",
    ["expo-notifications", { color: "#c9a227" }],
    "@react-native-community/datetimepicker",
    [
      "expo-image-picker",
      {
        photosPermission: "Photos you choose are attached as evidence to your tribulation claims.",
        cameraPermission: "Photos you take are attached as evidence to your tribulation claims.",
      },
    ],
    "expo-sharing",
    // Playback only: no microphone (MVP item 11).
    ["expo-audio", { microphonePermission: false, recordAudioAndroid: false }],
    ...(RELEASE ? ["./plugins/with-release-signing.js"] : ["expo-dev-client"]),
    // expo-secure-store has no plugin here: its own would replace the backup rules below, which already leave its
    // storage out (they only include what they name).
    // Auto Backup: the real log and its chronicle only in release, nothing in development (ruling 217).
    ["./plugins/with-backup-rules.js", { release: RELEASE }],
  ],
  extra: { variant: VARIANT },
});
