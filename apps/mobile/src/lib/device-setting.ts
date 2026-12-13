/**
 * A small device setting kept in the meta table (a view choice, never a game fact): read once on mount, written on
 * every change. Until the read returns, the default shows.
 */
import { useCallback, useEffect, useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { getMeta, setMeta, settle } from "./db";

export function useDeviceSetting<T>(key: string, fallback: T, parse: (raw: string) => T | null = (raw) => JSON.parse(raw) as T): [T, (v: T) => void] {
  const db = useSQLiteContext();
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    let live = true;
    settle(
      getMeta(db, key).then((raw) => {
        if (!live || raw === null) return;
        try {
          const v = parse(raw);
          if (v !== null) setValue(v);
        } catch {
          // A value from an older build: keep the default.
        }
      }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      settle(setMeta(db, key, JSON.stringify(v)));
    },
    [db, key],
  );
  return [value, set];
}
