// Look, the step where a puzzle is dressed. It has the board people solve and the board they finish on, and this is
// where both are dressed, with the same tools. The strip along the foot has the boards, and what stands between two is
// how the first becomes the second. What is drawn is what publishing sends, by the code that draws it in a room.
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import {
  Cross2Icon,
  DesktopIcon,
  PlayIcon,
  StopIcon,
} from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Looks } from "@crossy/studio";
import type { Look, LookValue } from "@crossy/protocol/studio";
import { Button } from "@/components/ui/button";
import { squareAt } from "../../grid/units";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { useStudio } from "../contracts";
import type { LookStepProps } from "../contracts";
import { Handles } from "./board/Handles";
import { LookBoard } from "./board/LookBoard";
import { frameOn } from "./differences";
import { ColorChoice, LookCards } from "./LookCards";
import { LETTERS, OnBoard } from "./OnBoard";
import { FIRST_PAINT, paintName } from "./paints";
import { BoardPanel, LettersPanel } from "./panels/BoardPanels";
import { StepPanel } from "./panels/StepPanel";
import { BACKGROUND } from "./panels/PatternParts";
import { ThingPanel } from "./panels/ThingPanel";
import { createPlay } from "./play";
import { Preview } from "./Preview";
import { boardOf, sceneOf, whereAt } from "./scene";
import { Strip, kOf } from "./Strip";
import type { At } from "./Strip";
import { boardName, thingName, words } from "./words";
import "./look.css";

const gridWords = Copy.studioGrid;

/** Too narrow for the looks and what is picked to stand beside the grid: they go under it, as on a phone. */
const NARROW = "(max-width: 63.99rem)";
const watchNarrow = (tell: () => void): (() => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};
const isNarrow = (): boolean => window.matchMedia(NARROW).matches;

/** So far a finger goes before it is a swipe. */
const SWIPE_FROM = 8;

