// The picture on New game: the chosen puzzle, large, with a place round it for everyone the game is with.
// It stands at one size in one place whatever is chosen. A picture only: everything in it is said in the
// words beside it.
import { useRef } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ChairFace, ShellChair, crewColor } from "../crews/CrewTable";
import { Silhouette } from "../ui/Silhouette";
import { useTheme } from "../ui/useTheme";
import type { Item } from "./library";
import type { Seat } from "./seats";

export const vars = (values: Record<string, string | number>): CSSProperties =>
  values as CSSProperties;

/** What each chair is turned by, to face the board from its side. */
const TURN = [180, 270, 0, 90];
/** A puzzle nobody has added yet. */
const BLANK = Array.from({ length: 15 }, () => ".".repeat(15));
/** How far a finger goes before the board is being pulled, and before letting go means the next puzzle. */
const PULLED = 8;
const FAR_ENOUGH = 48;

export function Board({
  item,
  seats,
  company,
  waits = false,
  canGo,
  onGo,
}: {
  /** Null where there is no puzzle to show. */
  item: Item | null;
  seats: readonly Seat[];
  /** Changes with who the game is with, and the chairs are pulled up again. */
  company: string;
  waits?: boolean;
  /** Whether there is a puzzle after (1) or before (-1) the chosen one, for a finger to pull to. */
  canGo: (by: 1 | -1) => boolean;
  onGo: (by: 1 | -1) => void;
}) {
  const dark = useTheme().theme === "dark";
  const pull = useRef<{ x: number; on: boolean } | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const move = (dx: number): void => {
    if (top.current === null) return;
    top.current.dataset["pulled"] = String(dx !== 0);
    top.current.style.translate = dx === 0 ? "" : `${dx}px`;
  };
  const to = (dx: number): 1 | -1 => (dx < 0 ? 1 : -1);
  return (
    <div className="ng-picture" aria-hidden>
      <div className="ng-board" data-places={seats.length > 0 || undefined}>
        {seats.map((seat, i) => (
          <div
            key={`${company}:${seat.id}`}
            className="ng-seat"
            data-side={seat.side}
            data-open={seat.open || undefined}
            style={vars({
              "--turn": `${TURN[seat.side]}deg`,
              "--along": seat.along,
              "--i": i,
              ...(seat.slot !== null && {
                "--person": crewColor(seat.slot, dark),
              }),
            })}
          >
            <div className="ng-seat-turn">
              <ShellChair />
              {!seat.open && (
                <ChairFace initial={seat.initial} avatarUrl={seat.avatarUrl} />
              )}
            </div>
            {seat.name !== "" && (
              <span className="ng-seat-name">
                <span>{seat.name}</span>
              </span>
            )}
          </div>
        ))}
        <div
          ref={top}
          className="ng-board-top"
          onPointerDown={(e: PointerEvent) => {
            if (e.pointerType !== "mouse")
              pull.current = { x: e.clientX, on: false };
          }}
          onPointerMove={(e) => {
            const from = pull.current;
            if (from === null) return;
            const dx = e.clientX - from.x;
            if (!from.on && Math.abs(dx) > PULLED) {
              from.on = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }
            // Past the last puzzle and the first there is less give.
            if (from.on) move(dx * (canGo(to(dx)) ? 0.6 : 0.15));
          }}
          onPointerUp={(e) => {
            const from = pull.current;
            pull.current = null;
            if (from?.on !== true) return;
            move(0);
            const dx = e.clientX - from.x;
            if (Math.abs(dx) > FAR_ENOUGH && canGo(to(dx))) onGo(to(dx));
          }}
          onPointerCancel={() => {
            pull.current = null;
            move(0);
          }}
        >
          {waits ? (
            <Skeleton className="size-full" />
          ) : (
            <Silhouette
              key={item?.puzzle.puzzleId ?? "none"}
              mask={item?.puzzle.mask ?? BLANK}
              framed={false}
              className="ng-board-puzzle"
            />
          )}
        </div>
      </div>
    </div>
  );
}
