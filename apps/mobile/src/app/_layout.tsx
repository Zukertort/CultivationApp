import "../lib/web-alert";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { OATH_TEXT } from "@cultivation/schema";
import { GearWatcher } from "../lib/gear";
import { BreakthroughWatcher } from "../lib/breakthrough";
import { PathButtons, PathButtonsProvider } from "../lib/path-buttons";
import { SoundProvider } from "../lib/sound";
import { LogSounds } from "../features/sound";
import { BreakthroughCinematic } from "../features/avatar";
import { ScriptureReader } from "../features/scriptures";
import { ChronicleKeeper, WriterProvider } from "../features/storyteller";
import { DB_NAME, getMeta, migrate, setMeta, settle } from "../lib/db";
import { OTHER_TAB_TEXT, databaseErrorText } from "../lib/db-errors";
import { acquireTabLock } from "../lib/tab-lock";
import { JourneyContext, type Journey } from "../lib/journey";
import { AreasStep, Interview } from "../lib/onboarding";
import { NotificationsProvider } from "../lib/notifications-context";
import { StoreProvider, useStore } from "../lib/store";
import { Button, C, Card, Field, Note, Screen, SpotlightProvider, T } from "../lib/ui";

/**
 * Dev scenarios and time travel (src/dev), in development builds only. In a
 * release bundle `__DEV__` is false, so this require is dropped with the
 * whole src/dev tree and @cultivation/scenarios (scripts/check-release-bundle.mjs
 * verifies it).
 */
// An import statement would always bundle src/dev; a require under __DEV__ is removed from release builds.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const DevRoot: typeof import("../dev/root").DevRoot | null = __DEV__ ? (require("../dev/root") as typeof import("../dev/root")).DevRoot : null;

/** The app on one database; `overlay` (the dev badge) sits inside its providers. A database that can't open shows why. */
function App({ dbName, overlay }: { dbName: string; overlay?: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  // SQLiteProvider calls onError while rendering: keep it stable (the provider compares it) and set state after.
  const onError = useCallback((e: Error) => {
    setTimeout(() => setError(databaseErrorText(e)), 0);
  }, []);
  if (error) return <Blocked text={error} />;
  return (
    <SQLiteProvider databaseName={dbName} onInit={migrate} onError={onError}>
      <Journeyed dbName={dbName} overlay={overlay} />
    </SQLiteProvider>
  );
}

/**
 * A new journey (ruling 188) wipes the database and bumps the generation: the store and onboarding reload from it,
 * while the database itself stays open (a reopen could race in expo-sqlite's web worker, ruling 181). The state lives
 * below SQLiteProvider, which doesn't re-render its children when its parent does.
 */
function Journeyed({ dbName, overlay }: { dbName: string; overlay?: ReactNode }) {
  const [generation, setGeneration] = useState(0);
  const journey = useMemo<Journey>(() => ({ dbName, isRealLog: dbName === DB_NAME, restart: () => setGeneration((g) => g + 1) }), [dbName]);
  return (
    <JourneyContext.Provider value={journey}>
      <SoundProvider>
      <StoreProvider key={generation}>
        {/* The dev panel goes inside Gate, so it sees the alerts once the tabs show (the delivery check, ruling 232). */}
        <Gate overlay={overlay} />
      </StoreProvider>
      </SoundProvider>
    </JourneyContext.Provider>
  );
}

/** A full-screen message with a retry (a reload), for a database this tab can't open. */
function Blocked({ text }: { text: string }) {
  const reload = () => {
    const loc = (globalThis as { location?: { reload: () => void } }).location;
    loc?.reload();
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: "center", padding: 24, gap: 12 }}>
      <T>{text}</T>
      {Platform.OS === "web" ? <Button label="Try again" onPress={reload} /> : null}
    </View>
  );
}

