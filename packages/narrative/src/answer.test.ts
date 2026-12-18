import { describe, expect, it } from "vitest";
import { periodKey } from "@cultivation/rules";
import { BODY, CANARY_TZ, SOUL, canaryLog } from "./canary.test-support.js";
import {
  CONTRACT, RECENT_RECORDS, RECORD_MARK, buildRequest, chapterFiles, checkAnswer, chronicleIdentity, continuity, holdsTerm, privateTerms, systemPrompt, weekPrompt,
  type ChapterRecord, type Sharing,
} from "./index.js";

const log = canaryLog();
const terms = privateTerms(log);
const week = periodKey("week", log[0]!.at, CANARY_TZ) + 1;
const MAIN_ONLY: Sharing = { body: false, soul: false };
const ALL: Sharing = { body: true, soul: true };
const request = (sharing: Sharing, records: ChapterRecord[] = []) => buildRequest({ events: log, week, tone: "heroic", source: "test", sharing, records }).request;

const prose = `# The Weight of the Scroll\n\n${"The cultivator crossed the courtyard while the lamps were still burning and did not look back at the gate. ".repeat(6)}`;
const answer = (record: object, chapter = prose) => `${chapter}\n\n${RECORD_MARK}\n${JSON.stringify(record)}`;
const codes = (r: ReturnType<typeof checkAnswer>) => (r.ok ? [] : r.problems.map((p) => p.code));
const main = { paths: ["main"], refs: [] as string[] };

const record = (w: string, x: Partial<ChapterRecord> = {}): ChapterRecord => ({
  version: 1, week: w, tone: "heroic", characters: [], facts: [], relationships: [], places: [], recommendations: [], threads: [], resolved: [], ...x,
});

describe("the answer check, before anything is saved", () => {
  it("accepts a clean answer, numbers its threads and drops the references", () => {
    const r = checkAnswer({ answer: answer({ characters: [{ name: "Jian Mo", introduced: true, interaction: "Crossed blades at dusk.", ...main, refs: ["f1"] }], threads: [{ text: "Who rang the bell?", ...main }], tells: ["f1", "f2"] }), request: request(MAIN_ONLY), terms });
    expect(r).toMatchObject({ ok: true, tells: ["f1", "f2"] });
    if (!r.ok) return;
    expect(r.record.threads).toEqual([{ id: "2026-11-09-1", text: "Who rang the bell?", paths: ["main"] }]);
    expect(r.record.characters[0]).toEqual({ name: "Jian Mo", introduced: true, interaction: "Crossed blades at dusk.", paths: ["main"] });
    expect(r.chapter.startsWith("# The Weight")).toBe(true);
  });

  it("accepts a fenced record, and refuses a missing, broken or unexpected one", () => {
    expect(checkAnswer({ answer: `${prose}\n${RECORD_MARK}\n\`\`\`json\n{}\n\`\`\``, request: request(MAIN_ONLY), terms }).ok).toBe(true);
    expect(codes(checkAnswer({ answer: prose, request: request(MAIN_ONLY), terms }))).toEqual(["no_record"]);
    expect(codes(checkAnswer({ answer: `${RECORD_MARK}\n{}`, request: request(MAIN_ONLY), terms }))).toEqual(["no_chapter"]);
    expect(codes(checkAnswer({ answer: `${prose}\n${RECORD_MARK}\n{"facts":`, request: request(MAIN_ONLY), terms }))).toEqual(["bad_record"]);
    expect(codes(checkAnswer({ answer: answer({ notes: "extra" }), request: request(MAIN_ONLY), terms }))).toEqual(["bad_record"]);
    expect(codes(checkAnswer({ answer: answer({ characters: [{ name: "Old Man Zhao", introduced: true, interaction: "x", ...main }] }), request: request(MAIN_ONLY), terms }))).toEqual(["bad_record"]);
  });

  it("refuses unshared paths and the cultivator's unshared words, naming the path and never the words", () => {
    const tagged = checkAnswer({ answer: answer({ facts: [{ text: "A shadow waits.", paths: ["soul"], refs: [] }] }), request: request(MAIN_ONLY), terms });
    expect(codes(tagged)).toEqual(["unshared_path"]);
    const leaked = checkAnswer({ answer: answer({}, `${prose}\nThe ${SOUL} demon one stirred.`), request: request(MAIN_ONLY), terms });
    expect(codes(leaked)).toEqual(["unshared_words"]);
    expect(JSON.stringify(leaked)).not.toContain(SOUL);
    expect(codes(checkAnswer({ answer: answer({ facts: [{ text: `The ${BODY} skill grew.`, ...main }] }), request: request(MAIN_ONLY), terms }))).toEqual(["unshared_words"]);
    expect(checkAnswer({ answer: answer({}, `${prose}\nThe ${SOUL} demon one stirred.`), request: request(ALL), terms }).ok).toBe(true);
  });

  it("refuses links, files, ids, references and second introductions", () => {
    const bad = (text: string) => codes(checkAnswer({ answer: answer({}, `${prose}\n${text}`), request: request(MAIN_ONLY), terms }));
    for (const t of ["See https://example.com/x", "file:///data/a", "proof.jpg", "3f2504e0-4f89-41d3-9a0c-0305e82c3301", "as told [f3]"]) expect(bad(t)).toContain("link_or_id");
    expect(codes(checkAnswer({ answer: answer({ tells: ["f9999"] }), request: request(MAIN_ONLY), terms }))).toEqual(["unknown_reference"]);
    const known = request(MAIN_ONLY, [record("2026-11-02", { characters: [{ name: "Jian Mo", introduced: true, interaction: "Met.", paths: ["soul"] }] })]);
    expect(codes(checkAnswer({ answer: answer({ characters: [{ name: "Jian Mo", introduced: true, interaction: "Met again.", ...main }] }), request: known, terms }))).toEqual(["introduced_twice"]);
  });

  it("reads a single word as a private name only when it is written as one", () => {
    expect(holdsTerm("He felt no fear. Fear is ordinary.", "Fear")).toBe(false);
    expect(holdsTerm("At the gate stood Fear, smiling.", "fear")).toBe(true);
    expect(holdsTerm('They called it "fear".', "Fear")).toBe(true);
    expect(holdsTerm("He spoke of FEAR of failing.", "fear of failing")).toBe(true);
    expect(holdsTerm("fearless", "fear")).toBe(false);
    expect(holdsTerm("one two three four five six", "zero one two three four five six seven")).toBe(true);
  });

  it("widens a tag by what the entry cites and names, so unsharing later hides it", () => {
    const r = request(ALL);
    const soulRef = r.facts.find((f) => f.path === "soul")!.ref;
    const checked = checkAnswer({ answer: answer({ facts: [{ text: "The struggle went on.", ...main, refs: [soulRef] }, { text: `The ${BODY} skill was praised.`, ...main }, { text: "Rain fell.", ...main }] }), request: r, terms });
    expect(checked.ok && checked.record.facts.map((f) => f.paths)).toEqual([["main", "soul"], ["main", "body"], ["main"]]);
  });
});

