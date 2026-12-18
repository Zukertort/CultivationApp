import { describe, expect, it } from "vitest";
import { isCpuLimit, serverFailure } from "./index.js";

describe("the CPU limit seen from the caller", () => {
  it("is Cloudflare's error 1102 in any of its forms, and nothing the server says itself", () => {
    expect(isCpuLimit(503, "error code: 1102")).toBe(true);
    expect(isCpuLimit(503, '{"error_code":1102,"status":503}')).toBe(true);
    expect(isCpuLimit(503, "<title>Worker exceeded resource limits | x</title>")).toBe(true);
    expect(isCpuLimit(503, '{"error":"llm_busy"}')).toBe(false);
    expect(isCpuLimit(503, "error code: 1105")).toBe(false);
    expect(isCpuLimit(200, '{"answer":"He counted 1102 steps."}')).toBe(false);
  });
});

describe("why there is no chapter (ruling 290)", () => {
  it("says the reason and retries only what may pass by itself", () => {
    const of = (status: number, body: object | string) => serverFailure(status, typeof body === "string" ? body : JSON.stringify(body));
    expect(of(503, { error: "llm_failed", reason: "upstream_busy", upstream: 500 })).toEqual({ kind: "upstream_busy", retry: true, text: "the LLM provider is overloaded or failing (503 upstream_busy, provider said 500)" });
    expect(of(429, { error: "llm_failed", reason: "quota", upstream: 429 })).toMatchObject({ kind: "quota", retry: true });
    for (const reason of ["timeout", "safety_block", "bad_model", "other"]) expect(of(502, { error: "llm_failed", reason })).toMatchObject({ kind: reason, retry: false });
    expect(of(503, "error code: 1102")).toMatchObject({ kind: "cpu_limit", retry: true });
    expect(of(401, { error: "unauthorized" })).toEqual({ kind: "server", retry: false, text: "the server answered 401 unauthorized" });
  });

  it("repeats nothing it doesn't know", () => {
    for (const body of ["<html>secret", "null", '{"error":"Secret words"}', '{"error":"llm_failed","reason":"other","upstream":"secret words"}']) expect(serverFailure(502, body).text).not.toMatch(/secret/i);
  });
});
