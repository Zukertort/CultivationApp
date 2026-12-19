/**
 * A journey's chapters on the phone (rulings 262, 276, 287, 292): three files
 * per week, the text, the continuity record and the event's details. The
 * details are written last and mark the chapter as finished: anything without
 * them is an interrupted save, ignored and written over. ChapterWritten is
 * logged only after that, so a chapter whose event is missing was saved just
 * before the app stopped, and its event is logged on the next start.
 */
import { z } from "zod";
import { ChapterWritten } from "@cultivation/schema";
import type { CultivatorState } from "@cultivation/rules";
import { chapterFiles } from "./chronicle.js";
import { ChapterRecord } from "./record.js";

/** One journey's folder. `write` leaves the whole file or the old one, never half. */
export interface ShelfFiles {
  list(): string[];
  read(name: string): string | null;
  write(name: string, text: string): void;
}

const ChapterEvent = ChapterWritten.pick({ week: true, tone: true, toneFrom: true, eventIds: true, tribulationIds: true, bibleHash: true, provider: true, model: true }).strict();
export type ChapterEvent = z.infer<typeof ChapterEvent>;

const ChapterDetails = z
  .object({
    version: z.literal(1),
    title: z.string(),
    savedAt: z.number().int(),
    /** What the chapter was allowed to draw on: an export warns about Soul content (ruling 263). */
    shared: z.object({ body: z.boolean(), soul: z.boolean() }).strict(),
    event: ChapterEvent,
  })
  .strict();
export type ChapterDetails = z.infer<typeof ChapterDetails>;

export interface ShelvedChapter extends ChapterDetails {
  week: string;
}

const detailsFile = (week: string) => `${week}.chapter.json`;
const WEEK_OF = /^(\d{4}-\d{2}-\d{2})\.chapter\.json$/;

/** The chapter's "# " title, or its week when it has none. */
export function chapterTitle(chapter: string, week: string): string {
  return /^#\s+(.+?)\s*$/m.exec(chapter)?.[1] ?? `The week of ${week}`;
}

function readJson<T>(files: ShelfFiles, name: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): T | null {
  const text = files.read(name);
  if (text === null) return null;
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The finished chapters, oldest first. A damaged file is skipped: the log still says its chapter was written. */
export function shelvedChapters(files: ShelfFiles): ShelvedChapter[] {
  const weeks = files.list().flatMap((f) => WEEK_OF.exec(f)?.[1] ?? []);
  return weeks.sort().flatMap((week) => {
    const d = readJson(files, detailsFile(week), ChapterDetails);
    return d && d.event.week === week ? [{ ...d, week }] : [];
  });
}

export const chapterText = (files: ShelfFiles, week: string): string | null => files.read(chapterFiles(week).chapter);

/** The finished chapters' continuity records; a lost one is left out, and its memories with it (ruling 262). */
export function shelvedRecords(files: ShelfFiles): ChapterRecord[] {
  return shelvedChapters(files).flatMap((c) => readJson(files, chapterFiles(c.week).record, ChapterRecord) ?? []);
}

export interface NewChapter {
  chapter: string;
  record: ChapterRecord;
  shared: { body: boolean; soul: boolean };
  event: ChapterEvent;
  savedAt: number;
}

/** Saves a chapter, the details last. A finished chapter is never written over (ruling 262). */
export function shelveChapter(files: ShelfFiles, c: NewChapter): void {
  const week = c.event.week;
  if (files.read(detailsFile(week)) !== null) throw new Error(`the chapter of ${week} is already saved`);
  const names = chapterFiles(week);
  const details = ChapterDetails.parse({ version: 1, title: chapterTitle(c.chapter, week), savedAt: c.savedAt, shared: c.shared, event: c.event });
  files.write(names.chapter, c.chapter);
  files.write(names.record, JSON.stringify(ChapterRecord.parse(c.record), null, 2));
  files.write(detailsFile(week), JSON.stringify(details, null, 2));
}

/** Finished chapters the log doesn't have yet, oldest first: their events are logged, the chapters never written again. */
export function unloggedChapters(files: ShelfFiles, state: CultivatorState): ChapterEvent[] {
  return shelvedChapters(files).filter((c) => state.narrative.chapters[c.week] === undefined).map((c) => c.event);
}
