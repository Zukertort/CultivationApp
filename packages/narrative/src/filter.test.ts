import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GameEvent, type GameEventType } from "@cultivation/schema";
import { SCRIPTURES, periodKey } from "@cultivation/rules";
import { SCENARIOS } from "@cultivation/scenarios";
import { BODY, CANARY_TZ, ID, LINK, MAIN, SOUL, canaryLog, lionLog } from "./canary.test-support.js";
import { CAST, ChapterRequest, allWeekFacts, buildRequest, currentSharing, findUnshared, privateTerms, scriptureTitle, weekFacts, weekPrompt, type Path, type Sharing } from "./index.js";

const SHARINGS: Sharing[] = [false, true].flatMap((body) => [false, true].map((soul) => ({ body, soul })));
const weeksOf = (events: readonly GameEvent[], tz = CANARY_TZ) => [...new Set(events.map((e) => periodKey("week", e.at, tz)))];
const canary = canaryLog();
const lion = lionLog();
const scenario = (id: string) => SCENARIOS.find((x) => x.id === id)!.build({ today: Date.UTC(2026, 11, 14, 3), tzOffsetMinutes: CANARY_TZ, userId: `${ID}-user` });
const name = (s: Sharing) => `body ${s.body ? "on" : "off"}, soul ${s.soul ? "on" : "off"}`;

describe("the privacy filter (rulings 262, 265)", () => {
  it.each(SHARINGS.map((s) => [name(s), s] as const))("with %s, nothing from an unshared path leaves the phone", (_, sharing) => {
    const seen = { [MAIN]: 0, [BODY]: 0, [SOUL]: 0 };
    for (const week of weeksOf(canary)) {
      const { request } = buildRequest({ events: canary, week, tone: "heroic", source: "test", sharing });
      const sent = JSON.stringify(request) + weekPrompt(request);
      for (const m of [MAIN, BODY, SOUL] as const) seen[m] += sent.split(m).length - 1;
      expect(sent).not.toContain(ID);
      expect(sent).not.toContain(LINK);
      for (const f of request.facts) expect(f.path === "main" || sharing[f.path]).toBe(true);
    }
    expect(seen[MAIN]).toBeGreaterThan(50);
    expect(seen[BODY] > 0).toBe(sharing.body);
    expect(seen[SOUL] > 0).toBe(sharing.soul);
  });

  it("tags each kind of event with its path, every type accounted for", () => {
    const told = new Map<GameEventType, Set<Path>>();
    const present = new Set<GameEventType>();
    for (const log of [canary, lion, scenario("spirit-realm"), scenario("legendary-repent")]) {
      const type = new Map(log.map((e) => [e.id, e.type]));
      for (const e of log) present.add(e.type);
      for (const week of weeksOf(log)) {
        const { facts, sources } = allWeekFacts(log, week);
        for (const f of facts) {
          const id = sources[f.ref]!.eventId;
          if (id !== null) told.set(type.get(id)!, (told.get(type.get(id)!) ?? new Set()).add(f.path));
        }
      }
    }
    const all = GameEvent.options.map((o) => ("shape" in o ? o.shape.type.value : "?") as GameEventType);
    expect(all.filter((t) => !present.has(t))).toEqual([]);
    const silent = ["DailyReminderSet", "QuietHoursSet", "StorytellerSharingSet", "DaoNameSet", "AvatarPicked", "ChapterWritten", "MainTaskTimeSet", "MainTaskWeekdaySet"];
    expect(all.filter((t) => !told.has(t) && !silent.includes(t))).toEqual([]);
    // What belongs to Body or Soul alone never tells anything on Main.
    const only = (path: Path) => all.filter((t) => told.has(t) && [...told.get(t)!].every((p) => p === path));
    expect(only("body")).toEqual(expect.arrayContaining(["BodyActivityDefined", "BodyActivityLogged", "SkillDefined", "SkillRankAchieved", "CompanionPetted", "RouletteSpun"]));
    expect(only("soul")).toEqual(
      expect.arrayContaining(["HeartDemonCreated", "HeartDemonRenamed", "HeartDemonDeleted", "SoulActivityDefined", "SoulActivityArchived", "SoulTaskLogged", "SoulQuestDefined", "SoulQuestCompleted", "SoulDropRolled"]),
    );
  });

  it("has the spirit quote a Nascent Soul tribulation in the week Spirit Realm is entered, and only then (ruling 267)", () => {
    const log = scenario("spirit-realm");
    const sharing = { body: false, soul: false };
    const built = weeksOf(log).map((week) => buildRequest({ events: log, week, tone: "heroic", source: "test", sharing }).request);
    const quoting = built.filter((r) => r.spiritQuote !== null);
    expect(quoting).toHaveLength(1);
    const r = quoting[0]!;
    expect(r.summary.realm).toBe("Spirit Realm");
    expect(r.summary.conquered.find((t) => t.title === r.spiritQuote)?.realm).toBe("Nascent Soul");
    expect(weekPrompt(r)).toContain(`"${r.spiritQuote}"`);
    expect(built.filter((x) => weekPrompt(x).includes("# The spirit's words"))).toHaveLength(1);
  });

  it("tells a cross-tagged task as a Main event only, its description with Soul", () => {
    const week = periodKey("week", canary[0]!.at, CANARY_TZ);
    const main = weekFacts(canary, week, { body: false, soul: false }).facts.map((f) => f.text).join("\n");
    expect(main).toContain(`Completed the hard task "${MAIN} crossed"`);
    expect(main).not.toMatch(/routine|demon|soul|companion|wearable/i);
  });

  it("renumbers the references, so gaps don't show what was held back", () => {
    for (const week of weeksOf(canary)) {
      const { facts, sources } = weekFacts(canary, week, { body: false, soul: false });
      expect(facts.map((f) => f.ref)).toEqual(facts.map((_, i) => `f${i + 1}`));
      expect(Object.keys(sources)).toEqual(facts.map((f) => f.ref));
    }
  });

  it("loses nothing at a week's edge: every failure and step is told exactly once", () => {
    const weeks = weeksOf(canary);
    const texts: string[] = [];
    for (let w = weeks[0]!; w <= weeks.at(-1)!; w++) texts.push(...allWeekFacts(canary, w).facts.map((f) => f.text));
    expect(texts.filter((t) => t.startsWith("Failed the tribulation"))).toHaveLength(1);
    expect(texts.filter((t) => t.startsWith("Broke through"))).toHaveLength(1);
  });

  it("marks overrides as overrides, never as a breakthrough", () => {
    const texts = weeksOf(canary).flatMap((w) => allWeekFacts(canary, w).facts.map((f) => f.text));
    expect(texts.filter((t) => t.includes("administrative override, not an achievement")).length).toBe(canary.filter((e) => e.type === "RealmOverride").length);
    expect(texts.some((t) => /Broke through to the (Golden Core|Nascent Soul|Spirit Realm)/.test(t))).toBe(false);
  });

  it("tells no Qi or gold amount", () => {
    for (const log of [canary, lion]) for (const w of weeksOf(log)) for (const f of allWeekFacts(log, w).facts) expect(f.text).not.toMatch(/\d\s*(Qi|gold)\b/i);
  });

  it("follows the log's own toggles, and starts with Main alone", () => {
    expect(currentSharing([])).toEqual({ body: false, soul: false });
    const on = { ...canary.find((e) => e.type === "StorytellerSharingSet")!, at: canary.at(-1)!.at, body: true } as GameEvent;
    const { request } = buildRequest({ events: [...canary, on], week: weeksOf(canary)[0]!, tone: "heroic", source: "test" });
    expect(request.shared).toEqual({ body: true, soul: false });
    expect(request.protagonist).toEqual({ name: "Silent Crane", avatar: "male" });
  });

  it("refuses a request with a field nobody reviewed, or private content without its toggle", () => {
    const { request } = buildRequest({ events: canary, week: weeksOf(canary)[0]!, tone: "heroic", source: "test", sharing: { body: true, soul: true } });
    expect(ChapterRequest.safeParse(request).success).toBe(true);
    expect(ChapterRequest.safeParse({ ...request, userId: "u1" }).success).toBe(false);
    expect(ChapterRequest.safeParse({ ...request, shared: { body: true, soul: false } }).success).toBe(false);
  });
});

