/** The open journey's shelf and the closed books of the ones before it (rulings 262, 263, 276). */
import { useEffect, useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { shelvedChapters, type ShelfFiles, type ShelvedChapter } from "@cultivation/narrative";
import { openChronicle } from "../../lib/chronicle";
import { useJourney } from "../../lib/journey";
import { useStore } from "../../lib/store";
import { shelfFiles } from "./files";

export interface Book {
  journey: number;
  /** An earlier journey's: read-only. */
  closed: boolean;
  files: ShelfFiles;
  chapters: ShelvedChapter[];
}

/** The open journey's book first, then the closed ones, newest first; null while they load. Read again after each new chapter. */
export function useBooks(): Book[] | null {
  const db = useSQLiteContext();
  const { dbName } = useJourney();
  const { state } = useStore();
  const [books, setBooks] = useState<Book[] | null>(null);
  const written = Object.keys(state.narrative.chapters).length;
  useEffect(() => {
    let live = true;
    openChronicle(db, dbName)
      .then((c) => {
        const all: Book[] = [];
        for (let journey = c.journey; journey >= 1; journey--) {
          const files = shelfFiles(c, journey);
          if (!files) break;
          const chapters = shelvedChapters(files);
          const closed = journey !== c.journey;
          if (!closed || chapters.length > 0) all.push({ journey, closed, files, chapters });
        }
        if (live) setBooks(all);
      })
      .catch(() => live && setBooks([]));
    return () => {
      live = false;
    };
  }, [db, dbName, written]);
  return books;
}
