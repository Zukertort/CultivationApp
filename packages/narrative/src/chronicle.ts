/**
 * The chronicle's identity (ruling 276): one folder per log and journey. A
 * scenario's lives under its own root, outside the backup, and whether a
 * request is test or real follows from the same identity, so no setting can
 * get it wrong. Anything not known to be a scenario counts as real.
 */
import { parseEvent, type GameEvent } from "@cultivation/schema";

export const CHRONICLE_ROOT = "chronicle";
export const DEV_CHRONICLE_ROOT = "chronicle-dev";

export interface ChronicleIdentity {
  source: "test" | "real";
  /** Relative to the app's documents folder, with a trailing slash. */
  dir: string;
}

const safe = (id: string) => {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new RangeError("a log id is letters, digits and dashes");
  return id;
};

export function logSource(database: string): "test" | "real" {
  return /-scenario\.db$/.test(database) ? "test" : "real";
}

/** An exported log's events and whether it is a test or a real one; an export that doesn't name its database is real. */
export function readExport(file: unknown): { events: GameEvent[]; source: "test" | "real" } {
  const { database, events } = (Array.isArray(file) ? { events: file } : (file ?? {})) as { database?: unknown; events?: unknown };
  if (!Array.isArray(events)) throw new TypeError("not a cultivation log");
  return { events: events.map(parseEvent), source: typeof database === "string" ? logSource(database) : "real" };
}

export function chronicleIdentity(log: { database: string; logId: string; journey: number }): ChronicleIdentity {
  if (!Number.isInteger(log.journey) || log.journey < 1) throw new RangeError("journeys count from 1");
  const source = logSource(log.database);
  return { source, dir: `${source === "test" ? DEV_CHRONICLE_ROOT : CHRONICLE_ROOT}/${safe(log.logId)}/journey-${log.journey}/` };
}

/** A week's files in its journey's folder. */
export const chapterFiles = (monday: string) => ({ chapter: `${monday}.md`, record: `${monday}.record.json` });
