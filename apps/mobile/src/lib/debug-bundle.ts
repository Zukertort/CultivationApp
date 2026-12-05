/**
 * The log export and debug bundle (one file): every event, plus the app
 * version, the build variant, the rules version and the replay anomalies
 * (ruling 168), in one dated JSON. It is the backup of the log until the
 * server exists, and the simulator's replay command reads it:
 *
 *   pnpm --filter @cultivation/sim replay cultivation-log-2026-12-05.json
 */
import type { GameEvent } from "@cultivation/schema";
import type { CultivatorState } from "@cultivation/rules";
import { BUILD } from "./build-info";
import { localDateStamp, shareJsonFile } from "./export-file";

export const BUNDLE_FORMAT = "cultivation-log";

export interface DebugBundle {
  format: typeof BUNDLE_FORMAT;
  formatVersion: 1;
  exportedAt: string;
  appVersion: string;
  variant: string;
  rulesVersion: string;
  platform: string;
  /** The database the events come from: the real log, or a dev scenario. */
  database: string;
  eventCount: number;
  anomalies: CultivatorState["anomalies"];
  events: readonly GameEvent[];
}

export function buildDebugBundle(events: readonly GameEvent[], state: CultivatorState, database: string, at: number = Date.now()): DebugBundle {
  return {
    format: BUNDLE_FORMAT,
    formatVersion: 1,
    exportedAt: new Date(at).toISOString(),
    appVersion: BUILD.appVersion,
    variant: BUILD.variant,
    rulesVersion: BUILD.rulesVersion,
    platform: BUILD.platform,
    database,
    eventCount: events.length,
    anomalies: state.anomalies,
    events,
  };
}

/** "cultivation-log-2026-12-05.json"; a scenario's export says so in its name. */
export function bundleFileName(database: string, at: number = Date.now()): string {
  return `cultivation-${database.includes("scenario") ? "scenario-" : ""}log-${localDateStamp(at)}.json`;
}

export async function exportDebugBundle(events: readonly GameEvent[], state: CultivatorState, database: string): Promise<string> {
  const name = bundleFileName(database);
  await shareJsonFile(name, JSON.stringify(buildDebugBundle(events, state, database), null, 1));
  return name;
}
