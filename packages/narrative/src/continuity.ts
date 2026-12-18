/**
 * The continuity sent with every request (rulings 264, 277): the last records
 * and a cumulative state folded from all of them, so a character is never
 * introduced twice however long the story runs. It is a pure fold, rebuilt
 * from the records each time and never stored on its own.
 *
 * Entries are filtered by path before the fold, so a relationship whose latest
 * entry isn't shared falls back to the latest one that is. That a character
 * was introduced, and when, is always sent; how, only when shared.
 */
import type { CastName, ChapterRecord } from "./record.js";
import { allShared, type Path, type Sharing } from "./paths.js";

export const RECENT_RECORDS = 8;

export interface ContinuityState {
  introductions: { character: CastName; week: string }[];
  relationships: { character: CastName; week: string; text: string }[];
  places: { name: string; week: string; text: string }[];
  openThreads: { id: string; week: string; text: string }[];
}

/** A record as the storyteller sees it: shared entries only. The thread ids are its own. */
export type SharedRecord = Pick<ChapterRecord, "week" | "tone"> & {
  characters: { name: CastName; interaction: string }[];
  facts: string[];
  recommendations: { by: CastName | null; text: string }[];
};

export interface Continuity {
  state: ContinuityState;
  recent: SharedRecord[];
}

const byWeek = (records: readonly ChapterRecord[]) => [...records].sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : 0));

export function continuity(records: readonly ChapterRecord[], sharing: Sharing, before?: string): Continuity {
  const ok = (x: { paths: Path[] }) => allShared(x.paths, sharing);
  const ordered = byWeek(records).filter((r) => before === undefined || r.week < before);
  const introductions = new Map<CastName, string>();
  const relationships = new Map<CastName, ContinuityState["relationships"][number]>();
  const places = new Map<string, ContinuityState["places"][number]>();
  const threads = new Map<string, ContinuityState["openThreads"][number]>();
  for (const r of ordered) {
    // A character met without its flag was still met.
    for (const c of r.characters) if (!introductions.has(c.name)) introductions.set(c.name, r.week);
    for (const x of r.relationships.filter(ok)) relationships.set(x.character, { character: x.character, week: r.week, text: x.text });
    for (const x of r.places.filter(ok)) places.set(x.name.toLowerCase(), { name: x.name, week: r.week, text: x.text });
    for (const x of r.threads.filter(ok)) threads.set(x.id, { id: x.id, week: r.week, text: x.text });
    for (const id of r.resolved) threads.delete(id);
  }
  return {
    state: {
      introductions: [...introductions].map(([character, week]) => ({ character, week })),
      relationships: [...relationships.values()],
      places: [...places.values()],
      openThreads: [...threads.values()],
    },
    recent: ordered.slice(-RECENT_RECORDS).map((r) => ({
      week: r.week,
      tone: r.tone,
      characters: r.characters.filter(ok).map(({ name, interaction }) => ({ name, interaction })),
      facts: r.facts.filter(ok).map((x) => x.text),
      recommendations: r.recommendations.filter(ok).map(({ by, text }) => ({ by, text })),
    })),
  };
}
