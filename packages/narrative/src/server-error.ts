/**
 * The Workers CPU limit, seen from the caller (rulings 279, 283): Cloudflare
 * kills the Worker before it can log anything and answers itself, with error
 * 1102. Its page is HTML, JSON or plain text; only the code is looked for.
 */
export function isCpuLimit(status: number, body: string): boolean {
  return status >= 400 && /\b1102\b|worker exceeded resource limits/i.test(body);
}
