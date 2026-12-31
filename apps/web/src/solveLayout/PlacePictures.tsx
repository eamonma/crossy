// Where the clues go: the solve page in small, once for each arrangement, as this window would draw
// it with this puzzle. In the panel your own square opens (GameToolbar.tsx), since a layout is one
// person's. It shows only while a puzzle is being solved on a screen with a choice to make, and what
// is chosen is on the page behind it at once. So over the on-screen keys it has the sides alone: a choice
// that waits for the keys to go would change nothing.
import type { KeyboardEvent } from "react";
import { Copy } from "@crossy/copy/web";
import { cn } from "@/lib/utils";
import { CapsLabel } from "../ui/primitives";
import { placesOf, solve } from "./layout";
import type { Ask, Place } from "./layout";
import {
  USUAL,
  holdOf,
  layoutStore,
  useAsked,
  useLayouts,
} from "./layoutStore";

type Choice = Place | "auto" | "hidden";

export function PlacePictures() {
  const asked = useAsked();
  const layouts = useLayouts();
  if (asked === null) return null;
  const hold = holdOf(asked);
  const kept = layouts[hold];
  const choices: readonly Choice[] = [
    "auto",
    ...placesOf(asked.keys > 0),
    // Lists behind a button are out of sight already.
    ...(solve(asked).across === null ? [] : (["hidden"] as const)),
  ];
  const own: Choice = kept.hidden ? "hidden" : (kept.place ?? "auto");
  const now = choices.includes(own) ? own : "auto";
  const choose = (choice: Choice): void =>
    layoutStore.set(
      hold,
      choice === "hidden"
        ? { hidden: true }
        : { ...USUAL, place: choice === "auto" ? null : choice },
    );
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      e.key
    ];
    if (by === undefined) return;
    e.preventDefault();
    const at = choices.indexOf(now) + by + choices.length;
    const next = at % choices.length;
    choose(choices[next]!);
    e.currentTarget.querySelectorAll("button")[next]?.focus();
  };
  return (
    <div className="flex flex-col gap-1 px-1">
      <CapsLabel>{Copy.solve.layout.title}</CapsLabel>
      <div
        role="radiogroup"
        aria-label={Copy.solve.layout.title}
        className="-mx-1 grid grid-cols-3"
        onKeyDown={onKeyDown}
      >
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={choice === now}
            tabIndex={choice === now ? 0 : -1}
            onClick={() => choose(choice)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-2 py-1.5 text-caption text-text-muted",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
              choice === now
                ? "bg-fill-quiet font-semibold text-text"
                : "hover:bg-fill-quiet hover:text-text",
            )}
          >
            <Picture ask={asked} choice={choice} />
            {Copy.solve.layout.place({ place: choice })}
          </button>
        ))}
      </div>
    </div>
  );
}

function Picture({ ask, choice }: { ask: Ask; choice: Choice }) {
  const { width, height } = ask;
  const place =
    choice === "auto" ? null : choice === "hidden" ? ask.place : choice;
  const { board, across, down } = solve({ ...ask, place, board: null });
  const unit = Math.max(width, height) / 64;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-9 w-14" aria-hidden>
      <rect
        x={unit / 2}
        y={unit / 2}
        width={width - unit}
        height={height - unit}
        rx={unit * 3}
        fill="var(--color-panel)"
        stroke="var(--color-border)"
        strokeWidth={unit}
      />
      <rect
        x={board.x}
        y={board.y}
        width={board.w}
        height={board.h}
        fill="var(--color-text)"
      />
      {choice !== "hidden" &&
        [across, down].map(
          (list, i) =>
            list !== null && (
              <rect
                key={i}
                x={list.x}
                y={list.y + unit}
                width={list.w}
                height={list.h - 2 * unit}
                fill="var(--color-text-subtle)"
                opacity={0.45}
              />
            ),
        )}
    </svg>
  );
}
