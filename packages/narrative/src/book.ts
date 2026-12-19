/** A journey's chapters as one readable file (ruling 263). */
import type { ChapterTone } from "@cultivation/schema";
import { chapterText, type ShelfFiles, type ShelvedChapter } from "./shelf.js";

const TONE: Record<ChapterTone, string> = { pep_talk: "Pep talk", heroic: "Heroic", mocking: "Mocking" };

/** Whether any chapter was written with Soul shared: an export warns first. */
export const holdsSoul = (chapters: readonly ShelvedChapter[]): boolean => chapters.some((c) => c.shared.soul);

/** The whole book in Markdown, in week order; a chapter whose text is lost is named, not skipped in silence. */
export function bookText(title: string, chapters: readonly ShelvedChapter[], files: ShelfFiles): string {
  const parts = chapters.map((c) => {
    const text = chapterText(files, c.week)?.trim() ?? `# ${c.title}\n\n*This chapter's text is missing from the phone.*`;
    // The chapter's own title becomes a section of the book, with its week and tone under it.
    const body = /^#\s/.test(text) ? text.replace(/^#\s+[^\n]*\n*/, "") : text;
    return `## ${c.title}\n\n*Week of ${c.week} · ${TONE[c.event.tone]}*\n\n${body}`;
  });
  return `# ${title}\n\n${parts.join("\n\n---\n\n")}\n`;
}
