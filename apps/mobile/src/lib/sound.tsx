/**
 * Sound playback (MVP item 11): one preloaded expo-audio player per sound id,
 * a mute switch kept in the meta table (sound is on by default), and
 * `useSound().play(id)` for every feature. Which game moment plays which
 * sound is the registry in features/sound; the files are placeholders from
 * scripts/make-placeholder-sounds.mjs, replaced later under the same names.
 *
 * expo-audio is a native module: a build made before it was added (or any
 * build without it) must still start, silently. So it is loaded only when
 * its native side exists; importing it unguarded throws at startup.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import type { AudioPlayer } from "expo-audio";
import { useSQLiteContext } from "expo-sqlite";
import { getMeta, setMeta } from "./db";

export const SOUND_FILES = {
  tap: require("../../../../assets/sounds/tap.wav"),
  complete: require("../../../../assets/sounds/complete.wav"),
  reward: require("../../../../assets/sounds/reward.wav"),
  loss: require("../../../../assets/sounds/loss.wav"),
  level_up: require("../../../../assets/sounds/level_up.wav"),
  breakthrough: require("../../../../assets/sounds/breakthrough.wav"),
  tier_change: require("../../../../assets/sounds/tier_change.wav"),
  color_change: require("../../../../assets/sounds/color_change.wav"),
  spin: require("../../../../assets/sounds/spin.wav"),
  legendary: require("../../../../assets/sounds/legendary.wav"),
  warning: require("../../../../assets/sounds/warning.wav"),
} as const;

export type SoundId = keyof typeof SOUND_FILES;

const MUTED_KEY = "sound_muted";

type ExpoAudio = typeof import("expo-audio");

/** expo-audio, or null when this build has no audio module (the app then stays silent). */
function loadAudio(): ExpoAudio | null {
  try {
    // On web the module registers itself when imported; on a phone it must already be in the build.
    if (Platform.OS !== "web" && !requireOptionalNativeModule("ExpoAudio")) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-audio") as ExpoAudio;
  } catch {
    return null;
  }
}

interface Sound {
  muted: boolean;
  setMuted: (muted: boolean) => void;
  play: (id: SoundId) => void;
}

const SoundContext = createContext<Sound>({ muted: true, setMuted: () => undefined, play: () => undefined });

export function SoundProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [muted, setMutedState] = useState(false);
  const players = useRef<Partial<Record<SoundId, AudioPlayer>>>({});

  useEffect(() => {
    let cancelled = false;
    // A database closing under the read (a new journey, a dev scenario switch) leaves the default.
    getMeta(db, MUTED_KEY)
      .then((v) => {
        if (!cancelled) setMutedState(v === "1");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [db]);

  useEffect(() => {
    const made: Partial<Record<SoundId, AudioPlayer>> = {};
    const audio = loadAudio();
    try {
      if (audio) for (const id of Object.keys(SOUND_FILES) as SoundId[]) made[id] = audio.createAudioPlayer(SOUND_FILES[id]);
    } catch {
      // No audio on this platform: the app stays silent.
    }
    players.current = made;
    return () => {
      players.current = {};
      for (const p of Object.values(made)) p?.remove();
    };
  }, []);

  const setMuted = useCallback(
    (m: boolean) => {
      setMutedState(m);
      setMeta(db, MUTED_KEY, m ? "1" : "0").catch(() => undefined);
    },
    [db],
  );

  const play = useCallback(
    (id: SoundId) => {
      const p = players.current[id];
      if (muted || !p) return;
      try {
        void p.seekTo(0);
        p.play();
      } catch {
        // A sound that can't play is skipped.
      }
    },
    [muted],
  );

  const value = useMemo(() => ({ muted, setMuted, play }), [muted, setMuted, play]);
  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>;
}

export function useSound(): Sound {
  return useContext(SoundContext);
}
