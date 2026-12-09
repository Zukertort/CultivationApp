import { useEffect, useState } from "react";
import { Linking, Platform } from "react-native";
import { useSQLiteContext } from "expo-sqlite";
import { RULES_V1, type PushKind } from "@cultivation/rules";
import { getMeta, setMeta, settle } from "../../lib/db";
import { useNotifications } from "../../lib/notifications-context";
import { useStore } from "../../lib/store";
import { TimeField } from "../../lib/fields";
import { Button, Card, Note, Row, T, clock, relative, when } from "../../lib/ui";

const ALERT_LABEL: Record<PushKind, string> = {
  tribulation_deadline: "A tribulation deadline is close",
  rest_ending: "The rest ends",
  quest_deadline: "A quest deadline is close",
  soul_broken: "A demon passes 90%: the soul breaks",
  demon_near_revival: "A defeated demon nears revival",
  demon_near_violet: "A demon nears 70%",
  companion_hungry: "The companion nears empty",
  armor_at_risk: "Worn armor a failure would break, 72 hours before a deadline",
  gear_breaking: "The worn armor reaches 95% damage",
  daily_reminder: "Daily reminder to check the to-do list",
  task_time: "A task's time (you set it; outside the daily limit)",
};

const BATTERY_ASKED = "battery_prompt_answered";

/** Alerts: coming pushes, the daily reminder and quiet hours (times on the scroll wheel, ruling 234). The delivery check is in the dev panel (ruling 232). */
export function NotificationSettings() {
  const { state, now, log } = useStore();
  const { plan } = useNotifications();
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const reminder = state.prefs.reminderMinutes ?? RULES_V1.notifications.defaultReminderMinutes;
  const quiet = state.prefs.quiet;
  const [reminderAt, setReminderAt] = useState(reminder);
  const [quietStart, setQuietStart] = useState(quiet ? quiet.start : 22 * 60);
  const [quietEnd, setQuietEnd] = useState(quiet ? quiet.end : 7 * 60);

  const result = (ok: boolean, text: string) => setNote({ text, error: !ok });

  const setReminder = async () => {
    const r = await log({ type: "DailyReminderSet", minutes: reminderAt });
    result(r.ok, r.ok ? `The daily reminder is at ${clock(reminderAt)} on days with nothing urgent.` : r.message);
  };
  const setQuiet = async (on: boolean) => {
    const r = await log({ type: "QuietHoursSet", quiet: on ? { start: quietStart, end: quietEnd } : null });
    result(r.ok, r.ok ? (on ? `Quiet from ${clock(quietStart)} to ${clock(quietEnd)}: alerts move to just before.` : "Quiet hours off.") : r.message);
  };

  return (
    <>
      <ExactAlarms />
      <BatteryPrompt />

      <Card title="Coming pushes">
        {plan.length === 0 ? <T muted>Nothing close in the next two weeks.</T> : null}
        {plan.map((a) => (
          <Row key={`${a.kind}-${a.demonId ?? a.questId ?? a.tribulationId ?? a.taskId ?? ""}-${a.at}`}>
            <T>{ALERT_LABEL[a.kind]}</T>
            <T muted>
              {when(a.at)} · {relative(a.at, now)}
              {a.movedForQuiet ? " · moved out of quiet hours" : ""}
            </T>
          </Row>
        ))}
        <T muted>At most {RULES_V1.notifications.maxPerDay} a day, most urgent first. Rest mutes them (a vacation keeps tribulation deadlines).</T>
      </Card>

      <Card title="Daily reminder">
        <T muted>On a day with nothing urgent, one push at this local time. Now {clock(reminder)}.</T>
        <TimeField title="Time" value={reminderAt} onChange={setReminderAt} />
        <Button label="Set the reminder time" onPress={() => void setReminder()} />
      </Card>

      <Card title="Quiet hours">
        <T muted>{quiet ? `On: ${clock(quiet.start)} to ${clock(quiet.end)}.` : "Off."} An alert inside them is sent just before they start, never dropped.</T>
        <TimeField title="From" value={quietStart} onChange={setQuietStart} />
        <TimeField title="To" value={quietEnd} onChange={setQuietEnd} />
        <Row>
          <Button label="Set quiet hours" onPress={() => void setQuiet(true)} />
          {quiet ? <Button label="Turn off" kind="ghost" onPress={() => void setQuiet(false)} /> : null}
        </Row>
      </Card>

      <Note text={note?.text ?? null} error={note?.error} />

    </>
  );
}

/**
 * Ruling 236: without the exact-alarm permission Android 12+ delivers alarms up to an hour
 * late, so a task's time misses its minute. Shown while it's off; Android opens its own switch.
 */
function ExactAlarms() {
  const { exact, askExact, plan } = useNotifications();
  if (Platform.OS !== "android" || exact !== false) return null;
  const timed = plan.some((a) => a.kind === "task_time");
  return (
    <Card title="Alarms on the minute">
      <T>
        {`Android holds this app's alerts for up to an hour unless it may set exact alarms.${timed ? " Your timed tasks need it to notify at their time." : " A task with a time needs it to notify at that time."} In the screen that opens, turn on "Allow setting alarms and reminders".`}
      </T>
      <Button label="Allow exact alarms" onPress={() => void askExact()} />
    </Card>
  );
}

/** Ruling 17: on Android, ask once to set battery usage to Unrestricted; "no" is fine. */
function BatteryPrompt() {
  const db = useSQLiteContext();
  const [answered, setAnswered] = useState<boolean | null>(null);
  useEffect(() => {
    settle(getMeta(db, BATTERY_ASKED).then((v) => setAnswered(v !== null)));
  }, [db]);
  if (Platform.OS !== "android" || answered !== false) return null;
  const answer = (yes: boolean) => {
    settle(setMeta(db, BATTERY_ASKED, yes ? "yes" : "no"));
    setAnswered(true);
    if (yes) void Linking.openSettings();
  };
  return (
    <Card title="Alerts on time">
      <T>
        Android may hold alerts for minutes while the app sleeps (a test on One UI arrived over 7 minutes late). Setting this app&apos;s battery usage to Unrestricted keeps them on
        time. In the settings that open: Battery, then Unrestricted.
      </T>
      <Row>
        <Button label="Open settings" onPress={() => answer(true)} />
        <Button label="Not now" kind="ghost" onPress={() => answer(false)} />
      </Row>
      <T muted>Without it the app works; alerts may just be late.</T>
    </Card>
  );
}
