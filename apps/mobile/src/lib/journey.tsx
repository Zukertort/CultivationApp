/**
 * The open journey: which database the app is on, whether it is the real
 * log, and a restart that reloads the store from it (after "Start a new
 * journey" wiped it). Provided by the root layout.
 */
import { createContext, useContext } from "react";

export interface Journey {
  dbName: string;
  /** False on a dev scenario's database. */
  isRealLog: boolean;
  /** Reload the store and onboarding from the database (the database itself stays open). */
  restart: () => void;
}

export const JourneyContext = createContext<Journey | null>(null);

export function useJourney(): Journey {
  const j = useContext(JourneyContext);
  if (!j) throw new Error("useJourney must be used inside the root layout");
  return j;
}
