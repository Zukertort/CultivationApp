/**
 * <Avatar>: the cultivator as the state shows them, through the installed
 * renderer (ruling 189): the image renderer once art exists (ruling 213), the
 * code placeholder until then. It keeps the last model it showed and queues the
 * animations a change plays (model.ts), one after another. A fresh mount
 * plays nothing: the first model is the baseline.
 */
import { useEffect, useRef, useState } from "react";
import { useSound } from "../../lib/sound";
import { useStore } from "../../lib/store";
import { AVATAR_SOUND } from "../sound";
import { avatarEvents, avatarModel, type AvatarEvent, type AvatarModel } from "./model";
import { ART_READY } from "./art";
import { IMAGE_RENDERER } from "./image";
import { PLACEHOLDER_RENDERER } from "./placeholder";
import { useAvatarRenderer } from "./renderer";

export { avatarEvents, avatarIndex, avatarModel, type AvatarEvent, type AvatarModel } from "./model";
export { AvatarRendererContext, type AvatarRenderer, type AvatarRendererProps } from "./renderer";
export { ANIMATION_MS } from "./anim";
export { PLACEHOLDER_RENDERER } from "./placeholder";
export { IMAGE_RENDERER } from "./image";
export { ART_READY } from "./art";
export { BreakthroughCinematic, CINEMATIC_MS } from "./cinematic";

export function Avatar({ size = "full" }: { size?: "full" | "compact" }) {
  const { state, now } = useStore();
  const renderer = useAvatarRenderer(ART_READY ? IMAGE_RENDERER : PLACEHOLDER_RENDERER);
  const model = avatarModel(state, now);
  const prev = useRef<AvatarModel | null>(null);
  const [queue, setQueue] = useState<AvatarEvent[]>([]);
  const key = JSON.stringify(model);

  useEffect(() => {
    const events = avatarEvents(prev.current, model);
    prev.current = model;
    if (events.length > 0) setQueue((q) => [...q, ...events]);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const { play } = useSound();
  const head = queue[0] ?? null;
  useEffect(() => {
    // The breakthrough cinematic plays the breakthrough sound.
    if (head && head.kind !== "breakthrough") play(AVATAR_SOUND[head.kind]);
  }, [head]); // eslint-disable-line react-hooks/exhaustive-deps

  const R = renderer.Component;
  return <R model={model} size={size} event={queue[0] ?? null} onEventDone={() => setQueue((q) => q.slice(1))} />;
}