export default function LookStep({
  studio,
  newId: newLongId,
  say,
  mayDescribe = false,
  board: first,
  tabs,
}: LookStepProps) {
  /** A puzzle has a few things and boards, and their ids are in the key of every square. */
  const newId = (): string => newLongId().replaceAll("-", "").slice(0, 8);
  const document = useStudio(studio, (s) => s.document);
  const view = useStudio(studio, (s) => s.view);
  const disabled = !useStudio(studio, (s) => s.editable);
  const narrow = useSyncExternalStore(watchNarrow, isNarrow);
  const still = useReducedMotion();
  const stillNow = useRef(still);
  stillNow.current = still;
  const look = document.look ?? Looks.BARE;
  const { grid } = document;
  const board = useMemo(
    () => boardOf(document, view),
    // The grid is all it is made from.
    [grid, view.slices],
  );
  const scene = useMemo(() => sceneOf(look, board), [look, board]);
  const late = useDeferredValue(scene);
  const end = look.boards.length - 1;

  const [at, setAt] = useState<At>(() => ({
    board: Math.max(
      0,
      look.boards.findIndex(({ id }) => id === first),
    ),
  }));
  const [picked, setPicked] = useState<string | null>(() =>
    first === undefined ? null : LETTERS,
  );
  /** The part of the picked pattern that was pressed on the board. */
  const [part, setPart] = useState<string | null>(null);
  const [paint, setPaint] = useState<string | null>(FIRST_PAINT);
  const [cursor, setCursor] = useState(0);
  const [holding, setHolding] = useState(false);
  const [preview, setPreview] = useState(false);
  const [play] = useState(() => createPlay(() => stillNow.current));
  useEffect(() => () => play.stop(), [play]);
  const gridRef = useRef<HTMLDivElement>(null);
  const k = Math.min(kOf(at), end);
  const between = "to" in at && k > 0;
  const playing = useSyncExternalStore(
    play.subscribe,
    () => play.read().playing,
  );
  const running = useSyncExternalStore(
    play.subscribe,
    () => play.read().ms !== null,
  );
  /** The board on its way or there, while the clock runs. */
  const passing = useSyncExternalStore(play.subscribe, () => {
    const { ms } = play.read();
    return ms === null ? null : whereAt(scene, ms).k;
  });

  const flat = useMemo(() => Looks.flatOf(look, k), [look, k]);
  const thing =
    !between && picked !== null && Looks.isThere(flat, picked)
      ? look.things.find(({ id }) => id === picked)
      : undefined;
  const lettering = !between && picked === LETTERS && k > 0;
  const painting = thing?.drawn === Looks.SQUARES;
  const mode = painting ? "paint" : lettering ? "letters" : "pick";

  // ---- Changing the look
  /** The look as this step last had it. Another one comes from Undo, or another device. */
  const mine = useRef(look);
  const setLook = useCallback(
    (next: Look, gesture?: string): void => {
      mine.current = next;
      studio.run(
        { type: "setLook", look: next },
        gesture === undefined ? undefined : { join: `look ${gesture}` },
      );
      mine.current = studio.read().document.look ?? Looks.BARE;
    },
    [studio],
  );
  /** A change to the board that is shown, which is then what the grid shows. */
  const edit = (next: Look, gesture?: string): void => {
    if (play.read().ms !== null) play.seek(null);
    setLook(next, gesture);
  };
  const setOn = (of: string, value: LookValue, gesture?: string): void =>
    edit(
      Looks.setOn(look, k, { [of]: value }),
      gesture === undefined ? undefined : `${of} ${k} ${gesture}`,
    );

  // ---- Going from board to board
  const toBoard = (to: number): void => {
    play.seek(null);
    setAt({ board: to });
    if (to !== k || between)
      say(words.board.showing({ board: boardName(look, to) }));
  };
  const toStep = (to: number, now: Look = look): void => {
    setAt({ to });
    const done = Looks.startOf(now, to, grid);
    play.play(done - Looks.timeOf(now, to, grid), done);
  };
  const playAll = (now: Look = look, then?: () => void): void => {
    setPicked(null);
    play.play(0, Looks.lengthOf(now, grid), () => {
      if (then !== undefined) return then();
      play.seek(null);
      setAt({ board: now.boards.length - 1 });
    });
  };
  /** Stopped or dragged to a moment, the grid is wherever that is. */
  const land = (ms: number): void => {
    const now = whereAt(scene, ms);
    setAt(now.p < 1 ? { to: now.k } : { board: now.k });
    if (now.p >= 1) play.seek(null);
  };
  const stop = (): void => {
    const { ms } = play.read();
    play.stop();
    if (ms !== null) land(ms);
  };
  const seek = (ms: number): void => {
    play.seek(ms);
    const now = whereAt(scene, ms);
    setAt(now.p < 1 ? { to: now.k } : { board: now.k });
  };
  const playOrStop = (): void => (playing ? stop() : playAll());

  // Taking something back shows the board it was on.
  useEffect(() => {
    const was = mine.current;
    if (was === look) return;
    mine.current = look;
    play.seek(null);
    const changed = look.boards.findIndex(
      (one, i) => JSON.stringify(one) !== JSON.stringify(was.boards[i]),
    );
    setAt((now) => ({
      board: changed >= 0 ? changed : Math.min(kOf(now), end),
    }));
  }, [look, play, end]);

  const pick = (id: string | null, part: string | null = null): void => {
    setPicked(id);
    setPart(part);
    if (between || play.read().ms !== null) toBoard(k);
  };
  /** A look that is put on shows its ending once, and the grid goes back to the board it was on. */
  const pickLook = (wears: string): void => {
    const next = Looks.dress(look, wears);
    edit(next);
    setPicked(null);
    setAt({ board: k });
    if (still) return;
    playAll(next, () => {
      play.seek(null);
      setAt({ board: k });
    });
  };
  const latestPick = useRef(pickLook);
  latestPick.current = pickLook;
  const onLook = useCallback((wears: string) => latestPick.current(wears), []);
  const wornColors = ((): string | null => {
    const all = new Set(
      look.things
        .filter((one) => one.look)
        .map(({ id }) => Looks.readOf<LookValue>(flat, id, "colors")),
    );
    const [one] = all;
    return all.size === 1 && typeof one === "string" ? one : null;
  })();
  const came = look.things.find((one) => one.look);

  const add = (drawn: string): void => {
    const id = newId();
    // What goes its own way is where it ends, on any board but the one people solve.
    const ends = k > 0 && drawn !== Looks.SQUARES && !Looks.isTraveler(drawn);
    edit(Looks.putOn(look, k, { id, drawn }, ends ? { state: 1 } : {}));
    setAt({ board: k });
    setPicked(id);
  };
  const addPattern = (): void => {
    const id = newId();
    edit(Looks.putPattern(look, k, id, words.parts.dots));
    setAt({ board: k });
    pick(id);
  };
  const takeOffPicked = (): void => {
    if (thing === undefined) return;
    edit(Looks.takeOff(look, k, thing.id));
    setPicked(null);
  };
  const takeBoard = (): void => {
    edit(Looks.takeAway(look, k));
    setAt({ board: Math.max(0, k - 1) });
  };
  const addBoard = (to: number): void => {
    const { ms } = play.read();
    const now = ms === null ? null : whereAt(scene, ms);
    const p =
      now !== null && now.k === to && now.p > 0.02 && now.p < 0.98
        ? now.p
        : 0.5;
    edit(Looks.addBetween(look, to, p, newId(), grid));
    setPicked(null);
    setAt({ board: to });
  };

  // ---- A hand, or the keyboard, on the grid
  const stroke = useRef<{
    readonly color: string | null;
    readonly gesture: string;
  } | null>(null);
  const dab = (cell: number): void => {
    const s = stroke.current;
    if (s === null || thing === undefined) return;
    // The stroke may be ahead of what was last drawn.
    const now = studio.read().document.look ?? Looks.BARE;
    const key = Looks.squareKey(thing.id, grid, cell);
    if (Looks.read(Looks.flatOf(now, k), key) === s.color) return;
    edit(Looks.setOn(now, k, { [key]: s.color }), s.gesture);
  };
  const colorAt = (cell: number): string | null =>
    thing === undefined
      ? null
      : Looks.read<string | null>(flat, Looks.squareKey(thing.id, grid, cell));
  const pressLetter = (cell: number): void => {
    if (board.letters.has(cell))
      edit(Looks.pressLetter(look, k, Looks.placeIn(grid, cell)));
  };
  /** The topmost thing at a point, in squares. */
  const under = (x: number, y: number, cell: number | null): string | null => {
    const black = cell !== null && board.puzzle.blocks.has(cell);
    for (const one of [...Looks.thingsOn(look, flat)].reverse()) {
      const { id, drawn } = one;
      if (drawn === Looks.SQUARES) {
        if (
          cell !== null &&
          Looks.read(flat, Looks.squareKey(id, grid, cell)) !== null
        )
          return id;
        continue;
      }
      const f = frameOn(one, flat, grid);
      if (x < f.x || y < f.y || x > f.x + f.w || y > f.y + f.h) continue;
      // In its banks a river is where the black squares are, and so are leaves.
      const flooded = Looks.readOf<number>(flat, id, "state") > 0.2;
      const isHere =
        one.pattern?.over === "open"
          ? !black
          : black || Looks.canMove(drawn) || (drawn === "river" && flooded);
      if (!isHere) continue;
      return id;
    }
    return k > 0 && cell !== null && board.letters.has(cell) ? LETTERS : null;
  };
  /** A press picks what is there, and of a pattern the part that was pressed. */
  const pickAt = (x: number, y: number, cell: number | null): void => {
    const id = under(x, y, cell);
    const one = look.things.find((thing) => thing.id === id);
    pick(
      id,
      one?.pattern === undefined
        ? null
        : (Looks.partUnder(
            one,
            grid,
            [x, y],
            Looks.readOf<number>(flat, one.id, "state"),
          ) ?? BACKGROUND),
    );
  };
  const hit = (
    e: PointerEvent,
  ): { x: number; y: number; cell: number | null } => {
    const box = gridRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - box.left) / box.width) * grid.cols,
      y: ((e.clientY - box.top) / box.height) * grid.rows,
      cell: squareAt(grid, box, e.clientX, e.clientY)?.square ?? null,
    };
  };
  const swipe = useRef<{
    readonly x: number;
    readonly ms: number;
    moved: boolean;
    at: number;
    speed: number;
    last: number;
  } | null>(null);
  const stopped = useRef(false);
  const hand = {
    onPointerDown: (e: PointerEvent<HTMLElement>): void => {
      if (e.button !== 0) return;
      gridRef.current?.focus({ preventScroll: true });
      // The press that stops the ending does nothing else.
      stopped.current = playing;
      if (playing) return stop();
      const { cell } = hit(e);
      if (cell !== null) setCursor(cell);
      if (painting && !disabled) {
        if (cell === null) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        stroke.current = {
          color: colorAt(cell) === paint ? null : paint,
          gesture: `stroke ${e.timeStamp}`,
        };
        return dab(cell);
      }
      if (e.pointerType !== "touch") return;
      // A finger goes from board to board, and through how one becomes the next on its way.
      e.currentTarget.setPointerCapture(e.pointerId);
      swipe.current = {
        x: e.clientX,
        ms: play.read().ms ?? scene.starts[k]!,
        moved: false,
        at: e.timeStamp,
        speed: 0,
        last: e.clientX,
      };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>): void => {
      if (stroke.current !== null) {
        const { cell } = hit(e);
        if (cell !== null) dab(cell);
        return;
      }
      const s = swipe.current;
      if (s === null) return;
      const by = s.x - e.clientX;
      if (!s.moved && Math.abs(by) < SWIPE_FROM) return;
      s.moved = true;
      s.speed = (s.last - e.clientX) / Math.max(1, e.timeStamp - s.at);
      [s.last, s.at] = [e.clientX, e.timeStamp];
      const from = whereAt(scene, s.ms).k;
      const to = by > 0 ? Math.min(end, from + 1) : from;
      const long = Math.max(1, scene.times[to]!);
      const width = gridRef.current!.clientWidth;
      play.seek(
        Math.min(scene.length, Math.max(0, s.ms + (by / width) * 1.2 * long)),
      );
    },
    onPointerUp: (e: PointerEvent<HTMLElement>): void => {
      const s = swipe.current;
      swipe.current = null;
      if (stopped.current) {
        stopped.current = false;
        return;
      }
      if (stroke.current !== null) {
        stroke.current = null;
        return;
      }
      if (s?.moved === true) {
        const now = whereAt(scene, play.read().ms ?? 0);
        if (now.p >= 1) return toBoard(now.k);
        const on = Math.abs(s.speed) > 0.3 ? s.speed > 0 : now.p > 0.5;
        if (!on) return toBoard(now.k - 1);
        return play.play(play.read().ms ?? 0, scene.starts[now.k]!, () =>
          toBoard(now.k),
        );
      }
      if (painting || e.button !== 0) return;
      const { x, y, cell } = hit(e);
      if (lettering && !disabled && cell !== null && board.letters.has(cell))
        return pressLetter(cell);
      pickAt(x, y, cell);
    },
    onPointerCancel: (): void => {
      swipe.current = null;
      stroke.current = null;
    },
  };
  const onGridKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target !== e.currentTarget)
      return;
    const { rows, cols } = grid;
    const [dx, dy] = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[e.key] ?? [0, 0];
    if (dx !== 0 || dy !== 0) {
      e.preventDefault();
      const [x, y] = [(cursor % cols) + dx!, Math.floor(cursor / cols) + dy!];
      if (x >= 0 && y >= 0 && x < cols && y < rows) setCursor(y * cols + x);
      return;
    }
    const acts = e.key === "Enter" || (e.key === " " && mode !== "pick");
    if (!acts) return;
    e.preventDefault();
    if (playing) return stop();
    if (disabled) return;
    if (painting) {
      stroke.current = {
        color: colorAt(cursor) === paint ? null : paint,
        gesture: `stroke ${e.timeStamp}`,
      };
      dab(cursor);
      stroke.current = null;
    } else if (lettering) pressLetter(cursor);
    else pickAt((cursor % cols) + 0.5, Math.floor(cursor / cols) + 0.5, cursor);
  };

  // ---- Keys for the whole step
  const keys = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const on = e.target instanceof HTMLElement ? e.target : null;
    if (preview || e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      on?.closest("input, textarea, [role=menu], [role=dialog]") != null ||
      window.document.querySelector("[role=dialog], [role=menu]") !== null
    )
      return;
    const isButton = on?.closest("button, [role=slider]") != null;
    if (e.key === " " && !isButton) {
      e.preventDefault();
      if (scene.length > 0) playOrStop();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      if (disabled) return;
      e.preventDefault();
      if (thing !== undefined) takeOffPicked();
      else if (!between && picked === null && k > 0 && k < end) takeBoard();
    } else if (e.key === "Escape") {
      if (playing) stop();
      else if (between) toBoard(k);
      else setPicked(null);
    }
  };
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent): void => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // The step is come to by its grid, as every step is.
  useEffect(() => gridRef.current?.focus({ preventScroll: true }), []);
  // On a phone what is picked is come to from its top.
  const side = useRef<HTMLDivElement>(null);
  const about = between ? `to ${k}` : (picked ?? "");
  useEffect(() => {
    // In braces: a browser may answer a scroll with a promise, and React calls whatever an effect returns.
    side.current?.scrollTo?.(0, 0);
  }, [about]);

  // ---- In words
  const title = document.meta.title.trim();
  const lit = useMemo(
    () => new Set(Looks.litOn(Looks.litOf(flat), grid)?.cells),
    [flat, grid],
  );
  const colored = useMemo(() => {
    const all = new Map<number, string>();
    for (const { id, drawn } of Looks.thingsOn(look, flat))
      if (drawn === Looks.SQUARES)
        for (const [key, color] of Looks.squaresOf(flat, id)) {
          const { row, col } = Looks.squareOfKey(key)!;
          all.set(row * grid.cols + col, color);
        }
    return all;
  }, [look, flat, grid]);
  const names = useMemo(
    () =>
      grid.squares.map((square, i) => {
        const color = colored.get(i);
        return [
          square.kind === "open"
            ? board.puzzle.numbers.get(i)?.toString()
            : undefined,
          square.kind === "open"
            ? (board.letters.get(i) ?? gridWords.square.blank)
            : gridWords.square.blackSquare,
          color !== undefined &&
            words.paint.colored({ color: paintName(color) }),
          lit.has(i) && words.letters.shines,
        ]
          .filter(Boolean)
          .join(", ");
      }),
    [grid, board, colored, lit],
  );
  const line = Looks.litOn(Looks.litOf(flat), grid)?.line;
  const shownK = playing && passing !== null ? passing : k;
  const empty = scene.length === 0;

  return (
    <div
      className="sl-step"
      data-picked={(picked !== null && !between) || undefined}
      data-between={between || undefined}
      data-stacked={tabs !== undefined || narrow || undefined}
    >
      <div className="sl-center">
        <LookBoard
          scene={scene}
          play={play}
          k={k}
          grid={gridRef}
          label={
            title === ""
              ? boardName(look, k)
              : `${title}, ${boardName(look, k)}`
          }
          names={names}
          cursor={Math.min(cursor, grid.squares.length - 1)}
          steady={holding}
          mode={mode}
          onKeyDown={onGridKey}
          hand={hand}
        >
          {thing !== undefined &&
            Looks.canMove(thing.drawn) &&
            !running &&
            !disabled && (
              <Handles
                key={thing.id}
                label={words.things.move({ name: thingName(thing) })}
                frame={frameOn(thing, flat, grid)}
                grid={grid}
                onHold={setHolding}
                onFrame={(frame, gesture) =>
                  setOn(
                    Looks.keyOf(thing.id, "frame"),
                    { x: frame.x, y: frame.y, w: frame.w, h: frame.h },
                    gesture,
                  )
                }
              />
            )}
        </LookBoard>
        <p className="sl-line" aria-hidden>
          {!playing && line}
        </p>
      </div>
      {tabs}

      <div className="sl-foot">
        <Button
          variant="secondary"
          size="icon-lg"
          disabled={empty}
          aria-label={playing ? words.play.stop : words.play.ending}
          onClick={playOrStop}
        >
          {playing ? <StopIcon /> : <PlayIcon />}
        </Button>
        <Strip
          scene={late}
          play={play}
          at={playing && !between ? { board: shownK } : at}
          disabled={disabled}
          onBoard={(to) => {
            if (
              picked !== null &&
              picked !== LETTERS &&
              !Looks.isThere(Looks.flatOf(look, to), picked)
            )
              setPicked(null);
            toBoard(to);
          }}
          onStep={toStep}
          onScrub={seek}
          onLook={setLook}
          onAdd={addBoard}
        />
        <Button
          variant="ghost"
          size="lg"
          onClick={() => {
            stop();
            setPreview(true);
          }}
        >
          <DesktopIcon />
          <span>{words.preview.show}</span>
        </Button>
      </div>

      <div ref={side} className="sl-sides">
        <aside className="sl-left" aria-label={words.looks}>
          <LookCards
            board={board}
            chosen={look.wears ?? null}
            disabled={disabled}
            onPick={onLook}
          />
          {came !== undefined && (
            <div className="sl-worn">
              {came.drawn === "river" && board.puzzle.blocks.size === 0 && (
                <p className="sl-hint">{words.riverNeedsSquares}</p>
              )}
              <ColorChoice
                drawn={came.drawn}
                value={wornColors}
                onPick={(colors) => edit(Looks.recolor(look, k, colors))}
              />
              <Button
                variant="quietLink"
                disabled={disabled}
                onClick={() => {
                  setPicked(null);
                  edit(Looks.undress(look));
                }}
              >
                {words.noLook}
              </Button>
            </div>
          )}
          <OnBoard
            scene={late}
            k={Math.min(k, late.look.boards.length - 1)}
            picked={between ? null : picked}
            disabled={disabled}
            onPick={pick}
            onOrder={(id, to, gesture) =>
              edit(Looks.putAt(look, id, to), `order ${gesture}`)
            }
            onPutBack={(id) =>
              edit(Looks.followAgain(look, k, Looks.keyOf(id, "shown")))
            }
            onHide={(hidden) =>
              setOn(Looks.keyOf(Looks.BOARD, "hidden"), hidden)
            }
            onSquares={() => add(Looks.SQUARES)}
            onDrawing={add}
            onPattern={mayDescribe ? addPattern : undefined}
          />
        </aside>
        <aside className="sl-right">
          {picked !== null && !between && (
            <span className="sl-close">
              <Button
                variant="ghost"
                size="icon"
                aria-label={words.things.close({
                  name:
                    thing === undefined ? words.letters.name : thingName(thing),
                })}
                onClick={() => setPicked(null)}
              >
                <Cross2Icon />
              </Button>
            </span>
          )}
          {between ? (
            <StepPanel
              key={look.boards[k]!.id}
              scene={scene}
              k={k}
              playing={playing}
              disabled={disabled}
              onPlay={() => (playing ? stop() : toStep(k))}
              onTime={(ms) => {
                setLook(Looks.setTime(look, k, ms), `time ${k}`);
                play.seek(
                  Looks.startOf(studio.read().document.look ?? look, k, grid),
                );
              }}
              onWhen={(of, when, gesture) => {
                setLook(
                  Looks.setWhen(look, k, of, when, grid),
                  `when ${of} ${gesture}`,
                );
              }}
              onWay={(of, way) => setLook(Looks.setWay(look, k, of, way))}
              onUsual={() => setLook(Looks.usualTimes(look, k))}
              onAdd={() => addBoard(k)}
              onDone={() =>
                toStep(k, studio.read().document.look ?? Looks.BARE)
              }
            />
          ) : thing !== undefined ? (
            <ThingPanel
              key={thing.id}
              look={look}
              grid={grid}
              k={k}
              thing={thing}
              paint={paint}
              part={part}
              disabled={disabled}
              onPaint={setPaint}
              onLook={edit}
              onSet={(property, value, gesture) =>
                setOn(Looks.keyOf(thing.id, property), value, gesture)
              }
              onName={(name) =>
                edit(Looks.nameThing(look, thing.id, name), `name ${thing.id}`)
              }
              onTakeOff={takeOffPicked}
              onOrder={(to) => edit(Looks.putAt(look, thing.id, to))}
              onUndo={(one) => edit(one.undo(look))}
              onBoth={() => edit(Looks.useBefore(look, k, thing.id))}
            />
          ) : lettering ? (
            <LettersPanel
              scene={scene}
              k={k}
              disabled={disabled}
              onLit={(to) => setOn(Looks.keyOf(Looks.BOARD, "lit"), to, "line")}
              onUndo={(one) => edit(one.undo(look))}
            />
          ) : (
            <BoardPanel
              scene={scene}
              k={k}
              quiet={colored.size > 0}
              disabled={disabled}
              onSet={(property, value) =>
                setOn(Looks.keyOf(Looks.BOARD, property), value)
              }
              onHold={(ms) => edit(Looks.setHold(look, k, ms), `hold ${k}`)}
              onCopy={() => {
                edit(Looks.copyBoard(look, k, newId()));
                setAt({ board: k === end ? k : k + 1 });
              }}
              onTakeAway={takeBoard}
            />
          )}
        </aside>
      </div>
      {preview && (
        <Preview
          scene={scene}
          title={title}
          onClose={() => setPreview(false)}
        />
      )}
    </div>
  );
}
