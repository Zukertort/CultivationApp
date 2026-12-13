/**
 * Soul sessions (Roadmap part 5): a session logged as a soul quest hitting
 * every chosen demon, defeated ones included (ruling 14, rulings 183-184),
 * the daily roll cap it runs into (ruling 11), and the new-demon prompt.
 */
import { describe, expect, it } from "vitest";
import { OATH_TEXT, type GameEvent } from "@cultivation/schema";
import { DAY, RULES_V1, advanceTo, applyEvent, localDay, newDemonPrompt, pendingSoulRolls, soulRollsLeft, type CultivatorState } from "./index.js";
import { strictReplay as replay } from "./test-support.js";

const T0 = Date.UTC(2026, 10, 2, 3);
const H = 60 * 60 * 1000;
let seq = 0;
const ev = <T extends GameEvent["type"]>(type: T, at: number, rest: Omit<Extract<GameEvent, { type: T }>, "id" | "userId" | "at" | "type">) =>
  ({ id: `ss${++seq}`, userId: "u1", at, type, ...rest }) as unknown as GameEvent;
const created = ev("CultivatorCreated", T0, { name: "Ricardo", tzOffsetMinutes: -180, oath: OATH_TEXT });
const demon = (id: string, at: number) => ev("HeartDemonCreated", at, { demonId: id, name: id, positiveTasks: [{ taskId: `${id}+`, name: "fight" }], negativeTasks: [] });
const apply = (s: CultivatorState, ...events: GameEvent[]) => events.reduce((acc, e) => applyEvent(acc, e), s);
const day = (s: CultivatorState, at: number) => localDay(at, s.tzOffsetMinutes);

/** Seven demons, one a week (ruling 4), all at 50%. */
function seven(): CultivatorState {
  return replay([created, ...Array.from({ length: 7 }, (_, i) => demon(`d${i}`, T0 + i * 7 * DAY + H))]);
}

describe("a soul session as a quest (Roadmap part 5)", () => {
  it("hits every linked demon once, and rolls at most 3 a day across sessions", () => {
    const at = T0 + 50 * DAY + 10 * H;
    // Advanced first: the midnights before `at` judge the color again.
    let s = advanceTo(seven(), at - 1);
    s = { ...s, soul: { ...s.soul, color: "green" } };
    expect(soulRollsLeft(s.soul, day(s, at), RULES_V1)).toBe(3);
    const ids = Object.keys(s.soul.demons);
    s = apply(s, ev("SoulQuestDefined", at, { questId: "q1", name: "Session", demonIds: ids }));
    const before = Object.fromEntries(ids.map((id) => [id, s.soul.demons[id]!.hp]));
    s = apply(s, ev("SoulQuestCompleted", at + 1, { questId: "q1" }));
    for (const id of ids) expect(before[id]! - s.soul.demons[id]!.hp).toBeCloseTo(RULES_V1.soul.positiveDamage, 3);
    expect(pendingSoulRolls(s.soul).reduce((n, p) => n + p.count, 0)).toBe(3);
    expect(soulRollsLeft(s.soul, day(s, at), RULES_V1)).toBe(0);
    // The next day the cap is back.
    expect(soulRollsLeft(s.soul, day(s, at + DAY), RULES_V1)).toBe(3);
  });

  it("rolls nothing for positive practice at White (ruling 9)", () => {
    const s = replay([created, demon("a", T0 + H)]);
    expect(s.soul.color).toBe("white");
    expect(soulRollsLeft(s.soul, day(s, T0 + 2 * H), RULES_V1)).toBe(0);
  });
});

describe("the new-demon prompt", () => {
  it("shows only when every demon is defeated, with the next allowed day", () => {
    const s = replay([created, demon("a", T0 + H)]);
    expect(newDemonPrompt(s.soul, T0 + 2 * H, RULES_V1)).toBeNull();
    expect(newDemonPrompt(replay([created]).soul, T0 + 2 * H, RULES_V1)).toBeNull();
    const beaten = apply(s, ...Array.from({ length: 10 }, (_, i) => ev("SoulTaskLogged", T0 + 2 * H + i * 60_000, { taskId: "a+" })));
    expect(beaten.soul.demons.a!.defeated).toBe(true);
    expect(newDemonPrompt(beaten.soul, T0 + 3 * H, RULES_V1)).toEqual({ demons: 1, nextAllowedAt: T0 + H + 7 * DAY });
    expect(newDemonPrompt(beaten.soul, T0 + H + 7 * DAY, RULES_V1)).toEqual({ demons: 1, nextAllowedAt: null });
  });
});

describe("soul activities (ruling 249)", () => {
  const meditation = ev("SoulActivityDefined", T0 + 45 * DAY, { activityId: "med", name: "Meditation", description: "20 minutes, morning" });

  it("counts sessions per activity and remembers the demons its last session hit, with no change to damage", () => {
    let s = apply(seven(), meditation);
    const plain = apply(s, ev("SoulQuestDefined", T0 + 50 * DAY, { questId: "q", name: "Session", demonIds: ["d0", "d1"] }), ev("SoulQuestCompleted", T0 + 50 * DAY + 1, { questId: "q" }));
    s = apply(s, ev("SoulQuestDefined", T0 + 50 * DAY, { questId: "q", name: "Session", demonIds: ["d0", "d1"] }), ev("SoulQuestCompleted", T0 + 50 * DAY + 1, { questId: "q", activityId: "med" }));
    expect(s.soul.demons.d0!.hp).toBe(plain.soul.demons.d0!.hp);
    expect(s.soul.activities.med).toMatchObject({ sessions: 1, lastDemonIds: ["d0", "d1"] });
    s = apply(s, ev("SoulTaskLogged", T0 + 51 * DAY, { taskId: "d2+", activityId: "med" }));
    expect(s.soul.activities.med).toMatchObject({ sessions: 2, lastDemonIds: ["d2"] });
  });

  it("refuses an archived or unknown activity and a duplicate name, and restores", () => {
    let s = apply(seven(), meditation, ev("SoulActivityArchived", T0 + 46 * DAY, { activityId: "med", archived: true }));
    const code = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return (e as { code?: string }).code;
      }
      return undefined;
    };
    expect(code(() => apply(s, ev("SoulTaskLogged", T0 + 50 * DAY, { taskId: "d0+", activityId: "med" })))).toBe("activity_archived");
    expect(code(() => apply(s, ev("SoulTaskLogged", T0 + 50 * DAY, { taskId: "d0+", activityId: "nope" })))).toBe("unknown_activity");
    s = apply(s, ev("SoulActivityArchived", T0 + 51 * DAY, { activityId: "med", archived: false }));
    expect(code(() => apply(s, ev("SoulActivityDefined", T0 + 52 * DAY, { activityId: "m2", name: "meditation" })))).toBe("activity_name_in_use");
    expect(s.soul.activities.med!.name).toBe("Meditation");
  });
});
