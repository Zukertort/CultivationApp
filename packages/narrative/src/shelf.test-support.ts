import type { ShelfFiles } from "./shelf.js";

/** A folder in memory; `failAfter` writes, the app "dies". */
export function memoryFiles(failAfter = Infinity): ShelfFiles & { all: Map<string, string> } {
  const all = new Map<string, string>();
  let left = failAfter;
  return {
    all,
    list: () => [...all.keys()],
    read: (n) => all.get(n) ?? null,
    write: (n, t) => {
      if (left-- <= 0) throw new Error("the app died");
      all.set(n, t);
    },
  };
}
