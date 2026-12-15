// One Crosstopher per screen (docs/design/brand.md): while a page in the signed-in shell shows
// him, the shell's flat asleep mark gives way and the header is the wordmark alone, as on the
// signed-out pages. A screen that shows him takes the stage while it is mounted.
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

const Stage = createContext<{
  taken: boolean;
  setTakers: Dispatch<SetStateAction<number>>;
} | null>(null);

export function OnStageProvider({ children }: { children: ReactNode }) {
  const [takers, setTakers] = useState(0);
  const value = useMemo(() => ({ taken: takers > 0, setTakers }), [takers]);
  return <Stage.Provider value={value}>{children}</Stage.Provider>;
}

/** Whether a screen in the shell is showing him: the shell's mark steps aside. */
export function useStageTaken(): boolean {
  return useContext(Stage)?.taken ?? false;
}

/** Holds the stage while the caller is mounted. Outside a provider it does nothing. */
export function useTakeStage(): void {
  const setTakers = useContext(Stage)?.setTakers;
  useLayoutEffect(() => {
    if (!setTakers) return;
    setTakers((n) => n + 1);
    return () => setTakers((n) => n - 1);
  }, [setTakers]);
}
