// React glue for the player: one player per room, its discrete snapshot as state, and
// a per-frame callback for the parts that draw continuous things imperatively.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import type { EndgamePlayer, Frame, Snapshot } from "./player";
import type { PlayerHandle } from "./playerHandle";

export const EngineContext = createContext<EndgamePlayer | null>(null);

export function useEngine(): EndgamePlayer {
  const e = useContext(EngineContext);
  if (!e) throw new Error("no engine");
  return e;
}

/** The engine, or null while the room's keystrokes are still on their way. */
export function useMaybeEngine(): EndgamePlayer | null {
  return useContext(EngineContext);
}

/** The player's handle, the one door for code that drives the endgame (playerHandle.ts), or null
 * while the room's keystrokes are still on their way. */
export function useEndgameHandle(): PlayerHandle | null {
  return useContext(EngineContext)?.handle ?? null;
}

export function useSnap(): Snapshot {
  const e = useEngine();
  return useSyncExternalStore(e.subscribe, e.getSnapshot, e.getSnapshot);
}

/** Run `draw` every frame with the engine's frame. The callback may change between renders. */
export function useFrame(draw: (f: Frame, e: EndgamePlayer) => void): void {
  const e = useEngine();
  const ref = useRef(draw);
  ref.current = draw;
  useEffect(() => e.onFrame((f, en) => ref.current(f, en)), [e]);
}
