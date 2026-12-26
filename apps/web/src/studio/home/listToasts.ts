// What the list of puzzles says of something done to it, on the website's toasts: a puzzle deleted, with
// Undo, and a change that did not go in. Undo restores what is already deleted, so its time running out
// changes nothing. It goes with the page, whose puzzles it is about.
import { useEffect, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { dismissToast, toast } from "@/components/ui/sonner";

/** Longer than a toast's own time: Undo is for a second thought, and a failure says what to do. */
export const STAYS_MS = 8000;

const DELETED = "studio-deleted";
const FAILED = "studio-failed";

export interface ListToasts {
  readonly deleted: (text: string, undo: () => void) => void;
  readonly failed: (text: string) => void;
}
interface Said extends ListToasts {
  readonly open: () => void;
  readonly close: () => void;
}

function listToasts(): Said {
  /** The page is on screen. What it was doing may land after. */
  let here = false;
  /** Undo is on screen, and the pointer or the keyboard is on it. */
  let up = false;
  let held = false;
  let clock: ReturnType<typeof setTimeout> | undefined;
  const wait = (): void => {
    clearTimeout(clock);
    if (up && !held) clock = setTimeout(() => dismissToast(DELETED), STAYS_MS);
  };
  return {
    open: () => {
      here = true;
    },
    close: () => {
      here = false;
      dismissToast(DELETED);
      dismissToast(FAILED);
    },
    deleted: (text, undo) => {
      if (!here) return;
      toast({
        id: DELETED,
        tone: "neutral",
        message: text,
        action: { label: Copy.studio.actions.undo, onPress: undo },
        stands: {
          leavesKeyboard: true,
          onHold: (is) => {
            held = is;
            wait();
          },
          onAway: () => {
            up = false;
            held = false;
            wait();
          },
        },
      });
      up = true;
      wait();
    },
    failed: (text) => {
      if (!here) return;
      toast({
        id: FAILED,
        tone: "error",
        message: text,
        duration: STAYS_MS,
      });
    },
  };
}

export function useListToasts(): ListToasts {
  const [said] = useState(listToasts);
  useEffect(() => {
    said.open();
    return said.close;
  }, [said]);
  return said;
}
