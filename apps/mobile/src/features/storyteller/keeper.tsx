/**
 * Once per start: a chapter saved just before the app stopped gets its
 * ChapterWritten event, so it is never written again (ruling 292).
 */
import { useEffect } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { unloggedChapters } from "@cultivation/narrative";
import { openChronicle } from "../../lib/chronicle";
import { useJourney } from "../../lib/journey";
import { useStore } from "../../lib/store";
import { shelfFiles } from "./files";

export function ChronicleKeeper() {
  const db = useSQLiteContext();
  const { dbName } = useJourney();
  const { state, log } = useStore();
  useEffect(() => {
    void (async () => {
      const files = shelfFiles(await openChronicle(db, dbName));
      if (!files) return;
      for (const e of unloggedChapters(files, state)) {
        const r = await log({ type: "ChapterWritten", ...e });
        if (!r.ok) return console.warn(`The chapter of ${e.week} is saved, but its event was refused: ${r.message}`);
      }
    })().catch((e: unknown) => console.warn(`Chronicle: ${e instanceof Error ? e.message : String(e)}`));
    // Once, on the log as it opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
