/**
 * Writing chapters in the app (rulings 286, 287, 289): the narrative
 * package's writer on this phone's files, server and log. It lives above the
 * tabs, so a chapter goes on being written while the cultivator looks around;
 * the screen stays awake meanwhile, since Android may cut a background
 * app's connection.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as Crypto from "expo-crypto";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useSQLiteContext } from "expo-sqlite";
import type { ChapterTone } from "@cultivation/schema";
import { writeChapters, type WriteResult, type WriterProgress } from "@cultivation/narrative";
import { openChronicle } from "../../lib/chronicle";
import { now as clockNow } from "../../lib/clock";
import { useJourney } from "../../lib/journey";
import { useStore } from "../../lib/store";
import { shelfFiles } from "./files";
import { noteCpuLimit, readServer, sendToServer } from "./server";

interface Writer {
  /** The chapter being written, or null. */
  progress: WriterProgress | null;
  /** How the last run ended, until the next. */
  last: WriteResult | null;
  write: (week: string, tone: ChapterTone | null) => void;
  stop: () => void;
}

const WriterContext = createContext<Writer | null>(null);

export function useWriter(): Writer {
  const w = useContext(WriterContext);
  if (!w) throw new Error("useWriter must be used inside WriterProvider");
  return w;
}

const AWAKE = "storyteller";

export function WriterProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { dbName } = useJourney();
  const store = useStore();
  // The writer runs for minutes: it reads the store as it is then, not as it was when it began.
  const latest = useRef(store);
  useEffect(() => {
    latest.current = store;
  });
  const [progress, setProgress] = useState<WriterProgress | null>(null);
  const [last, setLast] = useState<WriteResult | null>(null);
  const running = useRef<AbortController | null>(null);
  // A new journey or a scenario switch unmounts this: the run ends with it and writes nothing more.
  useEffect(() => () => running.current?.abort(), []);

  const write = useCallback(
    (week: string, tone: ChapterTone | null) => {
      if (running.current) return;
      const run = new AbortController();
      running.current = run;
      setLast(null);
      setProgress({ week, at: 1, of: 1, step: "writing" });
      void (async (): Promise<WriteResult> => {
        await activateKeepAwakeAsync(AWAKE).catch(() => undefined);
        const chronicle = await openChronicle(db, dbName);
        const files = shelfFiles(chronicle);
        const server = await readServer();
        if (!files) return { written: [], stopped: { week, text: "chapters are written on the phone only" } };
        if (!server.url || !server.token) return { written: [], stopped: { week, text: "the storyteller's server isn't set in Settings" } };
        return writeChapters(week, tone, {
          files,
          source: chronicle.source,
          now: clockNow,
          state: () => latest.current.state,
          events: () => latest.current.events,
          log: async (e) => {
            if (run.signal.aborted) return "it was stopped";
            const r = await latest.current.log({ type: "ChapterWritten", ...e });
            return r.ok ? null : r.message;
          },
          send: (path, body) => sendToServer(server, path, body, run.signal),
          wait: (ms) =>
            new Promise((resolve) => {
              const t = setTimeout(resolve, ms);
              run.signal.addEventListener("abort", () => (clearTimeout(t), resolve()));
            }),
          random: () => new DataView(Crypto.getRandomBytes(4).buffer).getUint32(0) / 2 ** 32,
          progress: (p) => {
            if (!run.signal.aborted) setProgress(p);
          },
          cpuLimit: noteCpuLimit,
          cancelled: () => run.signal.aborted,
        });
      })()
        .catch((e: unknown): WriteResult => ({ written: [], stopped: { week, text: e instanceof Error ? e.message : String(e) } }))
        .then((r) => {
          running.current = null;
          setProgress(null);
          setLast(run.signal.aborted && r.stopped ? { ...r, stopped: { ...r.stopped, text: "it was stopped" } } : r);
          return deactivateKeepAwake(AWAKE);
        })
        .catch(() => undefined);
    },
    [db, dbName],
  );
  const stop = useCallback(() => running.current?.abort(), []);
  const value = useMemo(() => ({ progress, last, write, stop }), [progress, last, write, stop]);
  return <WriterContext.Provider value={value}>{children}</WriterContext.Provider>;
}
