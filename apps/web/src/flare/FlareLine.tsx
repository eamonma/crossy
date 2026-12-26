// The line outside the board (design/solve/FLARE.md F11, F12, F17, F18): who is here and where,
// in the reaction row's own place under the board, over the tray for as long as the marks last.
// It is laid over the row, never in the flow, so nothing on the page moves to make room. The line
// itself is the go (its spoken label "Go to 12 Across"); after going it offers the way back for a
// few seconds; a small close dismisses it. It takes no focus when it arrives (F13), and hands focus
// back to the board if it leaves while holding it.
import { initialOf } from "@crossy/protocol";
import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { ArrowLeftIcon, Cross2Icon } from "@radix-ui/react-icons";
import type { Direction } from "@crossy/engine";
import { Copy } from "@crossy/copy/web";
import { identityColor } from "../ui/identityRoster";
import { initialInk } from "../ui/initialInk";
import { cn } from "@/lib/utils";
import { callerNames, hereLine, wordName, wordTag } from "./lines";
import { onCalledWord } from "./model";
import type { FlareShown } from "./model";

export function FlareLine({
  shown,
  phase,
  isDark,
  reduced,
  cursor,
  onGo,
  onBack,
  onDismiss,
  onFocusLost,
  className,
}: {
  shown: FlareShown;
  phase: "on" | "fading";
  isDark: boolean;
  reduced: boolean;
  /** The viewer's cursor: on the called word already, the line offers no go (F12). */
  cursor: { readonly cell: number; readonly direction: Direction };
  onGo: () => void;
  onBack: () => void;
  onDismiss: () => void;
  /** The line left while it held focus: the caller puts focus back on the board. */
  onFocusLost?: () => void;
  className?: string;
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

  const names = callerNames(shown);
  const goable = shown.went === null && !onCalledWord(shown, cursor);
  const newest = shown.callers[shown.callers.length - 1]!;
  const content = (
    <>
      <span className="flex shrink-0 -space-x-1" aria-hidden>
        {shown.callers.map((c, i) => {
          const colour =
            c.color === null
              ? "var(--color-sand-9)"
              : identityColor(c.color, isDark);
          return (
            <span
              key={c.userId}
              className="flex size-5 items-center justify-center rounded-2 text-caption font-medium ring-2 ring-panel"
              style={{
                background: colour,
                color: initialInk(colour, isDark),
              }}
            >
              {initialOf(names[i] ?? "")}
            </span>
          );
        })}
      </span>
      <span className="min-w-0 truncate font-semibold text-text">
        {hereLine(shown)}
      </span>
      <span className="shrink-0 text-caption font-bold tabular-nums text-text-subtle">
        {wordTag(shown.clue)}
      </span>
      {/* After going the clue is yours, in the clue bar: the line keeps room for the way back. */}
      {shown.went === null && (
        <span className="min-w-0 shrink-99 truncate text-text-muted">
          {shown.clue.text ?? ""}
        </span>
      )}
    </>
  );

  return (
    <div
      ref={ref}
      data-flare-line
      data-phase={phase}
      data-reduced={reduced ? "true" : undefined}
      className={cn(
        "flare-line pointer-events-auto flex h-10.5 w-full max-w-xl items-center gap-1 rounded-3 border border-border bg-panel px-1 text-ui shadow-sm",
        className,
      )}
      style={
        {
          "--who":
            newest.color === null
              ? "var(--color-sand-9)"
              : identityColor(newest.color, isDark),
        } as CSSProperties
      }
    >
      {goable ? (
        <button
          type="button"
          data-flare-go
          className="flare-line-main flex h-8 min-w-0 flex-1 items-center gap-2 rounded-2 px-1.5 text-left hover:bg-fill-quiet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          aria-label={Copy.room.flare.goTo({ label: wordName(shown.clue) })}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onGo}
        >
          {content}
        </button>
      ) : (
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 px-1.5">
          {content}
        </div>
      )}
      {shown.went?.word !== undefined && (
        <button
          type="button"
          data-flare-back
          className="flex h-8 shrink-0 items-center gap-1 rounded-2 px-2 text-caption font-semibold text-text hover:bg-fill-quiet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onBack}
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden />
          <span>
            {Copy.room.flare.back({ label: wordName(shown.went.word) })}
          </span>
        </button>
      )}
      <button
        type="button"
        data-flare-dismiss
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
