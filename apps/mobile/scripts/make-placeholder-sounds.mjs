// Writes the placeholder sounds (MVP item 11): short synthesized tones, one per
// sound id, as 16-bit mono WAV in the repo's assets/sounds/ (CC BY-NC, with the art). Original and generated, so
// they carry no license questions; the real sounds replace the files later
// (same names), with no code change.
//
//   node scripts/make-placeholder-sounds.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 22050;
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "sounds");
mkdirSync(out, { recursive: true });

/** Notes as [frequency Hz, start s, length s]; a soft sine with a quick attack and decay. */
const SOUNDS = {
  tap: [[880, 0, 0.05]],
  complete: [[660, 0, 0.09], [990, 0.08, 0.14]],
  reward: [[784, 0, 0.08], [988, 0.07, 0.08], [1319, 0.14, 0.18]],
  loss: [[330, 0, 0.18], [262, 0.15, 0.3]],
  level_up: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.3]],
  breakthrough: [[392, 0, 0.25], [523, 0.2, 0.25], [659, 0.4, 0.25], [1047, 0.6, 0.7]],
  tier_change: [[440, 0, 0.1], [660, 0.09, 0.2]],
  color_change: [[587, 0, 0.4], [880, 0.15, 0.6]],
  spin: [[700, 0, 0.04], [760, 0.06, 0.04], [820, 0.12, 0.04], [880, 0.18, 0.04], [940, 0.24, 0.12]],
  legendary: [[659, 0, 0.15], [831, 0.12, 0.15], [988, 0.24, 0.15], [1319, 0.36, 0.6]],
  warning: [[494, 0, 0.12], [494, 0.18, 0.12]],
};

function wav(notes) {
  const end = Math.max(...notes.map(([, s, l]) => s + l)) + 0.05;
  const n = Math.round(end * RATE);
  const data = new Float32Array(n);
  for (const [f, start, len] of notes) {
    const a = Math.round(start * RATE);
    const m = Math.round(len * RATE);
    for (let i = 0; i < m && a + i < n; i++) {
      const t = i / RATE;
      const env = Math.min(1, t / 0.01) * Math.exp((-3 * i) / m);
      data[a + i] += 0.35 * env * Math.sin(2 * Math.PI * f * t);
    }
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), 44 + i * 2);
  return buf;
}

for (const [id, notes] of Object.entries(SOUNDS)) writeFileSync(join(out, `${id}.wav`), wav(notes));
console.log(`wrote ${Object.keys(SOUNDS).length} placeholder sounds to ${out}`);
