// What a solved puzzle ends with, for one room's screen (show.ts). The page or the TV says how it reads the
// room; whoever draws the finish asks here whether it may go on, and the boards draw the pictures
// (EndingBoard.tsx). Outside a room there is no ending and nothing waits for one.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { usePlainGrid } from "../plainGrid";
import { EndingShow, NO_ENDING } from "./show";
import type { EndingSource, EndingView } from "./show";

const ShowContext = createContext<EndingShow | null>(null);
export const useEndingShow = (): EndingShow | null => useContext(ShowContext);

const NEVER = (): (() => void) => () => {};
const none = (): EndingView => NO_ENDING;
export function useEnding(): EndingView {
  const show = useEndingShow();
  const view = show?.view ?? none;
  return useSyncExternalStore(show?.subscribe ?? NEVER, view, view);
}

/** Whether the finished board has the ending on it now. `aside`: the board shows something else. */
export function useEndingUp(aside: boolean): boolean {
  const { shows, again } = useEnding();
  return !aside && shows === "playing" && again;
}

export function EndingProvider({
  ask,
  read,
  grid,
  children,
}: EndingSource & {
  /** What it asks with is kept in a ref, so a caller need not hold it still. */
  children: ReactNode;
}) {
  const source = useRef({ ask, read });
  source.current = { ask, read };
  const { cols, rows } = grid;
  const [show] = useState(
    () =>
      new EndingShow({
        ask: () => source.current.ask(),
        read: (hash) => source.current.read(hash),
        grid: { cols, rows },
      }),
  );
  const plain = usePlainGrid();
  const reduced = useReducedMotion();
  // Before any child's effect can begin it: a child's effects run first, so this is said while rendering.
  const said = useRef("");
  const wants = `${plain} ${reduced}`;
  if (said.current === "") show.want({ plain, reduced });
  useEffect(() => {
    if (said.current !== "" && said.current !== wants)
      show.want({ plain, reduced });
    said.current = wants;
  }, [show, wants, plain, reduced]);
  // From the room's first moment, so before any listener of the finished room, which are made as it is.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => show.onKey?.(e);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [show]);
  useEffect(() => {
    show.revive();
    return () => show.dispose();
  }, [show]);
  return <ShowContext.Provider value={show}>{children}</ShowContext.Provider>;
}

/** The maker's words, spoken once, when the ending first comes up. */
export function EndingWords() {
  const { shows, parts } = useEnding();
  const [words, setWords] = useState("");
  const up = shows !== "nothing";
  useEffect(() => {
    if (!up) return;
    const all = parts.flatMap(({ words }) =>
      words.map((one) => one ?? Copy.solve.ending.picture),
    );
    setWords((said) => (said !== "" ? said : [...new Set(all)].join(" ")));
  }, [up, parts]);
  return (
    <p className="sr-only" aria-live="polite" data-ending-words>
      {words}
    </p>
  );
}
