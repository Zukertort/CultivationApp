import type { GameEvent } from "@cultivation/schema";

/** An event as the UI builds it: the store adds id, userId and timestamp. */
export type EventInput = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, "id" | "userId" | "at"> : never) : never;
