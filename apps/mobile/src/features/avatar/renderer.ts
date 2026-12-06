/**
 * The renderer interface (ruling 189): the screens render <Avatar>, which
 * hands a model and the animation to play to whichever renderer is
 * installed. The placeholder renderer draws in code; a Rive renderer
 * (docs/rive-contract.md) will implement the same interface, so swapping the
 * art never touches a screen.
 */
import { createContext, useContext, type ComponentType } from "react";
import type { AvatarEvent, AvatarModel } from "./model";

export interface AvatarRendererProps {
  model: AvatarModel;
  /** The animation to play now, or null; call onEventDone when it ends, and the next one (if any) follows. */
  event: AvatarEvent | null;
  onEventDone: () => void;
  /** "full" on Home; "compact" for small spots (a header). */
  size: "full" | "compact";
}

export interface AvatarRenderer {
  name: string;
  Component: ComponentType<AvatarRendererProps>;
}

export const AvatarRendererContext = createContext<AvatarRenderer | null>(null);

export function useAvatarRenderer(fallback: AvatarRenderer): AvatarRenderer {
  return useContext(AvatarRendererContext) ?? fallback;
}
