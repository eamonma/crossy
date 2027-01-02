// What is on this board, the top one first, and what was taken off it. Where something differs from the board before,
// its line says so. A line is dragged to its place, or pressed to be changed.
import { useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import {
  EyeNoneIcon,
  EyeOpenIcon,
  Pencil2Icon,
  PlusIcon,
  ResetIcon,
} from "@radix-ui/react-icons";
import { Looks } from "@crossy/studio";
import type { LookThing } from "@crossy/protocol/studio";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Still } from "./board/Still";
import type { View } from "./board/Still";
import {
  differencesOf,
  frameOn,
  lettersDifferences,
  sayDifferences,
} from "./differences";
import { sceneOf } from "./scene";
import type { Scene } from "./scene";
import { boardName, drawingName, thingName, words } from "./words";

/** What is picked where that is the puzzle's letters. No thing has this id, since it is not one. */
export const LETTERS = "letters ";
/** As tall as a line of the list (look.css). */
const ROW = 48;

export function OnBoard({
  scene,
  k,
  picked,
  disabled,
  onPick,
  onOrder,
  onPutBack,
  onHide,
  onSquares,
  onDrawing,
  onPattern,
}: {
  scene: Scene;
  k: number;
  picked: string | null;
  disabled: boolean;
  onPick: (id: string) => void;
  /** A thing put at another height among all there are, 0 the lowest. */
  onOrder: (id: string, to: number, gesture: string) => void;
  onPutBack: (id: string) => void;
  onHide: (hidden: boolean) => void;
  onSquares: () => void;
  onDrawing: (drawn: string) => void;
  /** Without it nobody is offered a pattern. */
  onPattern: (() => void) | undefined;
}) {
  const { look, board } = scene;
  const flat = Looks.flatOf(look, k);
  const before = k === 0 ? {} : Looks.flatOf(look, k - 1);
  const top = [...Looks.thingsOn(look, flat)].reverse();
  const gone = look.things.filter(
    ({ id }) => Looks.isThere(before, id) && !Looks.isThere(flat, id),
  );
  const [held, setHeld] = useState<{
    readonly id: string;
    readonly y: number;
    readonly by: number;
    readonly gesture: string;
  } | null>(null);
  const moved = useRef(false);
  const move = (e: PointerEvent): void => {
    if (held === null) return;
    const by = e.clientY - held.y;
    if (Math.abs(by) > 4) moved.current = true;
    const i = top.findIndex(({ id }) => id === held.id);
    const way = by > ROW / 2 ? 1 : by < -ROW / 2 ? -1 : 0;
    const other = top[i + way];
    if (way !== 0 && other !== undefined) {
      onOrder(held.id, look.things.indexOf(other), held.gesture);
      setHeld({ ...held, y: held.y + way * ROW, by: by - way * ROW });
    } else setHeld({ ...held, by });
  };
  const drop = (): void => setHeld(null);

  const lit = Looks.litOn(Looks.litOf(flat), board.grid);
  const hidden = Looks.readOf<boolean>(flat, Looks.BOARD, "hidden");
  const lettering =
    lit?.line ??
    Looks.litOf(flat)?.line ??
    sayDifferences(lettersDifferences(look, k)) ??
    (hidden ? words.letters.hidden : null);
  const full = look.things.length >= Looks.MOST.things;
  return (
    <section
      className="sl-things"
      aria-label={words.things.label({ board: boardName(look, k) })}
    >
      <h2>{boardName(look, k)}</h2>
      <ul>
        {k > 0 && (
          <li
            data-picked={picked === LETTERS || undefined}
            data-off={(hidden && lit === null) || undefined}
          >
            <button
              type="button"
              className="sl-thing"
              aria-pressed={picked === LETTERS}
              onClick={() => onPick(LETTERS)}
            >
              <span
                className="sl-thumb sl-thumb-letters"
                data-lit={lit !== null || undefined}
                aria-hidden
              >
                A
              </span>
              <span>
                {words.letters.name}
                {lettering !== null && <i>{lettering}</i>}
              </span>
            </button>
            <Button
              variant="ghost"
              size="icon"
              disabled={disabled}
              aria-label={hidden ? words.letters.show : words.letters.hide}
              onClick={() => onHide(!hidden)}
            >
              {hidden ? <EyeNoneIcon /> : <EyeOpenIcon />}
            </Button>
          </li>
        )}
        {top.map((thing) => {
          const mine = held?.id === thing.id;
          const different =
            k > 0 && !Looks.isThere(before, thing.id)
              ? words.differs.new
              : sayDifferences(differencesOf(look, k, thing, board.grid));
          return (
            <li
              key={thing.id}
              data-picked={picked === thing.id || undefined}
              data-lifted={(mine && held.by !== 0) || undefined}
              style={{ translate: mine ? `0 ${held.by}px` : undefined }}
            >
              <button
                type="button"
                className="sl-thing"
                aria-pressed={picked === thing.id}
                onPointerDown={(e) => {
                  if (e.button !== 0 || disabled || top.length < 2) return;
                  // A finger scrolls the list.
                  if (e.pointerType === "touch") return;
                  moved.current = false;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setHeld({
                    id: thing.id,
                    y: e.clientY,
                    by: 0,
                    gesture: `${e.timeStamp}`,
                  });
                }}
                onPointerMove={move}
                onPointerUp={drop}
                onPointerCancel={drop}
                onClick={() => {
                  if (moved.current) moved.current = false;
                  else onPick(thing.id);
                }}
              >
                <Thumb scene={scene} k={k} thing={thing} />
                <span>
                  {thingName(thing)}
                  {different !== null && <i>{different}</i>}
                </span>
              </button>
            </li>
          );
        })}
        {gone.map((thing) => {
          const name = thingName(thing);
          return (
            <li key={thing.id} data-off>
              <span className="sl-thing">
                <Thumb scene={scene} k={k - 1} thing={thing} />
                <span>
                  {name}
                  <i>{words.things.gone}</i>
                </span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label={words.things.putBack({ name })}
                onClick={() => onPutBack(thing.id)}
              >
                <ResetIcon />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="sl-adds">
        <Button
          variant="secondary"
          size="lg"
          disabled={disabled || full}
          onClick={onSquares}
        >
          <Pencil2Icon />
          {words.things.addSquares}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="lg" disabled={disabled || full}>
              <PlusIcon />
              {words.things.addDrawing}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-40">
            {onPattern !== undefined && (
              <DropdownMenuItem onSelect={onPattern}>
                {drawingName(Looks.PATTERN)}
              </DropdownMenuItem>
            )}
            {Looks.DRAWINGS.map((drawn) => (
              <DropdownMenuItem key={drawn} onSelect={() => onDrawing(drawn)}>
                {drawingName(drawn)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {full && <p className="sl-hint">{words.things.full}</p>}
    </section>
  );
}

/** Where something that travels has come to, in squares: the last of the places it goes through. */
function restsAt(thing: LookThing, grid: Scene["board"]["grid"], frame: View) {
  const { box, marks } = Looks.drawOn(thing, grid)!.thing.drawing!;
  const last = (track: unknown): number =>
    Array.isArray(track) ? Number(track.at(-1)) : 0;
  const mark = marks.at(-1);
  return {
    x: frame.x + ((last(mark?.x) - box[0]) / box[2]) * frame.w,
    y: frame.y + ((last(mark?.y) - box[1]) / box[3]) * frame.h,
  };
}

/** One thing by itself, as this board has it. */
function Thumb({
  scene: { look, board },
  k,
  thing,
}: {
  scene: Scene;
  k: number;
  thing: LookThing;
}) {
  const { grid } = board;
  const flat = Looks.flatOf(look, k);
  const own = JSON.stringify(
    Object.entries(flat).filter(([key]) => Looks.isOf(key, thing.id)),
  );
  // Two boards, of which the second is this thing as it is here: nothing else on them, and nothing of them moves.
  const alone = useMemo(() => {
    const said = Object.fromEntries(
      JSON.parse(own) as [string, never][],
    ) as Looks.Own;
    return sceneOf(
      { things: [thing], boards: [{ id: "a" }, { id: "b", own: said }] },
      board,
    );
  }, [own, thing, board]);
  const { cols, rows } = grid;
  const frame = frameOn(thing, flat, grid);
  const side = Math.max(cols, rows);
  let view: View = { x: 0, y: 0, w: side, h: side };
  if (Looks.isTraveler(thing.drawn)) {
    const { x, y } = restsAt(thing, grid, frame);
    const near = Math.max(1, cols / 6);
    view = { x: x - near / 2, y: y - near * 0.6, w: near, h: near };
  } else if (Looks.canMove(thing.drawn))
    view = {
      x: frame.x + frame.w * 0.2,
      y: frame.y,
      w: Math.max(frame.h, 1),
      h: Math.max(frame.h, 1),
    };
  return (
    <span className="sl-thumb" aria-hidden>
      <Still scene={alone} ms={alone.length} view={view} />
    </span>
  );
}
