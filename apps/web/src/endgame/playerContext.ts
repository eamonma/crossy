// React glue for the engine: one engine per room and ground, its discrete snapshot as state, and
// a per-frame callback for the parts that draw continuous things imperatively.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import type { EndgamePlayer, Frame, Snapshot } from "./player";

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

/** Keys a variant answers, ignored while typing or with a modifier held. */
export function useKeys(
  handler: (e: KeyboardEvent) => boolean | void,
  deps: unknown[] = [],
): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      )
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (ref.current(e) === true) e.preventDefault();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, deps);
}