describe("continuity (rulings 264, 277)", () => {
  const monday = (i: number) => new Date(Date.UTC(2026, 0, 5) + i * 7 * 86_400_000).toISOString().slice(0, 10);

  it("never forgets an introduction, however old, nor an open thread", () => {
    const records = Array.from({ length: 60 }, (_, i) =>
      record(monday(i), i === 0 ? { characters: [{ name: "Lin Yue", introduced: true, interaction: "Met.", paths: ["main"] }], threads: [{ id: "t-old", text: "The unfinished song", paths: ["main"] }, { id: "t-done", text: "x", paths: ["main"] }] } : i === 5 ? { resolved: ["t-done"] } : {}),
    );
    const c = continuity(records, MAIN_ONLY);
    expect(c.recent).toHaveLength(RECENT_RECORDS);
    expect(c.state.introductions).toEqual([{ character: "Lin Yue", week: monday(0) }]);
    expect(c.state.openThreads.map((t) => t.id)).toEqual(["t-old"]);
  });

  it("leaves out unshared entries, falls back to the latest shared relationship, and still says who was introduced", () => {
    const records = [
      record(monday(0), { relationships: [{ character: "Wen Qing", text: "A curious teacher.", paths: ["main"] }] }),
      record(monday(1), {
        characters: [{ name: "Wen Qing", introduced: true, interaction: "Spoke of the demon.", paths: ["main", "soul"] }],
        relationships: [{ character: "Wen Qing", text: "Knows of the demon.", paths: ["soul"] }],
        places: [{ name: "The dojo", text: "x", paths: ["body"] }],
      }),
    ];
    const c = continuity(records, MAIN_ONLY);
    expect(JSON.stringify(c)).not.toContain("demon");
    expect(c.state.relationships.map((x) => x.text)).toEqual(["A curious teacher."]);
    expect(c.state.introductions).toEqual([{ character: "Wen Qing", week: monday(1) }]);
    expect(c.state.places).toEqual([]);
    expect(continuity(records, ALL).state.relationships[0]!.text).toBe("Knows of the demon.");
  });

  it("uses only records from before the week being told", () => {
    expect(continuity([record(monday(3)), record(monday(1))], ALL, monday(3)).recent.map((r) => r.week)).toEqual([monday(1)]);
  });
});

describe("the prompt", () => {
  it("puts what never changes first, and the week last", () => {
    const system = systemPrompt("BIBLE");
    expect(system.startsWith(CONTRACT)).toBe(true);
    expect(system).toBe(systemPrompt("BIBLE\n"));
    const p = weekPrompt(request(MAIN_ONLY));
    expect(p.indexOf("# Scriptures")).toBeLessThan(p.indexOf("# The week of"));
    expect(p.trimEnd().endsWith("then its record.")).toBe(true);
    expect(p).toContain("Locked (title only): ");
  });
});

describe("the chronicle's identity (ruling 276)", () => {
  it("separates journeys, and scenarios from the real log", () => {
    const logId = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    expect(chronicleIdentity({ database: "cultivation.db", logId, journey: 2 })).toEqual({ source: "real", dir: `chronicle/${logId}/journey-2/` });
    expect(chronicleIdentity({ database: "cultivation-scenario.db", logId: "full-climb", journey: 1 })).toEqual({ source: "test", dir: "chronicle-dev/full-climb/journey-1/" });
    // An unknown database is treated as real: it only goes to a paid provider.
    expect(chronicleIdentity({ database: "other.db", logId, journey: 1 }).source).toBe("real");
    expect(() => chronicleIdentity({ database: "cultivation.db", logId: "../x", journey: 1 })).toThrow();
    expect(chapterFiles("2026-11-02").record).toBe("2026-11-02.record.json");
  });
});
