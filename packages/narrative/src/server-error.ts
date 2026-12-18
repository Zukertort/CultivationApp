/**
 * Why the server had no chapter, as the caller sees it (rulings 279, 283,
 * 287, 290): a reason of our own and at most an upstream status, never
 * content. The preview tool, the dev card and the app read it here.
 */
export const FAILURE_REASONS = ["upstream_busy", "quota", "safety_block", "timeout", "bad_model", "other"] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];

const REASON_TEXT: Record<FailureReason, string> = {
  upstream_busy: "the LLM provider is overloaded or failing",
  quota: "the LLM provider's quota or rate limit is reached",
  safety_block: "the LLM provider's safety filter blocked it",
  timeout: "the LLM took too long",
  bad_model: "the LLM provider doesn't know the model set on the server",
  other: "the LLM provider refused or failed",
};

/**
 * The Workers CPU limit: Cloudflare kills the Worker before it can log
 * anything and answers itself, with error 1102. Its page is HTML, JSON or
 * plain text; only the code is looked for.
 */
export function isCpuLimit(status: number, body: string): boolean {
  return status >= 400 && /\b1102\b|worker exceeded resource limits/i.test(body);
}

export interface ServerFailure {
  kind: FailureReason | "cpu_limit" | "server";
  /** Worth asking again by itself: 503, 429 and the CPU limit (ruling 287). */
  retry: boolean;
  text: string;
}

const isReason = (x: unknown): x is FailureReason => (FAILURE_REASONS as readonly unknown[]).includes(x);

/** Reads a failed answer. Only codes the server defines are repeated; any other body is left out. */
export function serverFailure(status: number, body: string): ServerFailure {
  if (isCpuLimit(status, body)) return { kind: "cpu_limit", retry: true, text: `the server hit its CPU limit (${status})` };
  let out: { error?: unknown; reason?: unknown; upstream?: unknown } = {};
  try {
    out = (JSON.parse(body) ?? {}) as typeof out;
  } catch {
    // Not the server's own answer: the status says what there is to say.
  }
  if (isReason(out.reason)) {
    const upstream = typeof out.upstream === "number" || (typeof out.upstream === "string" && /^[A-Z_]{1,40}$/.test(out.upstream)) ? `, provider said ${out.upstream}` : "";
    return { kind: out.reason, retry: out.reason === "upstream_busy" || out.reason === "quota", text: `${REASON_TEXT[out.reason]} (${status} ${out.reason}${upstream})` };
  }
  const code = typeof out.error === "string" && /^[a-z_]{1,40}$/.test(out.error) ? ` ${out.error}` : "";
  return { kind: "server", retry: status === 503 || status === 429, text: `the server answered ${status}${code}` };
}
