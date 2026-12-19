/**
 * "Start a new journey" (ruling 188): deletes everything stored for the
 * cultivator, then the app starts again at the oath with a new user id.
 *
 * What exists outside the event log, all deleted here:
 * - in the database: the device flags (the user id, the onboarding's area
 *   step, the battery prompt's answer) and the notification delivery log;
 * - files: claim evidence photos (documents/evidence, ruling 175), the image
 *   picker's cached copies, and exported logs left in the cache;
 * - the notifications the OS holds: scheduled ones and ones still shown.
 * The chronicle of earlier journeys stays, as closed books (ruling 276): only
 * its log id and journey number survive in the database.
 * Dev-only databases (dev settings, the scenario) are not the cultivator's
 * and stay.
 */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { Directory, File, Paths } from "expo-file-system";
import type { SQLiteDatabase } from "expo-sqlite";
import { wipeDatabase } from "../../lib/db";

/** Typed to confirm. */
export const NEW_JOURNEY_PHRASE = "NEW JOURNEY";

export const WHAT_IS_DELETED = [
  "Every event of your journey: tasks, tribulations, demons, gear, Qi and gold",
  "Claim evidence photos kept on this phone",
  "Scheduled alerts and this phone's alert measurements",
  "App flags: your cultivator id, onboarding steps and prompts already answered",
] as const;

/** Said beside the list (ruling 276). */
export const WHAT_STAYS = "Any chapters already written stay on this phone, as closed books you can still read.";

export interface WipeReport {
  /** Steps that failed after the log was deleted (the log itself is always gone when this returns). */
  problems: string[];
}

function removeFiles(): string[] {
  const problems: string[] = [];
  const attempt = (what: string, f: () => void) => {
    try {
      f();
    } catch (e) {
      problems.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  attempt("evidence photos", () => {
    const dir = new Directory(Paths.document, "evidence");
    if (dir.exists) dir.delete();
  });
  attempt("picker cache", () => {
    const dir = new Directory(Paths.cache, "ImagePicker");
    if (dir.exists) dir.delete();
  });
  attempt("exported logs", () => {
    for (const f of new Directory(Paths.cache).list()) if (f instanceof File && /^cultivation-.*\.(json|md)$/.test(f.name)) f.delete();
  });
  return problems;
}

/** Deletes the database's rows first (the part that matters), then files, then the OS's notifications. */
export async function wipeCultivator(db: SQLiteDatabase): Promise<WipeReport> {
  await wipeDatabase(db);
  if (Platform.OS === "web") return { problems: [] };
  const problems = removeFiles();
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
  } catch (e) {
    problems.push(`notifications: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { problems };
}
