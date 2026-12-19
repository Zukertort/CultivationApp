/**
 * The storyteller's inputs kept in the log (rulings 261, 262, 265, 266, 275):
 * what is shared, the Dao name, the avatar's pronouns, and which weeks have a
 * chapter. None of it touches Qi, gold or progress. The chronicle's text and
 * records never enter the log.
 */
import type { AvatarChoice, ChapterTone, EventOf } from "@cultivation/schema";
import type { CultivatorState } from "./engine.js";
import { violate } from "./errors.js";
import { periodKey } from "./main.js";
import { DAY } from "./time.js";

export interface ChapterMeta {
  at: number;
  tone: ChapterTone;
  tribulations: string[];
}

export interface NarrativeState {
  /** When the journey began. */
  startedAt: number | null;
  /** Main is always shared; Body and Soul only once turned on (ruling 265). */
  sharing: { body: boolean; soul: boolean };
  daoName: string | null;
  /** null until picked: narrated without pronouns, like "none". */
  avatar: AvatarChoice | null;
  /** Chapters written, by their week's Monday. */
  chapters: Record<string, ChapterMeta>;
}

export function initialNarrative(): NarrativeState {
  return { startedAt: null, sharing: { body: false, soul: false }, daoName: null, avatar: null, chapters: {} };
}

/** The Monday of a local ISO week (a `periodKey("week")`), as YYYY-MM-DD. */
export function weekMonday(key: number): string {
  return new Date((key * 7 - 3) * DAY).toISOString().slice(0, 10);
}

/** The local ISO week starting on that Monday, or null when the date isn't a Monday. */
export function weekFromMonday(monday: string): number | null {
  const days = Date.parse(`${monday}T00:00:00Z`) / DAY;
  return Number.isInteger(days) && (days + 3) % 7 === 0 && weekMonday((days + 3) / 7) === monday ? (days + 3) / 7 : null;
}

/** First and last instants of a local week: [start, end). */
export function weekBounds(key: number, tzOffsetMinutes: number): { start: number; end: number } {
  const start = (key * 7 - 3) * DAY - tzOffsetMinutes * 60_000;
  return { start, end: start + 7 * DAY };
}

export function onStorytellerSharingSet(s: CultivatorState, e: EventOf<"StorytellerSharingSet">): void {
  s.narrative.sharing = { body: e.body, soul: e.soul };
}

export function onDaoNameSet(s: CultivatorState, e: EventOf<"DaoNameSet">): void {
  s.narrative.daoName = e.name;
}

export function onAvatarPicked(s: CultivatorState, e: EventOf<"AvatarPicked">): void {
  s.narrative.avatar = e.avatar;
}

/** The Mondays of the journey's finished weeks without a chapter, oldest first: the order they are written in (ruling 286). */
export function unwrittenWeeks(s: CultivatorState, at: number): string[] {
  if (s.narrative.startedAt === null) return [];
  const out: string[] = [];
  const current = periodKey("week", at, s.tzOffsetMinutes);
  for (let w = periodKey("week", s.narrative.startedAt, s.tzOffsetMinutes); w < current; w++) if (s.narrative.chapters[weekMonday(w)] === undefined) out.push(weekMonday(w));
  return out;
}

/** The chapter that tells a tribulation (ruling 262): its completion's week when that one does, else the latest that does. */
export function chapterOfTribulation(s: CultivatorState, tribulationId: string): string | null {
  const telling = Object.entries(s.narrative.chapters).filter(([, c]) => c.tribulations.includes(tribulationId)).map(([week]) => week).sort();
  const done = s.tribulations.items[tribulationId]?.completedAt ?? null;
  const week = done === null ? null : weekMonday(periodKey("week", done, s.tzOffsetMinutes));
  return week !== null && telling.includes(week) ? week : (telling.at(-1) ?? null);
}

/** The tone rolled for a chapter nobody picked one for (ruling 261), from a uniform u in [0, 1): each as likely. */
export function chapterToneOutcome(u: number): ChapterTone {
  return u < 1 / 3 ? "pep_talk" : u < 2 / 3 ? "heroic" : "mocking";
}

/** One chapter per week, from the Monday after it (ruling 261), never rewritten (262), in week order (286). */
export function onChapterWritten(s: CultivatorState, e: EventOf<"ChapterWritten">): void {
  const week = weekFromMonday(e.week);
  if (week === null) violate("not_a_week", "a chapter's week is named by its Monday");
  if (periodKey("week", e.at, s.tzOffsetMinutes) <= week) violate("week_not_over", "a week's chapter can be written from the Monday after it");
  if (s.narrative.startedAt !== null && periodKey("week", s.narrative.startedAt, s.tzOffsetMinutes) > week) violate("week_before_journey", "the journey hadn't begun that week");
  if (s.narrative.chapters[e.week] !== undefined) violate("chapter_exists", "this week's chapter is already written");
  const next = unwrittenWeeks(s, e.at)[0];
  if (next !== undefined && next < e.week) violate("earlier_week_unwritten", `the week of ${next} has no chapter yet`);
  for (const id of e.tribulationIds) if (!s.tribulations.items[id]) violate("unknown_tribulation", `tribulation ${id} does not exist`);
  s.narrative.chapters[e.week] = { at: e.at, tone: e.tone, tribulations: [...e.tribulationIds] };
}
