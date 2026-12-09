/**
 * Keeps the device's scheduled notifications in step with the rules engine:
 * the plan is rebuilt whenever the derived state changes, when the app comes
 * back to the foreground, and on the minute tick (which crosses midnight).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, AppState } from "react-native";
import { router } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { RULES_V1, pushAlertPlan, type PushAlert } from "@cultivation/rules";
import { getMeta, recentDeliveries, setMeta, type DeliveryRecord } from "./db";
import { armorActionInput } from "./gear";
import { askExactAlarms, dbTag, exactAlarmsAllowed, onGearTap, recordPresented, schedulePlan, scheduleTest, setupNotifications, trackDeliveries, type GearTap, type PermissionState } from "./notify";
import { useStore } from "./store";

interface NotificationsState {
  permission: PermissionState | "pending";
  plan: PushAlert[];
  deliveries: DeliveryRecord[];
  sendTest: (minutes: number) => Promise<void>;
  /** Whether alarms fire at their minute (ruling 236); null until known. */
  exact: boolean | null;
  /** Ask for exact alarms (Android's "Alarms & reminders" screen); the plan is rescheduled when granted. */
  askExact: () => Promise<void>;
}

const Ctx = createContext<NotificationsState | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { state, now, log, ready } = useStore();
  const [permission, setPermission] = useState<NotificationsState["permission"]>("pending");
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [exact, setExact] = useState<boolean | null>(null);
  const lastScheduled = useRef("");

  const refreshDeliveries = useCallback(() => {
    void recentDeliveries(db).then(setDeliveries);
  }, [db]);

  useEffect(() => {
    void setupNotifications().then(setPermission);
    void exactAlarmsAllowed().then(setExact);
    void recordPresented(db).then(refreshDeliveries);
    const unsubscribe = trackDeliveries(db, refreshDeliveries);
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      void recordPresented(db).then(refreshDeliveries);
      // Allowed or revoked in Android's settings while away.
      void exactAlarmsAllowed().then(setExact);
    });
    return () => {
      unsubscribe();
      sub.remove();
    };
  }, [db, refreshDeliveries]);

  // A tap on an armor push: the action runs on the state at the tap, never on its own (ruling 149).
  const latest = useRef({ state, log });
  useEffect(() => {
    latest.current = { state, log };
  }, [state, log]);
  useEffect(() => {
    if (!ready) return;
    const handle = async (t: GearTap) => {
      // The launching response comes back on every start: handle each tap once.
      if ((await getMeta(db, "gear_tap_handled")) === t.id) return;
      await setMeta(db, "gear_tap_handled", t.id);
      router.navigate("/store");
      if (t.action === "open") return;
      const { state: s, log: write } = latest.current;
      const a = armorActionInput(s, t.action);
      if ("error" in a) return Alert.alert("System", a.error);
      const r = await write(a.input);
      Alert.alert("System", r.ok ? a.done : r.message);
    };
    return onGearTap(db, (t) => void handle(t));
  }, [db, ready]);

  const plan = useMemo(() => (state.created ? pushAlertPlan(state, now, RULES_V1) : []), [state, now]);

  useEffect(() => {
    if (permission !== "granted") return;
    // Rescheduling cancels everything first, so skip it when nothing changed.
    const names = Object.fromEntries(plan.filter((a) => a.taskId).map((a) => [a.taskId!, state.main.tasks[a.taskId!]?.name ?? ""]));
    // A change in exact alarms reschedules too: alarms set while inexact stay inexact (ruling 236).
    const key = JSON.stringify(plan) + state.companion.tier + JSON.stringify(names) + String(exact);
    if (key === lastScheduled.current) return;
    lastScheduled.current = key;
    void schedulePlan(plan, state.companion.tier, dbTag(db), names);
  }, [db, permission, plan, state.companion.tier, state.main.tasks, exact]);

  const sendTest = useCallback((minutes: number) => scheduleTest(minutes), []);

  const askExact = useCallback(async () => setExact(await askExactAlarms()), []);

  const value = useMemo(() => ({ permission, plan, deliveries, sendTest, exact, askExact }), [permission, plan, deliveries, sendTest, exact, askExact]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The same, or null outside the provider: the dev panel is also open during onboarding, before alerts exist. */
export function useOptionalNotifications(): NotificationsState | null {
  return useContext(Ctx);
}

export function useNotifications(): NotificationsState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useNotifications must be used inside NotificationsProvider");
  return v;
}
