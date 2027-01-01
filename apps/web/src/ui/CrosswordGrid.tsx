// SVG crossword grid: DESIGN.md section 10 with the SP6 v2 pixel constants, promoted
// to spec baseline by Decision 2.1d-6. One cell is a 36-unit module scaled to fit;
// background precedence black square > current cell > check > active word >
// teammate-here > default; teammate presence anchors to the cell's bottom-right,
// clear of the top-left clue number (DESIGN section 10, owner-approved Wave 2.1d).
// A maker's picture lies between the bare squares and all of these (art/).
// The active word derives from the engine's wordBounds, and the conflict flash
// (Decision 2.1d-1) renders as a 300 ms ease-out fade of the writer's color.
import { useId, useMemo, useRef } from "react";
import type { MouseEvent, PointerEvent, ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { wordBounds } from "@crossy/engine";
import type { Direction, Grid } from "@crossy/engine";
import type { Selection } from "@crossy/typing";
import type { Puzzle } from "../domain/types";
import { recordAvatarLoadFailure } from "@/components/ui/avatar-load-failures";
import { useAvatarSource } from "@/components/ui/use-avatar-source";
import { ArtUnder, onlyPictures, useBoardArt } from "../art/BoardArt";
import { drawable } from "../art/pictures";
import { DrawnBoard } from "../art/drawn/DrawnBoard";
import { ShadedCircle } from "../grid/parts/ShadedCircle";
import type { DuckPhase } from "./duck";
import { duckedFill } from "./flareMarks";
import { yieldOf } from "./salience";
import type { BoardSalience } from "./useBoardSalience";
import { useHands } from "../grid/hands";
import { HandLetter } from "../grid/parts/HandLetter";
import { SquareValue } from "../grid/parts/SquareValue";
import { LETTER_STEP, PLACE } from "../grid/corners";
import { HOLD_MS, SLOP_PX } from "../grid/gestures";
import { linesBetween } from "../grid/paths";
import { UNIT, viewBoxOf, xOf, yOf } from "../grid/units";

// A stable default for the optional xref prop, so read-only surfaces (party view, demo) omit it.
const EMPTY: ReadonlySet<number> = new Set();

/** A teammate rendered in a cell: cursor arrow, avatar, and flash all use their color. */
export interface PresenceEntry {
  userId: string;
  initial: string;
  /**
   * The opaque avatar URL, or null (PROTOCOL.md §4). Once it loads the puck grows to the badge's
   * footprint and paints the photo inside a ring of `color`; when null, still loading, or on a load
   * error the r5 colored initial is the render.
   */
  avatarUrl: string | null;
  color: string;
  /** The ink of the initial on `color` (initialInk.ts). */
  ink: string;
  direction: Direction;
}

/**
 * A call to the room showing on this board (design/solve/FLARE.md F8): the called word's squares
 * wear `wash`, and each caller's square goes solid with their initial in the square's ink. While
 * `leaving`, every square paints its own ground again and the marks fade out on the transition.
 * The viewer's own square always keeps its own look.
 */
export interface BoardFlare {
  readonly word: readonly number[];
  /** The wash's paint (flareMarks.ts washFill). */
  readonly wash: string;
  /** Each caller's square: who, its solid paint, the ink on it and their initial. */
  readonly squares: ReadonlyMap<
    number,
    {
      readonly userId: string;
      readonly fill: string;
      readonly ink: string;
      readonly initial: string;
    }
  >;
  readonly leaving: boolean;
}

/**
 * The board's duck while one runs (F9, duck.ts): squares outside `forward` step back, their grounds
 * and the marks on them (numbers, other cursors, circles), never their letters. Down and held, they
 * are back; up, they return.
 */
export interface BoardDuck {
  readonly forward: ReadonlySet<number>;
  readonly phase: DuckPhase;
}

/** One conflict flash in flight: the writer's color fading over the cell. */
export interface FlashEntry {
  color: string;
  nonce: number;
}

/** One person's squares, lit while the board is stepped back and their place is pressed (around/): the
 * squares they filled wear their colour, and every other letter and cursor steps back. */
export interface BoardLit {
  readonly cells: ReadonlySet<number>;
  /** As painted on this ground (identityRoster.ts). */
  readonly color: string;
}

interface Props {
  puzzle: Puzzle;
  /** Null on read-only surfaces (the party view): no current cell, no active word. */
  selection: Selection | null;
  fills: ReadonlyMap<number, string>;
  presence: ReadonlyMap<number, readonly PresenceEntry[]>;
  flashes: ReadonlyMap<number, FlashEntry>;
  /** Cells of the clues the active clue references, painted faintly (DESIGN.md section 10).
   * Empty on read-only surfaces that carry no active clue (party view, demo). */
  xref?: ReadonlySet<number>;
  /** Squares whose letter renders pencil (D33), drawn in graphite. Empty on a solved board, which
   * renders every letter as ink, and on read-only surfaces. */
  pencil?: ReadonlySet<number>;
  /** Pencil mode is on (D33): the current square gains a graphite underline, so the next letter's
   * style shows where the eyes already are. */
  pencilMode?: boolean;
  /** A call to the room showing on this board (F8); absent on read-only surfaces. */
  flare?: BoardFlare | null;
  /** The board's duck while one runs (F9). */
  duck?: BoardDuck | null;
  /** The board stepped back from a clue that names another (design/solve/SALIENCE.md), or on its
   * way there or back; null at rest, which draws the board exactly as without it. */
  salience?: BoardSalience | null;
  /** The rebus entry being composed (design/solve/REBUS.md R7): its square draws the entry's
   * letters in place of its value, ringed. Null when none is open. */
  rebus?: { readonly cell: number; readonly letters: string } | null;
  /** One person's squares lit (around/); null at the board's own size. */
  lit?: BoardLit | null;
  onCellClick: (cell: number) => void;
  /** A finger held on a square, or a right click (design/solve/ASKING.md A1): `at` is the square on screen,
   * or the pointer's point. Absent where a square has no menu, and there both are left to the browser. */
  onCellMenu?:
    ((cell: number, by: "touch" | "pointer", at: DOMRect) => void) | undefined;
  onFlashEnd: (cell: number, nonce: number) => void;
  /** Bare squares and what lies on them are drawn by whoever draws this board, under it (art/ending/): a maker's
   * pictures, or boards that are drawn. */
  clear?: false | "pictures" | "drawn";
}

// Every background the grid paints. Each is read as `var(--cell-<role>)`, so each must be a
// board paint token in apps/web/TOKENS.md (src/tokens.test.ts holds this).
export const CELL_ROLES = [
  "block",
  "current",
  "wrong",
  "xref",
  "word",
  "teammate",
  "default",
] as const;
export type CellRole = (typeof CELL_ROLES)[number];

// Background precedence (SP6, DESIGN.md section 10):
// black square > current cell > check/cross-reference > active word > teammate-here > default.
// The cross-reference slot is live: a referenced cell outranks the active word, so where a
// referenced word crosses the active one the crossing cell paints xref, not word.
function cellRole(
  cell: number,
  puzzle: Puzzle,
  selection: Selection | null,
  activeWord: ReadonlySet<number>,
  teammateCells: ReadonlySet<number>,
  xref: ReadonlySet<number>,
): CellRole {
  if (puzzle.blocks.has(cell)) return "block";
  if (cell === selection?.cell) return "current";
  if (puzzle.wrong.has(cell)) return "wrong";
  if (xref.has(cell)) return "xref";
  if (activeWord.has(cell)) return "word";
  if (teammateCells.has(cell)) return "teammate";
  return "default";
}

/** One teammate on a square: the letter stepped clear, the direction arrow, and the puck. The puck is
 * the colored initial, with their photo painted over it once it loads; a null url, one still
 * loading, and one that failed all leave the initial (PROTOCOL.md §4). */
function PresenceStack({
  entry,
  clipId,
  x,
  y,
  letter,
}: {
  entry: PresenceEntry;
  clipId: string;
  x: number;
  y: number;
  letter: (shift: number) => ReactNode;
}) {
  const source = useAvatarSource(entry.avatarUrl);
  const puck = source === null ? PLACE.puck : PLACE.photo;
  const cx = x + puck.center;
  const cy = y + puck.center;
  const photoRadius = PLACE.photo.radius - PLACE.photo.ring;
  return (
    <>
      {letter(source === null ? LETTER_STEP.puck : LETTER_STEP.photo)}
      {/* One group, so a friend who steps back fades as one thing (SALIENCE.md Y9). */}
      <g className="presence">
        <g
          className="presence-mark"
          transform={`translate(${x + PLACE.arrow.x},${y + PLACE.arrow.y}) scale(${PLACE.arrow.scale})`}
          fill={entry.color}
        >
          <path d={PLACE.arrow[entry.direction]} />
        </g>
        <circle
          className="presence-mark"
          cx={cx}
          cy={cy}
          r={puck.radius}
          fill={entry.color}
        />
        <text
          className="presence-mark"
          x={cx}
          y={cy}
          fontSize={PLACE.puck.size}
          fontWeight={700}
          textAnchor="middle"
          dominantBaseline="central"
          fill={entry.ink}
        >
          {entry.initial}
        </text>
        {source !== null && entry.avatarUrl !== null && (
          <>
            <clipPath id={clipId}>
              <circle cx={cx} cy={cy} r={photoRadius} />
            </clipPath>
            <image
              className="presence-mark"
              href={source}
              x={cx - photoRadius}
              y={cy - photoRadius}
              width={photoRadius * 2}
              height={photoRadius * 2}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
              onError={() => {
                if (entry.avatarUrl !== null)
                  recordAvatarLoadFailure(entry.avatarUrl);
              }}
            />
          </>
        )}
      </g>
    </>
  );
}

/**
 * The menu of a square (design/solve/ASKING.md A1, A2). A finger that rests HOLD_MS without moving asks for
 * it, and the click its lift then makes is swallowed, so a hold never also turns the cursor. A move, a lift
 * or a second finger before then leaves a pan, a tap or a pinch. A right click asks at once.
 *
 * What browsers do by themselves on a long press: Android raises `contextmenu` for it, a moment before ours
 * or after, which counts as the one hold and is held back; iOS Safari raises none, and would select text or
 * show its callout, which `.board` turns off (styles.css).
 */
function useSquareMenu(onMenu: Props["onCellMenu"]) {
  const press = useRef<{
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const held = useRef<number | null>(null);
  // Safari and Firefox send a right click that does not say what pressed.
  const finger = useRef(false);

  const end = () => {
    if (press.current !== null) clearTimeout(press.current.timer);
    press.current = null;
  };

  return {
    handlers: (cell: number) => {
      if (onMenu === undefined) return {};
      const hold = (square: Element): void => {
        end();
        if (held.current === cell) return;
        held.current = cell;
        onMenu(cell, "touch", square.getBoundingClientRect());
      };
      return {
        onPointerDown: (e: PointerEvent<SVGRectElement>) => {
          end();
          finger.current = e.pointerType !== "mouse";
          held.current = null;
          if (!finger.current || !e.isPrimary || e.button !== 0) return;
          const square = e.currentTarget;
          const timer = setTimeout(() => hold(square), HOLD_MS);
          press.current = { x: e.clientX, y: e.clientY, timer };
        },
        onPointerMove: (e: PointerEvent<SVGRectElement>) => {
          const p = press.current;
          if (p === null) return;
          if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX.touch)
            end();
        },
        onPointerUp: end,
        onPointerCancel: end,
        onPointerLeave: end,
        onContextMenu: (e: MouseEvent<SVGRectElement>) => {
          e.preventDefault();
          const { pointerType } = e.nativeEvent as globalThis.PointerEvent;
          const byFinger = pointerType
            ? pointerType !== "mouse"
            : finger.current;
          if (byFinger) return hold(e.currentTarget);
          onMenu(cell, "pointer", new DOMRect(e.clientX, e.clientY, 0, 0));
        },
      };
    },
    /** True once, for the click that ends a hold on `cell`. */
    swallow: (cell: number): boolean => {
      if (held.current !== cell) return false;
      held.current = null;
      return true;
    },
  };
}

/** The active word: the wordBounds run through the cursor on the current axis. */
function activeWordCells(grid: Grid, selection: Selection | null): Set<number> {
  if (selection === null || grid.blocks.has(selection.cell)) return new Set();
  const { start, end } = wordBounds(grid, selection.direction, selection.cell);
  const stride = selection.direction === "across" ? 1 : grid.cols;
  const cells = new Set<number>();
  for (let cell = start; cell <= end; cell += stride) cells.add(cell);
  return cells;
}

export function CrosswordGrid({
  puzzle,
  fills,
  selection,
  presence,
  flashes,
  xref = EMPTY,
  pencil = EMPTY,
  pencilMode = false,
  flare = null,
  duck = null,
  salience = null,
  rebus = null,
  lit = null,
  onCellClick,
  onCellMenu,
  onFlashEnd,
  clear = false,
}: Props) {
  const { cols, rows } = puzzle;
  const pictures = useBoardArt();
  const hands = useHands();
  const art = clear === false ? pictures : null;
  const through = clear !== false || art !== null;
  const drawn = clear === "drawn" || (art !== null && !onlyPictures(art));
  const { blocks } = puzzle;
  const lines = useMemo(
    () => (drawn ? linesBetween({ cols, rows, blocks }) : ""),
    [drawn, cols, rows, blocks],
  );
  const described = useId();
  const menu = useSquareMenu(onCellMenu);
  const grid: Grid = { cols, rows, blocks: puzzle.blocks };
  const activeWord = activeWordCells(grid, selection);
  const teammateCells = new Set(presence.keys());
  const flareWord = flare === null ? EMPTY : new Set(flare.word);
  const ducking = duck !== null && duck.phase !== "up";
  // On the way forward the squares paint as they rest, and ease there (styles.css).
  const back = salience !== null && salience.stage !== "returning";
  // Clip ids are document-global: two boards on one page must not resolve each other's.
  const clipPrefix = `presence-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const cells = [];
  for (let cell = 0; cell < cols * rows; cell++) {
    const x = xOf(puzzle, cell);
    const y = yOf(puzzle, cell);
    const isBlock = puzzle.blocks.has(cell);
    const role = cellRole(
      cell,
      puzzle,
      selection,
      activeWord,
      teammateCells,
      xref,
    );
    const number = puzzle.numbers.get(cell);
    const composing = rebus !== null && rebus.cell === cell;
    const value = composing ? rebus.letters : fills.get(cell);
    // The flare's marks (F8): never on the viewer's own square, and gone while they leave.
    const own = cell === selection?.cell;
    const marked =
      flare !== null &&
      !own &&
      (flareWord.has(cell) || flare.squares.has(cell));
    const solid =
      flare !== null && marked && !flare.leaving
        ? flare.squares.get(cell)
        : undefined;
    const washed =
      flare !== null && marked && !flare.leaving && solid === undefined;
    const ducked = ducking && duck !== null && !duck.forward.has(cell);
    // A caller's own cursor on their called square is said once, by the square's initial.
    const here = (presence.get(cell) ?? []).filter(
      (p) => solid === undefined || p.userId !== solid.userId,
    );
    // A friend outside the forward squares gives up half; a linked entry's square comes forward
    // (SALIENCE.md Y6, Y7).
    const yields =
      salience !== null &&
      here.length > 0 &&
      yieldOf(salience.forward, [cell]) > 0;
    const linked = salience !== null && role === "xref";
    const letterInk =
      solid !== undefined
        ? solid.ink
        : // An entry being composed draws in the mode it will be written in (REBUS.md R7).
          (composing ? pencilMode : pencil.has(cell))
          ? linked && back && !washed
            ? "color-mix(in srgb, var(--letter) calc(var(--linked-pencil) * 100%), var(--letter-pencil))"
            : "var(--letter-pencil)"
          : "var(--letter)";
    const theirs = lit !== null && lit.cells.has(cell);
    // What is typed into an open entry is in print, whatever the square holds.
    const hand = composing ? undefined : hands.get(cell);
    // A single letter steps clear of a friend's puck by `shift`; a rebus narrows its lines to
    // clear the puck instead (REBUS.md R22).
    const letter = (shift: number) => {
      if (value === undefined || value === "" || isBlock) return null;
      if (hand !== undefined)
        return (
          <HandLetter
            path={hand.path}
            value={value}
            left={x + shift}
            top={y}
            className="cell-letter"
            data-letters={cell}
            // Its writer's colour says whose it is, except where something else is being said (D54): a guess is
            // graphite, and on a square in somebody's colour every letter is ink.
            fill={
              letterInk !== "var(--letter)" || washed || theirs
                ? letterInk
                : (hand.color ?? letterInk)
            }
          />
        );
      return (
        <SquareValue
          value={value}
          left={x + (value.length === 1 ? shift : 0)}
          top={y}
          narrow={shift !== 0}
          className="cell-letter"
          data-letters={cell}
          // Graphite is the only change a pencil letter makes (D33). Ink already sits at the
          // family's lightest cut (Schibsted Grotesk starts at 400), so there is no lighter
          // weight to drop to; the colour carries the difference. On a caller's solid square
          // the letter takes the square's ink (F8).
          fill={letterInk}
        />
      );
    };
    const coat =
      role === "teammate" && here[0] !== undefined
        ? `color-mix(in srgb, ${here[0].color} calc(var(--teammate-coat) * 100%), var(--cell-teammate))`
        : null;
    const ground = theirs
      ? `color-mix(in srgb, ${lit.color} 62%, var(--cell-default))`
      : solid !== undefined
        ? solid.fill
        : washed && flare !== null
          ? flare.wash
          : linked && back
            ? "color-mix(in srgb, var(--cell-current) calc(var(--linked-lamp) * 100%), var(--cell-default))"
            : coat !== null && yields && back
              ? `color-mix(in srgb, var(--cell-default) calc(var(--step-back) * 100%), ${coat})`
              : coat;

    // A square with nothing of its own on it lets the maker's picture through (art/).
    const bare =
      through &&
      ground === null &&
      !ducked &&
      (role === "default" || role === "block");

    cells.push(
      <g
        key={cell}
        data-over-art={(bare && !isBlock) || undefined}
        data-cell={cell}
        data-flare={
          flare !== null && marked
            ? flare.leaving
              ? "leaving"
              : "on"
            : undefined
        }
        data-ducked={ducked || undefined}
        data-yields={yields || undefined}
        data-linked={linked || undefined}
        data-lit={lit === null || isBlock ? undefined : theirs ? "on" : "off"}
      >
        <rect
          className="cell-ground"
          x={x}
          y={y}
          width={UNIT}
          height={UNIT}
          fill={`var(--cell-${role})`}
          // The lines are the open squares'. A picture runs over black ones that touch as over one.
          stroke={drawn || (isBlock && through) ? "none" : "var(--stroke)"}
          strokeWidth={0.6}
          data-square={isBlock ? undefined : cell}
          onClick={
            isBlock
              ? undefined
              : () => {
                  if (menu.swallow(cell)) return;
                  onCellClick(cell);
                }
          }
          {...(isBlock ? {} : menu.handlers(cell))}
          style={{
            cursor: isBlock ? "default" : "pointer",
            // A friend's square wears their own colour at --teammate-coat over --cell-teammate;
            // gold is the lamp on your own square. A coat of 0 (light) leaves --cell-teammate.
            // A call's wash or solid square takes the ground (F8); the duck takes the rest back
            // toward the room (F9).
            ...(bare ? { fill: "transparent" } : {}),
            ...(ducked
              ? { fill: duckedFill(ground ?? `var(--cell-${role})`) }
              : ground !== null
                ? { fill: ground }
                : {}),
          }}
        />
        {!isBlock && puzzle.shadedCircles?.has(cell) && (
          <ShadedCircle cell={cell} left={x} top={y} className="cell-mark" />
        )}
        {puzzle.circles.has(cell) && (
          <circle
            className="cell-mark"
            cx={x + UNIT / 2}
            cy={y + UNIT / 2}
            r={UNIT / 2.1}
            fill="none"
            stroke="var(--circle)"
            strokeWidth={0.8}
          />
        )}
        {number !== undefined && (
          <text
            className="cell-mark"
            x={x + PLACE.number.x}
            y={y + PLACE.number.y}
            fontSize={PLACE.number.size}
            fontWeight={PLACE.number.weight}
            fill={solid !== undefined ? solid.ink : "var(--clue-number)"}
          >
            {number}
          </text>
        )}
        {/* A single teammate's stack places the letter itself: its step depends on the photo. */}
        {here.length !== 1 &&
          letter(here.length > 1 || solid !== undefined ? LETTER_STEP.puck : 0)}
        {/* The caller's initial on their square, where their cursor's puck sits (F8). */}
        {solid !== undefined && (
          <text
            data-flare-initial
            className="flare-initial"
            x={x + PLACE.puck.center}
            y={y + PLACE.puck.center}
            fontSize={9}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="central"
            fill={solid.ink}
            pointerEvents="none"
          >
            {solid.initial}
          </text>
        )}
        {composing && (
          // The square being composed wears an inset ring, so the eye ties it to the entry
          // standing beside it (REBUS.md R7).
          <rect
            data-rebus-square={cell}
            x={x + 1.25}
            y={y + 1.25}
            width={UNIT - 2.5}
            height={UNIT - 2.5}
            fill="none"
            // The board's focus gold: an open entry is where the keys go (styles.css .board-frame).
            stroke="var(--color-focus-ring)"
            strokeWidth={2.5}
            pointerEvents="none"
          />
        )}
        {pencilMode && cell === selection?.cell && !isBlock && !composing && (
          <rect
            data-pencil-underline={cell}
            x={x + 9}
            y={y + 34}
            width={UNIT - 18}
            height={1.5}
            rx={0.75}
            fill="var(--letter-pencil)"
            pointerEvents="none"
          />
        )}
        {here.length === 1 && here[0] && (
          <PresenceStack
            entry={here[0]}
            clipId={`${clipPrefix}-${cell}`}
            x={x}
            y={y}
            letter={letter}
          />
        )}
        {here.length > 1 && (
          <g className="presence">
            <circle
              className="presence-mark"
              cx={x + PLACE.badge.center}
              cy={y + PLACE.badge.center}
              r={PLACE.badge.radius}
              fill="var(--presence-badge)"
            />
            <text
              className="presence-mark"
              x={x + PLACE.badge.center}
              y={y + PLACE.badge.center}
              fontSize={PLACE.badge.size}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--presence-avatar-fg)"
            >
              {here.length}
            </text>
          </g>
        )}
      </g>,
    );
  }

  // Conflict flashes paint above everything: the cell fills with the writer's color
  // at full opacity and fades to transparent over 300 ms, ease-out, leaving the new
  // letter (Decision 2.1d-1; PROTOCOL.md section 8).
  const flashRects = [];
  for (const [cell, flash] of flashes) {
    const x = xOf(puzzle, cell);
    const y = yOf(puzzle, cell);
    flashRects.push(
      <rect
        key={`${cell}:${flash.nonce}`}
        className="conflict-flash"
        x={x}
        y={y}
        width={UNIT}
        height={UNIT}
        fill={flash.color}
        pointerEvents="none"
        onAnimationEnd={() => onFlashEnd(cell, flash.nonce)}
      />,
    );
  }

  const pictured = drawable(puzzle.art);
  const board = (
    // ph-no-capture is the INV-6 belt: board letters converge on the solution, so nothing
    // under this node may ride an analytics event. PostHog autocapture skips the subtree
    // (session replay is disabled outright at init; see ANALYTICS.md).
    <svg
      className="board ph-no-capture"
      data-duck={duck?.phase}
      data-salience={salience?.stage}
      viewBox={viewBoxOf(puzzle)}
      role="img"
      aria-label={Copy.solve.grid.name({ cols, rows })}
      aria-describedby={pictured.length > 0 ? described : undefined}
      // A picture may pass the grid's edge.
      style={art === null ? undefined : { overflow: "visible" }}
    >
      {/* Said with Plain grid on too: whoever cannot see the picture loses nothing by it. */}
      {pictured.length > 0 && (
        <desc id={described}>
          {pictured.map(({ alt }) => alt ?? Copy.solve.grid.picture).join(" ")}
        </desc>
      )}
      {art !== null && onlyPictures(art) && (
        <ArtUnder cols={cols} rows={rows} blocks={puzzle.blocks} art={art} />
      )}
      {cells}
      {drawn && (
        // A drawing may round a corner into an open square, and no line crosses it there.
        <path
          data-lines
          d={lines}
          fill="none"
          stroke="var(--stroke)"
          strokeWidth={0.6}
        />
      )}
      {flashRects}
      {/* The v2 outer frame: a quiet 2-unit rule closing the board (border-width-2 in the
          kit). Painted last so it sits over the cell hairlines; turns gold on keyboard
          focus of the wrapper (styles.css) in place of a halo ring. */}
      <rect
        className="board-frame"
        x={1}
        y={1}
        width={cols * UNIT - 2}
        height={rows * UNIT - 2}
        fill="none"
        stroke="var(--board-frame)"
        strokeWidth={2}
        pointerEvents="none"
      />
    </svg>
  );
  if (art === null || !drawn) return board;
  return (
    <>
      <DrawnBoard cols={cols} rows={rows} blocks={puzzle.blocks} art={art} />
      {board}
    </>
  );
}
