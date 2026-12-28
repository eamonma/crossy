// A line outside the board: a call to the room (FlareLine.tsx) or somebody asking the reader about a clue
// (asks/AskLine.tsx). It stands in the reaction row's own place under the board, over the tray and never
// in the flow, so nothing on the page moves to make room. The line itself is the go; after going it
// offers the way back; a small close dismisses it. It takes no focus when it arrives, and hands focus
// back to the board if it leaves while holding it.
import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ArrowLeftIcon, Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { cn } from "@/lib/utils";

export interface LineAct {
  readonly label: string;
  readonly run: () => void;
}

export function RoomLine({
  about,
  phase,
  reduced,
  who,
  go,
  back,
  onDismiss,
  onFocusLost,
  className,
  children,
}: {
  about: "flare" | "ask";
  phase: "on" | "fading";
  reduced: boolean;
  /** The painted colour of whoever it is about. */
  who: string;
  /** Null where the reader is on the clue already. */
  go: LineAct | null;
  back: LineAct | null;
  onDismiss: () => void;
  /** The line left while it held focus: the caller puts focus back on the board. */
  onFocusLost?: (() => void) | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const focusLost = useRef(onFocusLost);
  focusLost.current = onFocusLost;
  useEffect(
    () => () => {
      const node = ref.current;
      if (node !== null && node.contains(document.activeElement))
        focusLost.current?.();
    },
    [],
  );
  const mark = (part: string) => ({ [`data-${about}-${part}`]: "" });
  return (
    <div
      ref={ref}
      {...mark("line")}
      data-phase={phase}
      data-reduced={reduced ? "true" : undefined}
      className={cn(
        "flare-line pointer-events-auto flex h-10.5 w-full max-w-xl items-center gap-1 rounded-3 border border-border bg-panel px-1 text-ui shadow-sm",
        className,
      )}
      style={{ "--who": who } as CSSProperties}
    >
      {go !== null ? (
        <button
          type="button"
          {...mark("go")}
          className="flare-line-main flex h-8 min-w-0 flex-1 items-center gap-2 rounded-2 px-1.5 text-left hover:bg-fill-quiet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          aria-label={go.label}
          onMouseDown={(e) => e.preventDefault()}
          onClick={go.run}
        >
          {children}
        </button>
      ) : (
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 px-1.5">
          {children}
        </div>
      )}
      {back !== null && (
        <button
          type="button"
          {...mark("back")}
          className="flex h-8 shrink-0 items-center gap-1 rounded-2 px-2 text-caption font-semibold text-text hover:bg-fill-quiet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          onMouseDown={(e) => e.preventDefault()}
          onClick={back.run}
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden />
          <span>{back.label}</span>
        </button>
      )}
      <button
        type="button"
        {...mark("dismiss")}
        className="hit-target-y flex size-8 shrink-0 items-center justify-center rounded-2 text-text-subtle hover:bg-fill-quiet hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        aria-label={Copy.room.flare.dismiss}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onDismiss}
      >
        <Cross2Icon className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}