describe("the dev scenarios' logs", () => {
  const ids = ["foundation-ready", "core-mid", "body-lion", "soul-golden", "dead", "legendary-repent", "deviation", "resting", "full-ascent"];
  it.each(ids)("%s: its latest weeks hold no unshared words with Main alone", (id) => {
    const log = scenario(id);
    const terms = privateTerms(log);
    const sharing = { body: false, soul: false };
    let facts = 0;
    for (const week of weeksOf(log).slice(-3)) {
      const { request } = buildRequest({ events: log, week, tone: "pep_talk", source: "test", sharing });
      facts += request.facts.length;
      // Facts quote Main's own words; what those hold isn't a leak.
      const own = log.flatMap((e) => ("name" in e && e.type.startsWith("Main") ? [String(e.name)] : [])).join("\n");
      expect(findUnshared(JSON.stringify({ ...request, scriptures: [] }), terms, sharing, own)).toEqual([]);
    }
    expect(facts).toBeGreaterThan(0);
  });
});

describe("the lists copied from the lore", () => {
  it("the cast is the bible's", () => {
    const bible = readFileSync(new URL("../../../assets/lore/lore-bible.md", import.meta.url), "utf8");
    expect([...bible.matchAll(/^#### ([^—\n]+) — /gm)].map((m) => m[1]!.trim()).filter((n) => (CAST as readonly string[]).includes(n))).toEqual([...CAST]);
    const inhabitants = bible.slice(bible.indexOf("## Inhabitants"), bible.indexOf("### Introductions"));
    expect([...inhabitants.matchAll(/^#### /gm)]).toHaveLength(CAST.length);
  });

  it("scripture titles are the manifest's", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../../assets/lore/scriptures/manifest.json", import.meta.url), "utf8")) as { scriptures: { id: string; title: string }[] };
    for (const x of manifest.scriptures) expect(scriptureTitle(x.id)).toBe(x.title);
    expect(manifest.scriptures).toHaveLength(SCRIPTURES.length);
  });
});
