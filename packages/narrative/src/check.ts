/**
 * The check on the storyteller's answer, on the phone, before anything is
 * saved (rulings 265, 277): the answer must split into a chapter and a valid
 * record, draw only on shared paths, and hold none of the cultivator's
 * unshared words, no link, file path, id or reference. An answer that fails is
 * not saved.
 */
import type { GameEvent } from "@cultivation/schema";
import { RULES_V1, replay, type CultivatorState, type RulesConfig } from "@cultivation/rules";
import { continuity } from "./continuity.js";
import { describesSoul } from "./facts.js";
import { isShared, type Path, type Sharing } from "./paths.js";
import { RECORD_MARK } from "./prompt.js";
import { RecordDraft, type CastName, type ChapterRecord } from "./record.js";
import type { ChapterRequest } from "./request.js";

export type Problem =
  | { code: "no_record" | "no_chapter" | "bad_record"; detail: string }
  | { code: "unshared_path" | "unshared_words"; detail: string }
  | { code: "link_or_id" | "unknown_reference" | "introduced_twice"; detail: string };

/** The cultivator's own words on a path, as typed, from the whole log (deleted and renamed things included). */
export interface PrivateTerm {
  path: "body" | "soul";
  text: string;
}

export function privateTerms(events: readonly GameEvent[], rules: RulesConfig = RULES_V1): PrivateTerm[] {
  const out: PrivateTerm[] = [];
  const add = (path: "body" | "soul", ...texts: (string | null | undefined)[]) => {
    for (const t of texts) if (t && t.trim()) out.push({ path, text: t.trim() });
  };
  const s: CultivatorState = replay(events, rules);
  for (const e of events) {
    switch (e.type) {
      case "InterviewAnswered":
        add("body", e.interests.body);
        add("soul", e.interests.soul);
        break;
      case "AreaDecided":
        if (e.path !== "main") add(e.path, e.choice);
        break;
      case "BodyActivityDefined":
        add("body", e.name);
        break;
      case "SkillDefined":
        add("body", e.name, e.discipline, ...e.ranks);
        break;
      case "HeartDemonCreated":
      case "HeartDemonRenamed":
        add("soul", e.name, ...e.positiveTasks.map((t) => t.name), ...e.negativeTasks.map((t) => t.name));
        break;
      case "SoulActivityDefined":
        add("soul", e.name, e.description);
        break;
      case "SoulQuestDefined":
        add("soul", e.name);
        break;
      case "MainTaskDefined":
        if (e.alsoSoulDemonId) add("soul", e.description);
        break;
      case "MainQuestDefined":
        for (const t of e.tasks) if (t.alsoSoulDemonId) add("soul", t.description);
        if (e.tasks.some((t) => t.alsoSoulDemonId)) add("soul", e.description);
        break;
      case "MainQuestMemberAdded":
        if (e.task.alsoSoulDemonId) add("soul", e.task.description);
        break;
      case "MainDescriptionAdded":
      case "MainDescriptionEdited":
      case "MainDescriptionCorrected":
        if (describesSoul(s, e.item, e.itemId)) add("soul", e.description);
        break;
    }
  }
  const seen = new Set<string>();
  return out.filter((t) => {
    const key = `${t.path}:${t.text.toLowerCase()}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Words joined so that a phrase matches whole words only, whatever the punctuation between them. */
const joined = (w: readonly string[]) => ` ${w.join(" ")} `;
const RUN = 6;

/**
 * Whether the text holds the term. A phrase counts wherever it appears; of a
 * long text, any six words in a row. A single word ("Fear", "Running") is
 * ordinary language unless it is written as a name: capitalized inside a
 * sentence, or in quotes.
 */
export function holdsTerm(text: string, term: string): boolean {
  const w = words(term);
  if (w.length === 0) return false;
  if (w.length === 1) {
    for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
      if (m[0].toLowerCase() !== w[0]) continue;
      const before = text.slice(0, m.index);
      if (/["“‘*_]$/.test(before) && /^["”’*_]/.test(text.slice(m.index + m[0].length))) return true;
      if (/^\p{Lu}/u.test(m[0]) && /[\p{L}\p{N},;:]["”’)]?\s+$/u.test(before)) return true;
    }
    return false;
  }
  const hay = joined(words(text));
  if (w.length <= RUN) return hay.includes(joined(w));
  for (let i = 0; i + RUN <= w.length; i++) if (hay.includes(joined(w.slice(i, i + RUN)))) return true;
  return false;
}

/** The unshared terms a text holds, leaving out words the storyteller was legitimately given. */
export function findUnshared(text: string, terms: readonly PrivateTerm[], sharing: Sharing, given = ""): PrivateTerm[] {
  const known = joined(words(given));
  return terms.filter((t) => !isShared(t.path, sharing) && !known.includes(joined(words(t.text))) && holdsTerm(text, t.text));
}

const LEAKS: [RegExp, string][] = [
  [/\b[a-z][a-z0-9+.-]*:\/\/\S+/i, "a link"],
  [/\bwww\.\S+/i, "a link"],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, "an id"],
  [/\[f\d+\]|\(f\d+\)/, "a reference"],
  [/\b\S+\.(?:jpe?g|png|heic|webp|pdf|json|db)\b/i, "a file name"],
];

export interface SplitAnswer {
  chapter: string;
  record: unknown;
}

export function splitAnswer(answer: string): SplitAnswer | Problem {
  const at = answer.lastIndexOf(RECORD_MARK);
  if (at < 0) return { code: "no_record", detail: "the answer has no continuity record" };
  const chapter = answer.slice(0, at).trim();
  if (words(chapter).length < 50) return { code: "no_chapter", detail: "the chapter is missing or far too short" };
  const raw = answer.slice(at + RECORD_MARK.length).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return { chapter, record: JSON.parse(raw) };
  } catch {
    return { code: "bad_record", detail: "the continuity record isn't valid JSON" };
  }
}

export type CheckedAnswer = { ok: true; chapter: string; record: ChapterRecord; tells: string[] } | { ok: false; problems: Problem[] };

export interface CheckInput {
  answer: string;
  request: ChapterRequest;
  /** From `privateTerms`, over the whole log. */
  terms: readonly PrivateTerm[];
}

export function checkAnswer({ answer, request, terms }: CheckInput): CheckedAnswer {
  const split = splitAnswer(answer);
  if ("code" in split) return { ok: false, problems: [split] };
  const parsed = RecordDraft.safeParse(split.record);
  if (!parsed.success) return { ok: false, problems: [{ code: "bad_record", detail: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }] };
  const draft = parsed.data;
  const problems: Problem[] = [];

  const factPath = new Map(request.facts.map((f) => [f.ref, f.path]));
  const entries = [...draft.characters, ...draft.facts, ...draft.relationships, ...draft.places, ...draft.recommendations, ...draft.threads];
  for (const ref of new Set([...entries.flatMap((x) => x.refs), ...draft.tells])) if (!factPath.has(ref)) problems.push({ code: "unknown_reference", detail: ref });
  for (const path of new Set(entries.flatMap((x) => x.paths))) if (!isShared(path, request.shared)) problems.push({ code: "unshared_path", detail: path });

  const known = new Set(request.continuity.state.introductions.map((x) => x.character));
  for (const c of draft.characters) if (c.introduced && known.has(c.name)) problems.push({ code: "introduced_twice", detail: c.name });

  const all = `${split.chapter}\n${JSON.stringify(draft)}`;
  const given = JSON.stringify(request);
  // The detail names the path, never the words: problems may be shown or logged.
  for (const path of new Set(findUnshared(all, terms, request.shared, given).map((t) => t.path))) problems.push({ code: "unshared_words", detail: path });
  for (const [pattern, what] of LEAKS) if (pattern.test(all)) problems.push({ code: "link_or_id", detail: what });
  if (problems.length > 0) return { ok: false, problems };

  return { ok: true, chapter: split.chapter, record: toRecord(draft, request, factPath, terms), tells: draft.tells };
}

/** The record to save: tags widened by what each entry cites and names (ruling 277), threads numbered, references dropped. */
function toRecord(draft: RecordDraft, request: ChapterRequest, factPath: ReadonlyMap<string, Path>, terms: readonly PrivateTerm[]): ChapterRecord {
  const order: Path[] = ["main", "body", "soul"];
  const tag = (x: { paths: Path[]; refs: string[] }, text: string): Path[] => {
    const set = new Set<Path>([...x.paths, ...x.refs.flatMap((r) => factPath.get(r) ?? [])]);
    for (const t of terms) if (!set.has(t.path) && mentions(text, t.text)) set.add(t.path);
    return order.filter((p) => set.has(p));
  };
  const introduced = new Set<CastName>(request.continuity.state.introductions.map((x) => x.character));
  return {
    version: 1,
    week: request.week,
    tone: request.tone,
    characters: draft.characters.map((c) => ({ name: c.name, introduced: !introduced.has(c.name), interaction: c.interaction, paths: tag(c, c.interaction) })),
    facts: draft.facts.map((x) => ({ text: x.text, paths: tag(x, x.text) })),
    relationships: draft.relationships.map((x) => ({ character: x.character, text: x.text, paths: tag(x, x.text) })),
    places: draft.places.map((x) => ({ name: x.name, text: x.text, paths: tag(x, `${x.name} ${x.text}`) })),
    recommendations: draft.recommendations.map((x) => ({ by: x.by, text: x.text, paths: tag(x, x.text) })),
    threads: draft.threads.map((x, i) => ({ id: `${request.week}-${i + 1}`, text: x.text, paths: tag(x, x.text) })),
    resolved: draft.resolved.filter((id) => request.continuity.state.openThreads.some((t) => t.id === id)),
  };
}

/** For tagging, any whole-word mention counts: a wider tag only hides an entry sooner. */
function mentions(text: string, term: string): boolean {
  const w = words(term);
  return w.length > 0 && w.length <= RUN ? joined(words(text)).includes(joined(w)) : holdsTerm(text, term);
}
