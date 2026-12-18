import { describe, expect, it } from "vitest";
import { isCpuLimit } from "./index.js";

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
