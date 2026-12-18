import { describe, expect, it } from "vitest";
import manifest from "../../../assets/lore/scriptures/manifest.json";
import { OATH_TEXT, REPENT_OATH, TRIBULATION_OATH, type GameEvent } from "@cultivation/schema";
import { DAY, RULES_V1, RuleViolation, SCRIPTURES, applyEvent, fragmentPrice, type CultivatorState } from "./index.js";
import { OVERRIDE_DISCIPLINES, strictReplay as replay } from "./test-support.js";

const T0 = Date.UTC(2026, 10, 2, 3);
const H = 60 * 60 * 1000;
let seq = 0;
const ev = <T extends GameEvent["type"]>(type: T, at: number, rest: Omit<Extract<GameEvent, { type: T }>, "id" | "userId" | "at" | "type">) =>
  ({ id: `s${++seq}`, userId: "u1", at, type, ...rest }) as unknown as GameEvent;

const created = ev("CultivatorCreated", T0, { name: "Ricardo", tzOffsetMinutes: -180, oath: OATH_TEXT });
const toFoundation = [
  created,
  ev("InterviewAnswered", T0, { interests: { main: "Math", body: "BJJ", soul: "Calm" } }),
  ...(["main", "body", "soul"] as const).map((path) => ev("AreaDecided", T0 + H, { path, choice: path })),
  ev("AreasLocked", T0 + H, {}),
];
const overrides = (n: number) => Array.from({ length: n }, (_, i) => ev("RealmOverride", T0 + i + 1, { class: "monk", ...OVERRIDE_DISCIPLINES }));
const declare = (id: string, at: number) => ev("TribulationDeclared", at, { tribulationId: id, title: id, criteria: id, deadline: at + 30 * DAY });
const claim = (id: string, at: number, evidence: boolean) =>
  ev("TribulationClaimed", at, { tribulationId: id, oath: TRIBULATION_OATH, llmReview: "skipped", ...(evidence ? { evidence: [{ kind: "link" as const, ref: "https://example.com" }] } : {}) });
const unlocked = (s: CultivatorState) => Object.keys(s.scriptures.unlocked);
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof RuleViolation) return e.code;
    throw e;
  }
  return undefined;
};
const rich = (s: CultivatorState, gold = 1000): CultivatorState => ({ ...s, gold });

describe("scriptures (rulings 268, 278)", () => {
  it("has 19 canonical scriptures and 5 fragments, every fragment priced and dearer in later realms", () => {
    expect(SCRIPTURES.filter((x) => x.kind === "canonical")).toHaveLength(19);
    const prices = SCRIPTURES.filter((x) => x.kind === "fragment").map((x) => fragmentPrice(x.id));
    expect(prices).toHaveLength(5);
    expect(prices).not.toContain(null);
    expect([...prices].sort((a, b) => a! - b!)).toEqual(prices);
    expect(Object.keys(RULES_V1.scriptures.fragmentGold)).toHaveLength(5);
  });

  it("matches the manifest of texts", () => {
    const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
    expect([...SCRIPTURES].sort(byId)).toEqual(
      manifest.scriptures.map((x) => ({ id: x.id, kind: x.kind, realm: x.realm, ...(x.unlock ? { moment: x.unlock.moment } : {}) })).sort(byId),
    );
  });

  it("unlocks the vow, a real breakthrough and the first completed tribulation, dated when they happened", () => {
    expect(unlocked(replay([created]))).toEqual(["the-vow"]);
    const s = replay([...toFoundation, declare("t", T0 + 2 * H)]);
    expect(s.scriptures.unlocked).toEqual({ "the-vow": T0, "breaking-foundation": T0 + H });
    const at = T0 + 2 * DAY;
    expect(applyEvent(s, claim("t", at, true)).scriptures.unlocked["foundation-tribulation"]).toBe(at);
  });

  it("waits for the completion: a claim awaiting its Qi unlocks nothing", () => {
    const s = replay([...toFoundation, declare("t", T0 + 2 * H), claim("t", T0 + DAY, false)]);
    expect(unlocked(s)).not.toContain("foundation-tribulation");
    const done = applyEvent({ ...s, qi: 1000 }, ev("TribulationCompleted", T0 + DAY, { tribulationId: "t" }));
    expect(unlocked(done)).toContain("foundation-tribulation");
  });

  it("overrides unlock nothing", () => {
    expect(unlocked(replay([created, ...overrides(13)]))).toEqual(["the-vow"]);
  });

  it("a repent never takes one back, nor does deleting the pass as faked", () => {
    const base = replay([...toFoundation, declare("t", T0 + 2 * H), claim("t", T0 + DAY, true)]);
    expect(unlocked(applyEvent(base, ev("TribulationDeleted", T0 + 2 * DAY, { tribulationId: "t" })))).toContain("foundation-tribulation");
    const nascent = { ...replay([created, ...overrides(12)]) };
    nascent.scriptures.unlocked["breaking-nascent-soul"] = T0;
    expect(unlocked(applyEvent(nascent, ev("Repented", T0 + DAY, { oath: REPENT_OATH, faked: [] })))).toContain("breaking-nascent-soul");
  });

  it("sells a fragment once, in any realm, for the story only", () => {
    const s = rich(replay([created]));
    const buy = (at: number) => ev("ScriptureBought", at, { scriptureId: "the-nameless-immortal" });
    const after = applyEvent(s, buy(T0));
    expect(after.gold).toBe(1000 - fragmentPrice("the-nameless-immortal")!);
    expect({ ...after, gold: 0, scriptures: null }).toEqual({ ...s, gold: 0, scriptures: null });
    expect(code(() => applyEvent(after, buy(T0)))).toBe("already_owned");
    expect(code(() => applyEvent(rich(s, 1), buy(T0)))).toBe("insufficient_gold");
    expect(code(() => applyEvent(s, ev("ScriptureBought", T0, { scriptureId: "breaking-immortal" })))).toBe("not_for_sale");
    expect(code(() => applyEvent(s, ev("ScriptureBought", T0, { scriptureId: "constructor" })))).toBe("not_for_sale");
  });

  it("sells nothing while dead, but what is owned can be read", () => {
    const s = rich(replay([created]));
    const dead = { ...s, progress: { ...s.progress, diedAt: T0 } };
    expect(code(() => applyEvent(dead, ev("ScriptureBought", T0, { scriptureId: "the-first-oath" })))).toBe("dead");
    expect(applyEvent(dead, ev("ScriptureRead", T0, { scriptureId: "the-vow" })).scriptures.read["the-vow"]).toBe(T0);
  });

  it("records the first reading only, of unlocked scriptures", () => {
    const s = applyEvent(replay([created]), ev("ScriptureRead", T0, { scriptureId: "the-vow" }));
    expect(code(() => applyEvent(s, ev("ScriptureRead", T0, { scriptureId: "the-vow" })))).toBe("already_read");
    expect(code(() => applyEvent(s, ev("ScriptureRead", T0, { scriptureId: "the-first-oath" })))).toBe("scripture_locked");
  });
});