export default function RootLayout() {
  // On the web only one tab may hold the database files: take the tab lock before any database opens.
  const [lock, setLock] = useState<"waiting" | "held" | "elsewhere">("waiting");
  useEffect(() => {
    void acquireTabLock().then((ok) => setLock(ok ? "held" : "elsewhere"));
  }, []);
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
      <SpotlightProvider>
      <StatusBar style="light" />
      {lock === "waiting" ? (
        <View style={{ flex: 1, backgroundColor: C.bg }} />
      ) : lock === "elsewhere" ? (
        <Blocked text={OTHER_TAB_TEXT} />
      ) : DevRoot ? (
        <DevRoot render={(dbName, overlay) => <App dbName={dbName} overlay={overlay} />} />
      ) : (
        <App dbName={DB_NAME} />
      )}
      </SpotlightProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

const AREAS_STEP = "onboarding_areas_done";

function Gate({ overlay }: { overlay?: ReactNode }) {
  const db = useSQLiteContext();
  const { ready, state } = useStore();
  const [areasDone, setAreasDone] = useState<boolean | null>(null);
  useEffect(() => {
    settle(getMeta(db, AREAS_STEP).then((v) => setAreasDone(v !== null)));
  }, [db]);
  if (!ready || areasDone === null) {
    return (
      <>
        <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: "center" }}>
          <ActivityIndicator color={C.gold} />
        </View>
        {overlay}
      </>
    );
  }
  if (!state.created)
    return (
      <>
        <Oath />
        {overlay}
      </>
    );
  if (state.main.interview === null)
    return (
      <>
        <Interview />
        {overlay}
      </>
    );
  // Shown once after the interview; "Continue" or "Decide the rest later" closes it.
  if (!areasDone) {
    return (
      <>
        <AreasStep
          onDone={() => {
            settle(setMeta(db, AREAS_STEP, "1"));
            setAreasDone(true);
          }}
        />
        {overlay}
      </>
    );
  }
  return (
    <NotificationsProvider>
      <PathButtonsProvider>
      <WriterProvider>
      <ScriptureReader>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: { backgroundColor: C.card, borderTopColor: C.border },
          tabBarActiveTintColor: C.gold,
          tabBarInactiveTintColor: C.muted,
          tabBarIconStyle: { display: "none" },
          tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
        }}
      >
        <Tabs.Screen name="index" options={{ title: "Home" }} />
        <Tabs.Screen name="tasks" options={{ title: "Tasks" }} />
        <Tabs.Screen name="realm" options={{ title: "Realm" }} />
        <Tabs.Screen name="trials" options={{ title: "Trials", tabBarButton: NO_TAB_BUTTON, tabBarItemStyle: { display: "none" } }} />
        <Tabs.Screen name="body" options={{ title: "Body", tabBarButton: NO_TAB_BUTTON, tabBarItemStyle: { display: "none" } }} />
        <Tabs.Screen name="soul" options={{ title: "Soul", tabBarButton: NO_TAB_BUTTON, tabBarItemStyle: { display: "none" } }} />
        <Tabs.Screen name="hall" options={{ title: "Hall of Fame", tabBarButton: NO_TAB_BUTTON, tabBarItemStyle: { display: "none" } }} />
        <Tabs.Screen name="journal" options={{ title: "Journal", tabBarButton: NO_TAB_BUTTON, tabBarItemStyle: { display: "none" } }} />
        <Tabs.Screen name="store" options={{ title: "Store" }} />
        <Tabs.Screen name="settings" options={{ title: "Settings" }} />
      </Tabs>
      <PathButtons />
      </ScriptureReader>
      </WriterProvider>
      <BreakthroughCinematic />
      <BreakthroughWatcher />
      <LogSounds />
      <GearWatcher />
      <ChronicleKeeper />
      {overlay}
      </PathButtonsProvider>
    </NotificationsProvider>
  );
}

/**
 * Trials, Body and Soul open from floating buttons (lib/path-buttons.tsx, ruling 210), not the bar. Not `href: null`:
 * expo-router 58 makes such a route hidden, and a hidden route can't be navigated to.
 */
const NO_TAB_BUTTON = () => null;

/** Onboarding: the oath, typed out, creates the cultivator. */
function Oath() {
  const { log } = useStore();
  const [name, setName] = useState("");
  const [oath, setOath] = useState("");
  const [error, setError] = useState<string | null>(null);

  const swear = async () => {
    if (oath.trim() !== OATH_TEXT) {
      setError("Type the oath exactly as written.");
      return;
    }
    // Minutes east of UTC sets the cultivator's day boundary.
    const tzOffsetMinutes = -new Date().getTimezoneOffset();
    const r = await log({ type: "CultivatorCreated", name: name.trim(), tzOffsetMinutes, oath: OATH_TEXT });
    if (!r.ok) setError(r.message);
  };

  return (
    <Screen>
      <Card title="The oath">
        <T>Before the path opens, swear it:</T>
        <T style={{ fontStyle: "italic", color: C.gold }}>{OATH_TEXT}</T>
        <Field label="Cultivator name" value={name} onChangeText={setName} autoCapitalize="words" maxLength={64} />
        <Field label="Type the oath" value={oath} onChangeText={setOath} multiline autoCorrect={false} />
        <Note text={error} error />
        <Button label="I swear it" onPress={swear} disabled={!name.trim()} />
      </Card>
    </Screen>
  );
}
