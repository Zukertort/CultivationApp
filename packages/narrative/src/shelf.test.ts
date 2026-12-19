import { describe, expect, it } from "vitest";
import { initialState, type CultivatorState } from "@cultivation/rules";
import { bookText, chapterText, holdsSoul, chapterTitle, shelveChapter, shelvedChapters, shelvedRecords, unloggedChapters, type ChapterRecord, type NewChapter } from "./index.js";
import { memoryFiles } from "./shelf.test-support.js";

const record = (week: string): ChapterRecord => ({ version: 1, week, tone: "heroic", characters: [], facts: [{ text: `Rain in ${week}.`, paths: ["main"] }], relationships: [], places: [], recommendations: [], threads: [], resolved: [] });
const chapter = (week: string): NewChapter => ({
  chapter: `# Rain of ${week}\n\nIt rained.`,
  record: record(week),
  shared: { body: false, soul: true },
  savedAt: 5,
  event: { week, tone: "heroic", toneFrom: "rolled", eventIds: ["e1"], tribulationIds: ["t1"], bibleHash: "a".repeat(64), provider: "fake", model: "fake" },
});
const logged = (...weeks: string[]): CultivatorState => {
  const s = initialState();
  return { ...s, narrative: { ...s.narrative, chapters: Object.fromEntries(weeks.map((w) => [w, { at: 0, tone: "heroic" as const, tribulations: [] }])) } };
};

describe("a journey's chapters on the phone (rulings 262, 287, 292)", () => {
  it("keeps the text, the record and the event's details, oldest first", () => {
    const files = memoryFiles();
    shelveChapter(files, chapter("2026-11-09"));
    shelveChapter(files, chapter("2026-11-02"));
    expect(shelvedChapters(files).map((c) => [c.week, c.title, c.shared.soul])).toEqual([["2026-11-02", "Rain of 2026-11-02", true], ["2026-11-09", "Rain of 2026-11-09", true]]);
    expect(shelvedRecords(files).map((r) => r.week)).toEqual(["2026-11-02", "2026-11-09"]);
    expect(chapterText(files, "2026-11-02")).toContain("It rained.");
    expect(chapterTitle("no title", "2026-11-02")).toBe("The week of 2026-11-02");
  });

  it.each([0, 1, 2])("an app that dies after %i of the three files has no chapter, and can write it again", (n) => {
    const dying = memoryFiles(n);
    expect(() => shelveChapter(dying, chapter("2026-11-02"))).toThrow("the app died");
    expect(shelvedChapters(dying)).toEqual([]);
    expect(unloggedChapters(dying, logged())).toEqual([]);
    const files = memoryFiles();
    for (const [k, v] of dying.all) files.all.set(k, v);
    shelveChapter(files, chapter("2026-11-02"));
    expect(shelvedChapters(files)).toHaveLength(1);
  });

  it("finds the chapters saved just before the app died, for their events", () => {
    const files = memoryFiles();
    for (const w of ["2026-11-02", "2026-11-09", "2026-11-16"]) shelveChapter(files, chapter(w));
    expect(unloggedChapters(files, logged("2026-11-02")).map((e) => e.week)).toEqual(["2026-11-09", "2026-11-16"]);
    expect(unloggedChapters(files, logged("2026-11-02", "2026-11-09", "2026-11-16"))).toEqual([]);
  });

  it("never writes over a finished chapter", () => {
    const files = memoryFiles();
    shelveChapter(files, chapter("2026-11-02"));
    expect(() => shelveChapter(files, { ...chapter("2026-11-02"), chapter: "# Other" })).toThrow("already saved");
    expect(chapterText(files, "2026-11-02")).toContain("Rain");
  });

  it("makes one readable book of them, saying which text is lost", () => {
    const files = memoryFiles();
    for (const w of ["2026-11-02", "2026-11-09"]) shelveChapter(files, chapter(w));
    files.all.delete("2026-11-09.md");
    const book = shelvedChapters(files);
    expect(holdsSoul(book)).toBe(true);
    expect(holdsSoul(book.map((c) => ({ ...c, shared: { body: true, soul: false } })))).toBe(false);
    expect(bookText("The Journey of Ricardo", book, files)).toBe(
      "# The Journey of Ricardo\n\n## Rain of 2026-11-02\n\n*Week of 2026-11-02 · Heroic*\n\nIt rained.\n\n---\n\n## Rain of 2026-11-09\n\n*Week of 2026-11-09 · Heroic*\n\n*This chapter's text is missing from the phone.*\n",
    );
  });

  it("goes on without lost or damaged files", () => {
    const files = memoryFiles();
    for (const w of ["2026-11-02", "2026-11-09", "2026-11-16"]) shelveChapter(files, chapter(w));
    files.all.delete("2026-11-02.record.json");
    files.all.set("2026-11-09.record.json", "{");
    files.all.set("2026-11-16.chapter.json", "{");
    files.all.set("notes.txt", "x");
    expect(shelvedChapters(files).map((c) => c.week)).toEqual(["2026-11-02", "2026-11-09"]);
    expect(shelvedRecords(files)).toEqual([]);
  });
});
