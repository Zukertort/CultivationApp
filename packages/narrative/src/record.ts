/**
 * The continuity record (rulings 264, 277): what one chapter leaves for the
 * next ones, kept on the phone beside it. Every entry says which paths it
 * draws on, so what is later unshared drops out of later requests.
 */
import { z } from "zod";
import { ChapterTone } from "@cultivation/schema";

/** The approved cast (the bible's Inhabitants section; a test compares them). No other recurring character exists. */
export const CAST = ["Shen Mu", "Lin Yue", "Wen Qing", "Jian Mo", "Bai Xuan", "Luo Chen", "Jin Wushuang", "Granny Meng", "Qian Bao"] as const;
export const CastName = z.enum(CAST);
export type CastName = z.infer<typeof CastName>;

const text = z.string().trim().min(1).max(600);
const tagged = {
  /** The paths this entry draws on. */
  paths: z.array(z.enum(["main", "body", "soul"])).min(1).max(3),
  /** The week's facts it refers to (f1, f2...). */
  refs: z.array(z.string().regex(/^f\d+$/)).max(60).default([]),
};

/** What the storyteller writes after the chapter. */
export const RecordDraft = z
  .object({
    /** Characters met in this chapter; `introduced` on a first appearance. */
    characters: z.array(z.object({ name: CastName, introduced: z.boolean(), interaction: text, ...tagged }).strict()).max(9).default([]),
    /** Fictional facts later chapters must respect. */
    facts: z.array(z.object({ text, ...tagged }).strict()).max(20).default([]),
    /** Where a relationship with a cast member now stands, in full: it replaces the earlier entry. */
    relationships: z.array(z.object({ character: CastName, text, ...tagged }).strict()).max(9).default([]),
    /** Places that may recur. */
    places: z.array(z.object({ name: z.string().trim().min(1).max(120), text, ...tagged }).strict()).max(10).default([]),
    recommendations: z.array(z.object({ by: CastName.nullable().default(null), text, ...tagged }).strict()).max(10).default([]),
    /** New open threads. */
    threads: z.array(z.object({ text, ...tagged }).strict()).max(10).default([]),
    /** Ids of earlier open threads this chapter settled. */
    resolved: z.array(z.string().max(40)).max(50).default([]),
    /** The week's facts the chapter tells. */
    tells: z.array(z.string().regex(/^f\d+$/)).max(500).default([]),
  })
  .strict();
export type RecordDraft = z.infer<typeof RecordDraft>;

const stored = { paths: tagged.paths };

/** A record as saved: threads have ids, references to the week's facts are gone (the ChapterWritten event has the real ids). */
export const ChapterRecord = z
  .object({
    version: z.literal(1),
    /** The week's Monday, YYYY-MM-DD. */
    week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    tone: ChapterTone,
    characters: z.array(z.object({ name: CastName, introduced: z.boolean(), interaction: text, ...stored }).strict()),
    facts: z.array(z.object({ text, ...stored }).strict()),
    relationships: z.array(z.object({ character: CastName, text, ...stored }).strict()),
    places: z.array(z.object({ name: z.string().min(1).max(120), text, ...stored }).strict()),
    recommendations: z.array(z.object({ by: CastName.nullable(), text, ...stored }).strict()),
    threads: z.array(z.object({ id: z.string().max(40), text, ...stored }).strict()),
    resolved: z.array(z.string().max(40)),
  })
  .strict();
export type ChapterRecord = z.infer<typeof ChapterRecord>;

/** RecordDraft as a JSON Schema, for providers that can hold an answer to one (ruling 300): then no chapter comes without its record. */
export const RECORD_JSON_SCHEMA = (() => {
  const str = (maxLength = 600) => ({ type: "string", minLength: 1, maxLength });
  const ref = { type: "string", pattern: "^f[0-9]+$" };
  const cast = { type: "string", enum: [...CAST] };
  const object = (properties: Record<string, object>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
  const list = (items: object, maxItems: number) => ({ type: "array", items, maxItems });
  const entry = (properties: Record<string, object>) =>
    object({ ...properties, paths: { ...list({ type: "string", enum: ["main", "body", "soul"] }, 3), minItems: 1 }, refs: list(ref, 60) });
  return object({
    characters: list(entry({ name: cast, introduced: { type: "boolean" }, interaction: str() }), 9),
    facts: list(entry({ text: str() }), 20),
    relationships: list(entry({ character: cast, text: str() }), 9),
    places: list(entry({ name: str(120), text: str() }), 10),
    recommendations: list(entry({ by: { anyOf: [cast, { type: "null" }] }, text: str() }), 10),
    threads: list(entry({ text: str() }), 10),
    resolved: list(str(40), 50),
    tells: list(ref, 500),
  });
})();
