/** The lore bible and its version: a SHA-256 of the text with line endings normalized (ruling 275). */
export interface Bible {
  text: string;
  hash: string;
}

export async function loadBible(raw: string): Promise<Bible> {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return { text, hash: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("") };
}
