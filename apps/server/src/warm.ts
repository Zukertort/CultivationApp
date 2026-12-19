/** Runs a made-up request through the schema and the prompt, so a cold isolate's first real one finds them compiled. */
import { ChapterRequest, systemPrompt, weekPrompt } from "@cultivation/narrative";

const week = "2026-01-05";
const entry = { week, text: "x" };

export const SAMPLE: ChapterRequest = {
  version: 1,
  source: "test",
  week,
  tone: "heroic",
  shared: { body: true, soul: true },
  protagonist: { name: "x", avatar: "none" },
  summary: {
    realm: "x", level: "x", dead: false, resting: null, qiDeviation: false, class: { name: "x", group: "x" }, discipline: "x", studied: ["x"],
    ownDiscipline: { name: "x", description: "x" },
    openTribulations: [{ title: "x", criteria: "x", due: week, failures: 0, status: "open" }],
    openQuests: [{ name: "x", due: week }],
    conquered: [{ title: "x", realm: "x", completed: week }],
    wearing: ["x"],
    body: { area: "x", companion: "x", pose: "x", masteries: 0, skills: [{ name: "x", rank: "x", mastered: false }], goldenScales: 0, wings: false },
    soul: { area: "x", color: "x", demons: [{ name: "x", state: "strong" }], practices: ["x"] },
  },
  scriptures: [{ title: "x", status: "read" }],
  spiritQuote: "t",
  continuity: {
    state: { introductions: [{ character: "Shen Mu", week }], relationships: [{ character: "Shen Mu", ...entry }], places: [{ name: "x", ...entry }], openThreads: [{ id: "x", ...entry }] },
    recent: [{ week, tone: "heroic", characters: [{ name: "Shen Mu", interaction: "x" }], facts: ["x"], recommendations: [{ by: null, text: "x" }] }],
  },
  facts: [{ ref: "f1", day: week, path: "main", text: "x" }],
};

export function warmUp(bible: string): void {
  const body = JSON.stringify(SAMPLE);
  for (let i = 0; i < 20; i++) weekPrompt(ChapterRequest.parse(JSON.parse(body)));
  new TextEncoder().encode(JSON.stringify({ system: systemPrompt(bible) }));
}
