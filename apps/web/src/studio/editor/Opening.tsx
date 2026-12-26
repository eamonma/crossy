// An open puzzle's frame while the puzzle comes, which from an account can be half a minute: the bar,
// with the way back, and the ground the grid will stand on. After a while a line says what the wait
// is for.
import { ArrowLeftIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Skeleton } from "@/components/ui/skeleton";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";
import { useMain } from "../inShell";
import { IconButton } from "./TopBar";

/** Most puzzles are here before this. */
const SAY_AFTER_MS = 3_000;
const words = Copy.studio.editor;

export function Opening({ onBack }: { onBack: () => void }) {
  const Main = useMain();
  const slow = useDelayedFlag(true, SAY_AFTER_MS);
  return (
    <Main className="st-editor" aria-busy>
      <header className="st-bar">
        <IconButton label={words.back} onClick={onBack}>
          <ArrowLeftIcon />
        </IconButton>
        <div className="st-title">
          <div className="st-title-waits">
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
      </header>
      <div role="status" className="st-work st-opening">
        <p className={slow ? "m-0 text-ui text-text-muted" : "sr-only"}>
          {words.loading}
        </p>
      </div>
    </Main>
  );
}
