/**
 * The chapter request: everything that leaves the phone, and nothing else
 * (rulings 262, 265, 275, 276). The schema is strict, so a field nobody
 * reviewed can't ride along, on the phone or on the server.
 */
import { z } from "zod";
import { ChapterTone, type GameEvent } from "@cultivation/schema";
import { weekMonday, RULES_V1, type RulesConfig } from "@cultivation/rules";
import { continuity } from "./continuity.js";
import { weekFacts, type FactSource } from "./facts.js";
import type { Sharing } from "./paths.js";
import { CastName, type ChapterRecord } from "./record.js";
import { scriptureStatus, spiritQuote, summarize } from "./summary.js";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const nullable = z.string().max(2000).nullable();

export const ChapterRequest = z
  .object({
    version: z.literal(1),
    /** Derived from the chronicle's identity, never chosen (ruling 276). Real logs go to paid providers only (273). */
    source: z.enum(["test", "real"]),
    week: day,
    tone: ChapterTone,
    shared: z.object({ body: z.boolean(), soul: z.boolean() }).strict(),
    protagonist: z.object({ name: z.string().min(1).max(64), avatar: z.enum(["male", "female", "none"]) }).strict(),
    summary: z
      .object({
        realm: z.string(),
        level: z.string().nullable(),
        dead: z.boolean(),
        resting: z.enum(["vacation", "closed-door cultivation"]).nullable(),
        qiDeviation: z.boolean(),
        class: z.object({ name: z.string(), group: z.string() }).strict().nullable(),
        discipline: nullable,
        studied: z.array(z.string()),
        ownDiscipline: z.object({ name: z.string(), description: nullable }).strict().nullable(),
        openTribulations: z.array(z.object({ title: z.string(), criteria: z.string(), due: day.nullable(), failures: z.number(), status: z.string() }).strict()),
        openQuests: z.array(z.object({ name: z.string(), due: day }).strict()),
        conquered: z.array(z.object({ title: z.string(), realm: z.string(), completed: day }).strict()),
        wearing: z.array(z.string()),
        body: z
          .object({
            area: nullable,
            companion: z.string(),
            pose: z.string(),
            masteries: z.number(),
            skills: z.array(z.object({ name: z.string(), rank: z.string().nullable(), mastered: z.boolean() }).strict()),
            goldenScales: z.number(),
            wings: z.boolean(),
          })
          .strict()
          .optional(),
        soul: z
          .object({
            area: nullable,
            color: z.string(),
            demons: z.array(z.object({ name: z.string(), state: z.enum(["defeated", "weakened", "strong"]) }).strict()),
            practices: z.array(z.string()),
          })
          .strict()
          .optional(),
      })
      .strict(),
    scriptures: z.array(z.object({ title: z.string(), status: z.enum(["locked", "unlocked", "read"]) }).strict()),
    /** The title the spirit quotes this week, if it does (ruling 267). */
    spiritQuote: z.string().max(2000).nullable().default(null),
    continuity: z
      .object({
        state: z
          .object({
            introductions: z.array(z.object({ character: CastName, week: day }).strict()),
            relationships: z.array(z.object({ character: CastName, week: day, text: z.string() }).strict()),
            places: z.array(z.object({ name: z.string(), week: day, text: z.string() }).strict()),
            openThreads: z.array(z.object({ id: z.string(), week: day, text: z.string() }).strict()),
          })
          .strict(),
        recent: z.array(
          z
            .object({
              week: day,
              tone: ChapterTone,
              characters: z.array(z.object({ name: CastName, interaction: z.string() }).strict()),
              facts: z.array(z.string()),
              recommendations: z.array(z.object({ by: CastName.nullable(), text: z.string() }).strict()),
            })
            .strict(),
        ),
      })
      .strict(),
    facts: z.array(z.object({ ref: z.string().regex(/^f\d+$/), day, path: z.enum(["main", "body", "soul"]), text: z.string().max(12_000) }).strict()).max(2000),
  })
  .strict()
  .superRefine((r, ctx) => {
    // The filter's promise, checked again at both ends.
    for (const p of ["body", "soul"] as const) {
      if (r.shared[p]) continue;
      if (r.facts.some((f) => f.path === p) || r.summary[p] !== undefined) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${p} content without ${p} shared` });
    }
  });
export type ChapterRequest = z.infer<typeof ChapterRequest>;

export interface BuildInput {
  events: readonly GameEvent[];
  /** The local ISO week, a `periodKey("week")`. */
  week: number;
  tone: z.infer<typeof ChapterTone>;
  source: "test" | "real";
  /** This journey's saved records. */
  records?: readonly ChapterRecord[];
  /** The preview's override; otherwise the log's own toggles as they stand now. */
  sharing?: Sharing;
  rules?: RulesConfig;
}

export interface BuiltRequest {
  request: ChapterRequest;
  /** What each reference stands for: stays on the phone, for the ChapterWritten event. */
  sources: Record<string, FactSource>;
}

export function currentSharing(events: readonly GameEvent[]): Sharing {
  const last = events.filter((e) => e.type === "StorytellerSharingSet").sort((a, b) => a.at - b.at).at(-1);
  return last?.type === "StorytellerSharingSet" ? { body: last.body, soul: last.soul } : { body: false, soul: false };
}

/** The name and avatar as they stand now, not as the week ended. */
function protagonist(events: readonly GameEvent[]): ChapterRequest["protagonist"] {
  let given = "the cultivator";
  let dao: string | null = null;
  let avatar: "male" | "female" | "none" = "none";
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.type === "CultivatorCreated") given = e.name;
    if (e.type === "DaoNameSet") dao = e.name;
    if (e.type === "AvatarPicked") avatar = e.avatar;
  }
  return { name: dao ?? given, avatar };
}

export function buildRequest(input: BuildInput): BuiltRequest {
  const rules = input.rules ?? RULES_V1;
  const sharing = input.sharing ?? currentSharing(input.events);
  const monday = weekMonday(input.week);
  const { facts, sources, state } = weekFacts(input.events, input.week, sharing, rules);
  if (!state.created) throw new RangeError(`the journey hadn't begun by the week of ${monday}`);
  const request = ChapterRequest.parse({
    version: 1,
    source: input.source,
    week: monday,
    tone: input.tone,
    shared: { body: sharing.body, soul: sharing.soul },
    protagonist: protagonist(input.events),
    summary: summarize(state, sharing, rules),
    scriptures: scriptureStatus(state),
    spiritQuote: spiritQuote(state, input.week),
    continuity: continuity(input.records ?? [], sharing, monday),
    facts,
  });
  return { request, sources };
}
