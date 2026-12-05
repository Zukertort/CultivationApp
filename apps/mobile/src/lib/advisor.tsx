/**
 * The advisor: one interface for every place a future LLM feature plugs in
 * (ruling 184). Each method has a static default here, so the app works with
 * no LLM; the part 7 provider (via the server, part 6) replaces the
 * implementation through AdvisorProvider without touching the screens.
 *
 * Methods are async even when the default isn't, because the LLM ones will be.
 * Inputs carry only what the method needs: the privacy filter (part 6)
 * decides what may leave the phone, and Soul content stays opt-in.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { REALM_TRIBULATION_PURPOSE, TRIBULATION_TASKS_NOTE, type Realm, type SoulColor } from "@cultivation/rules";

export interface Suggestion {
  title: string;
  text: string;
  /** Prompts or examples to start from; never filled in for the cultivator. */
  examples: string[];
}

export interface NewDemonContext {
  /** Demons now, all defeated (the prompt only shows then). */
  demons: number;
  color: SoulColor;
  /** When the next demon can be identified (ruling 4); null when it can now. */
  nextAllowedAt: number | null;
}

export interface TribulationGuidance {
  purpose: string;
  good: string[];
  bad: string[];
  note: string;
  /** Step 2+: the question that tells whether the realm's work is done (ruling 205). */
  selfCheck?: string;
}

export interface ClaimReviewInput {
  realm: Realm;
  title: string;
  criteria: string;
  evidence: number;
}

export interface ClaimReview {
  /** The claim's LLM review marker (ruling 69): "skipped" until part 7. */
  marker: "skipped" | "done";
  /** Points the cultivator may have missed; the cultivator decides. */
  notes: string[];
}

export interface Advisor {
  /** After every demon is defeated: how to find the next one ("seek new demons"). */
  newDemon(ctx: NewDemonContext): Promise<Suggestion>;
  /** At declaration: the realm's tribulation purpose with good and bad examples (ruling 87); null where a realm has none yet. */
  tribulationGuidance(realm: Realm): Promise<TribulationGuidance | null>;
  /** Before a claim's oath: the optional review (ruling 69). */
  reviewClaim(input: ClaimReviewInput): Promise<ClaimReview>;
}

/** The static default: fixed text and no review. */
export const STATIC_ADVISOR: Advisor = {
  newDemon: async () => ({
    title: "Name a new demon to keep growing",
    text: "Every demon is defeated. A new one dips your color until you beat it, but the Golden clock keeps running (ruling 2), and beating it is the Soul's next victory.",
    examples: [
      "What do I still put off, even on good weeks?",
      "Which habit came back the last time I was tired or stressed?",
      "What would someone close to me say I should change?",
      "What thought or mood showed up more than once this month?",
    ],
  }),
  tribulationGuidance: async (realm) => {
    const p = REALM_TRIBULATION_PURPOSE[realm];
    return { purpose: p.purpose, good: [...p.good], bad: [...p.bad], note: TRIBULATION_TASKS_NOTE, ...(p.selfCheck ? { selfCheck: p.selfCheck } : {}) };
  },
  reviewClaim: async () => ({ marker: "skipped", notes: [] }),
};

const AdvisorContext = createContext<Advisor>(STATIC_ADVISOR);

/** Swaps the advisor for the app (the part 7 LLM provider); without it the static default is used. */
export function AdvisorProvider({ advisor, children }: { advisor: Advisor; children: ReactNode }) {
  return <AdvisorContext.Provider value={advisor}>{children}</AdvisorContext.Provider>;
}

export function useAdvisor(): Advisor {
  return useContext(AdvisorContext);
}

/** The result of one advisor call, re-run when `key` changes; null while it loads or after an error (the screen falls back). */
export function useAdvice<T>(call: (a: Advisor) => Promise<T>, key: string): T | null {
  const advisor = useAdvisor();
  // The answer is kept with the key it was for, so a stale answer is never shown for a new question.
  const [answer, setAnswer] = useState<{ key: string; advisor: Advisor; value: T | null } | null>(null);
  useEffect(() => {
    let live = true;
    call(advisor).then(
      (value) => live && setAnswer({ key, advisor, value }),
      () => live && setAnswer({ key, advisor, value: null }),
    );
    return () => {
      live = false;
    };
    // `call` is re-created each render; `key` says when the question changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [advisor, key]);
  return answer !== null && answer.key === key && answer.advisor === advisor ? answer.value : null;
}
