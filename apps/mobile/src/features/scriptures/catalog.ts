/**
 * The scriptures this build can show: the finished texts, plus the
 * placeholders in development builds (ruling 278). A release build drops the
 * require and the texts with it, and the app hides what has no text.
 */
import { SCRIPTURES, type Scripture } from "@cultivation/rules";
import { TEXTS } from "./texts";
import type { ScriptureText } from "./types";

// An import statement would always bundle the placeholders; a require under __DEV__ is removed from release builds.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const FILLER: readonly ScriptureText[] = __DEV__ ? (require("./filler-texts") as typeof import("./filler-texts")).FILLER_TEXTS : [];

const BY_ID = new Map([...TEXTS, ...FILLER].map((x) => [x.id, x]));

export type ShownScripture = Scripture & ScriptureText;

/** In the order of the journey. */
export const SHOWN: readonly ShownScripture[] = SCRIPTURES.flatMap((x) => {
  const text = BY_ID.get(x.id);
  return text ? [{ ...x, ...text }] : [];
});
