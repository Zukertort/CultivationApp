import { SCENARIOS } from "@cultivation/scenarios"; import { buildRequest, serverFailure, checkAnswer } from "@cultivation/narrative"; import { periodKey } from "@cultivation/rules";
const log = SCENARIOS.find((x) => x.id === "soul-golden")!.build({ today: Date.UTC(2026, 11, 14, 3), tzOffsetMinutes: -180, userId: "u" });
const { request } = buildRequest({ events: log, week: periodKey("week", log.at(-1)!.at, -180), tone: "heroic", source: "test", sharing: { body: true, soul: true } });
await Promise.all(Array.from({ length: 6 }, async (_, i) => { await new Promise((r) => setTimeout(r, i * 15000)); const t = Date.now();
  const r = await fetch("https://cultivation-test.cultivation-server.workers.dev/v1/chapter", { method: "POST", headers: { authorization: `Bearer ${process.env.SERVER_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(request) });
  const b = await r.text(); const s = Math.round((Date.now() - t) / 1000);
  if (!r.ok) return console.log(i, `${s}s`, serverFailure(r.status, b).text);
  const c = checkAnswer({ answer: JSON.parse(b).answer, request, terms: [] }); console.log(i, `${s}s`, "chapter, phone check:", c.ok ? "ok" : c.problems.map((p) => p.code).join()); }));
