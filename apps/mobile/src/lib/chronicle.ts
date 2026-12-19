/**
 * Which chronicle the open log writes to (rulings 262, 276): a log id that
 * outlives new journeys, and the journey's number. Both live in the meta
 * table; a new journey keeps the id and counts one up (lib/db wipeDatabase),
 * so earlier journeys' chapters stay apart as closed books. The folders sit
 * in the app's documents; only the real root is in the backup rules
 * (plugins/with-backup-rules.js).
 */
import * as Crypto from "expo-crypto";
import type { SQLiteDatabase } from "expo-sqlite";
import { chronicleIdentity, type ChronicleIdentity } from "@cultivation/narrative";
import { CHRONICLE_META, getMeta, setMeta } from "./db";

export interface OpenChronicle extends ChronicleIdentity {
  database: string;
  logId: string;
  journey: number;
}

export async function openChronicle(db: SQLiteDatabase, dbName: string): Promise<OpenChronicle> {
  let logId = await getMeta(db, CHRONICLE_META.logId);
  if (logId === null) {
    logId = Crypto.randomUUID();
    await setMeta(db, CHRONICLE_META.logId, logId);
  }
  const journey = Number((await getMeta(db, CHRONICLE_META.journey)) ?? 1);
  return { database: dbName, logId, journey, ...chronicleIdentity({ database: dbName, logId, journey }) };
}
