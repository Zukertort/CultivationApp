/**
 * App state: the event log plus the cultivator state derived from it. New
 * events are checked by the rules engine before they are written, so the log
 * never holds an event the rules reject. Random outcomes an event earns are
 * rolled right after it by the temporary on-device roller (./roller).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import * as Crypto from "expo-crypto";
import { useSQLiteContext } from "expo-sqlite";
import { parseEvent, type GameEvent } from "@cultivation/schema";
import { RULES_V1, RuleViolation, advanceTo, applyEvent, initialState, replay, type CultivatorState } from "@cultivation/rules";
import { now as clockNow, onClockChange } from "./clock";
import { appendEvent, getUserId, loadEvents } from "./db";
import { rollPending } from "./roller";

/** An event as the UI builds it: the store adds id, userId and timestamp. */
export type EventInput = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, "id" | "userId" | "at"> : never) : never;

export type LogResult = { ok: true; before: CultivatorState; after: CultivatorState } | { ok: false; message: string };

interface Store {
  ready: boolean;
  /** State advanced to `now` (food decay, demon growth, midnight evaluations). */
  state: CultivatorState;
  now: number;
  events: readonly GameEvent[];
  log: (input: EventInput) => Promise<LogResult>;
}

const StoreContext = createContext<Store | null>(null);

const TICK_MS = 60_000;

/** Apply an event and then the rolls it earned; returns the new state and every event to write, in order. */
function withRolls(state: CultivatorState, first: GameEvent, userId: string): { state: CultivatorState; written: GameEvent[] } {
  let s = applyEvent(state, first, RULES_V1);
  const written = [first];
  // Rolled events earn nothing new, but loop a few times in case a future rule chains them.
  for (let pass = 0; pass < 3; pass++) {
    const rolls = rollPending(s);
    if (rolls.length === 0) break;
    for (const input of rolls) {
      const e = parseEvent({ ...input, id: Crypto.randomUUID(), userId, at: s.clock });
      s = applyEvent(s, e, RULES_V1);
      written.push(e);
    }
  }
  return { state: s, written };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState("");
  const [events, setEvents] = useState<GameEvent[]>([]);
  /** State as of the last event. */
  const [base, setBaseState] = useState<CultivatorState>(() => initialState(RULES_V1));
  // The latest state, read by log(): two logs in a row (a soul session's quest, then its completion) must chain,
  // not both start from the state of the last render.
  const baseRef = useRef(base);
  const setBase = useCallback((s: CultivatorState) => {
    baseRef.current = s;
    setBaseState(s);
  }, []);
  // Logs run one at a time, each on the state the previous one left.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [now, setNow] = useState(() => clockNow());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [id, log] = await Promise.all([getUserId(db), loadEvents(db)]);
      if (cancelled) return;
      let state = replay(log, RULES_V1);
      // Rolls still pending from an interrupted write (or an older build) are rolled now.
      const all = [...log];
      for (const input of state.created ? rollPending(state) : []) {
        const e = parseEvent({ ...input, id: Crypto.randomUUID(), userId: id, at: state.clock });
        state = applyEvent(state, e, RULES_V1);
        await appendEvent(db, e);
        all.push(e);
      }
      if (cancelled) return;
      setUserId(id);
      setEvents(all);
      setBase(state);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [db, setBase]);

  useEffect(() => {
    const t = setInterval(() => setNow(clockNow()), TICK_MS);
    // Dev time travel moves the clock between ticks.
    const off = onClockChange(() => setNow(clockNow()));
    // Timers pause in the background: catch up as soon as the app is back.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") setNow(clockNow());
    });
    return () => {
      clearInterval(t);
      off();
      sub.remove();
    };
  }, []);

  const state = useMemo(() => (base.created ? advanceTo(base, Math.max(now, base.clock), RULES_V1) : base), [base, now]);

  const logNow = async (input: EventInput): Promise<LogResult> => {
    const base = baseRef.current;
    // Events must not go back in time; a clock that moved backwards logs at the last event's time.
    const at = Math.max(clockNow(), base.clock);
    try {
      const event = parseEvent({ ...input, id: Crypto.randomUUID(), userId, at });
      const before = advanceTo(base, at, RULES_V1);
      const { state: after, written } = withRolls(base, event, userId);
      for (const e of written) await appendEvent(db, e);
      setEvents((prev) => [...prev, ...written]);
      setBase(after);
      setNow(clockNow());
      return { ok: true, before, after };
    } catch (e) {
      if (e instanceof RuleViolation) return { ok: false, message: e.message };
      // Schema errors (e.g. an empty name) and storage errors surface the same way.
      return { ok: false, message: e instanceof Error ? e.message : String(e) };
    }
  };

  const log = useCallback(
    (input: EventInput): Promise<LogResult> => {
      const run = queue.current.then(() => logNow(input));
      queue.current = run.catch(() => undefined);
      return run;
    },
    // logNow reads the latest state through baseRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, userId],
  );

  const value = useMemo(() => ({ ready, state, now, events, log }), [ready, state, now, events, log]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}
