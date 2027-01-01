// The stage's board (design/post-game/ENDGAME-SURFACE.md section 4): how a square is drawn
// while the play, a step or a word detail has the board. It follows every CrosswordGrid
// convention (one 36-unit SVG square, flat row-major index, the --cell-*, --stroke,
// --board-frame, --letter and --clue-number paint tokens) and is painted imperatively: React
// renders the structure once per grid, then playback writes straight to the squares that
// changed. 441 squares at 60 frames a second is a handful of attribute writes, never a render.
//
// What a square can show:
//   empty             the bare square
//   a correct letter  the letter over a wash of the square's owner's colour, whoever typed
//                     the standing letter
//   a wrong letter    the letter inside a ring in the typist's colour, no wash
// A letter written by hand is drawn so where it is the one that stands in the finished board. One
// that was written over since is in print: what was written then is not the board's to know.
// Right and wrong differ by fill against ring. Identity colours are the only chroma; nothing
// borrows red. The board is excluded from session capture, as the solve board is (INV-6).
import { paintRebus } from "../grid/parts/rebusFace";
import { useHands } from "../grid/hands";
import { HandLetter } from "../grid/parts/HandLetter";
import { SquareValue } from "../grid/parts/SquareValue";
import { PLACE } from "../grid/corners";
import { outlinePath, squaresPath } from "../grid/paths";
import { squareAt, UNIT, viewBoxOf, xOf, yOf } from "../grid/units";
import {
  forwardRef,
  memo,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import type { Puzzle } from "../domain/types";
import { WASH_ALPHA } from "../ui/mosaicReveal";
import { ShadedCircle } from "../grid/parts/ShadedCircle";
import type { PlayLog } from "./playLog";
import type { Keystroke } from "./wire";

const FLASH_POOL = 10;
/** The flash: the actor's colour over the square at this opacity, fading out. */
const FLASH_ALPHA = 0.9;
const FLASH_MS = 300;
/** More keystrokes than this in one frame is a jump, and a jump does not flash. */
const FLASH_MOST = 3;

export interface StageBoardApi {
  /** Paint the whole board at a log position, touching only what changed since last time.
   * With `flash`, a keystroke that erased a letter or landed on another person's shows whose
   * hand it was; a scrub or a jump passes false. */
  paint(pos: number, flash: boolean): void;
  /** Paint one square from the keystroke standing in it (null clears it). */
  set(cell: number, ev: Keystroke | null): void;
  /** Forget what is painted, so the next paint is whole (the colours changed, or a word
   * detail painted squares on its own). */
  invalidate(): void;
  /** The actor's colour over one square, fading. */
  flash(cell: number, userId: string): void;
  /** Outline these squares in ink, taken together, and veil every other white square: a
   * little by default, a lot when `strong` (a word replaying alone). `veil` false outlines
   * alone, as in play, where the outline is the highlight. Null lifts it. */
  spotlight(
    cells: readonly number[] | null,
    strong?: boolean,
    veil?: boolean,
  ): void;
  /** Light one person's squares in their colour and step every other white square back, letters and
   * all (endgame/personalities). Null puts the board back. How it looks is personalities.css. */
  light(cells: ReadonlySet<number> | null, color?: string): void;
  /** While true, squares change with no fade: the finger is driving. */
  setInstant(on: boolean): void;
  /** At rest the pick dots show; anywhere else they do not. */
  setRest(on: boolean): void;
  /** The image's spoken label: the moment the board shows. */
  setLabel(label: string): void;
  cellAt(clientX: number, clientY: number): number | null;
}

interface Props {
  puzzle: Puzzle;
  /** The keystrokes, when this person has them. Without them the board is the finished
   * letters and nothing else, since who placed what is not theirs to see. */
  log: PlayLog | null;
  /** The finished board's letters from the game view, for a board with no keystrokes. */
  letters?: ReadonlyMap<number, string> | undefined;
  /** A person's identity colour on the current ground. */
  colorOf: (userId: string | null) => string;
  /** The squares that carry a pick dot at rest. */
  dots: ReadonlySet<number>;
  /** True when a press on the board does something. */
  interactive: boolean;
  label: string;
}

// A rebus entry sets on the solve board's type ladder (design/solve/REBUS.md R20, R24).

export const StageBoard = memo(
  forwardRef<StageBoardApi, Props>(function StageBoard(
    { puzzle, log, letters, colorOf, dots, interactive, label },
    ref,
  ) {
    const svgRef = useRef<SVGSVGElement>(null);
    const nodes = useRef<{
      wash: (SVGRectElement | null)[];
      ring: (SVGRectElement | null)[];
      text: (SVGTextElement | null)[];
      hand: (SVGPathElement | null)[];
      cache: string[];
      flash: SVGRectElement[];
      flashNext: number;
      index: number;
    }>({
      wash: [],
      ring: [],
      text: [],
      hand: [],
      cache: [],
      flash: [],
      flashNext: 0,
      index: -1,
    });
    const { cols, rows } = puzzle;
    const hands = useHands();
    // Kept in a ref so the imperative API always paints with the current rules.
    const rules = useRef({ log, colorOf, puzzle });
    rules.current = { log, colorOf, puzzle };

    const api = useMemo<StageBoardApi>(() => {
      const n = nodes.current;
      const set = (cell: number, ev: Keystroke | null): void => {
        const { log: playLog, colorOf: color } = rules.current;
        let key = "";
        let fill = "";
        let ring = "";
        let value = "";
        let written = false;
        if (ev !== null && ev.value !== null) {
          // A correct letter wears its square's owner, whoever typed the standing letter.
          if (ev.correct) fill = color(playLog?.ownerOf(cell) ?? ev.userId);
          else ring = color(ev.userId);
          value = ev.value;
          written =
            n.hand[cell] !== undefined &&
            (playLog === null || ev === playLog.standing(cell, playLog.count));
          key = `${value}|${fill}|${ring}|${written}`;
        }
        if (n.cache[cell] === key) return;
        n.cache[cell] = key;
        const wash = n.wash[cell];
        const ringEl = n.ring[cell];
        const text = n.text[cell];
        if (!wash || !ringEl || !text) return;
        if (fill) wash.setAttribute("fill", fill);
        wash.style.opacity = fill ? String(WASH_ALPHA) : "0";
        if (ring) ringEl.setAttribute("stroke", ring);
        ringEl.style.opacity = ring ? "1" : "0";
        const hand = n.hand[cell];
        if (hand) {
          hand.style.display = written ? "" : "none";
          text.style.display = written ? "none" : "";
        }
        if (text.dataset["value"] !== value) {
          text.dataset["value"] = value;
          paintRebus(
            text,
            value,
            Number(text.dataset["x0"]),
            Number(text.dataset["y0"]),
          );
        }
      };
      const flash = (cell: number, userId: string): void => {
        const el = n.flash[n.flashNext % FLASH_POOL];
        n.flashNext += 1;
        if (!el) return;
        const { colorOf: color, puzzle: p } = rules.current;
        el.setAttribute("x", String(xOf(p, cell)));
        el.setAttribute("y", String(yOf(p, cell)));
        el.setAttribute("fill", color(userId));
        el.getAnimations().forEach((a) => a.cancel());
        el.animate([{ opacity: FLASH_ALPHA }, { opacity: 0 }], {
          duration: FLASH_MS,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        });
      };
      return {
        set,
        flash,
        invalidate() {
          n.index = -1;
        },
        paint(pos, withFlash) {
          const { log: playLog, puzzle: p } = rules.current;
          if (playLog === null) return;
          const index = playLog.indexAt(pos);
          if (n.index < 0) {
            const total = p.cols * p.rows;
            for (let cell = 0; cell < total; cell++)
              if (!p.blocks.has(cell)) set(cell, playLog.standing(cell, index));
          } else if (index !== n.index) {
            for (const cell of playLog.touched(n.index, index))
              set(cell, playLog.standing(cell, index));
            // Forward, a few at a time: show whose hand it was when a letter is erased or
            // written over. A scrub or a jump skips this; it would be noise.
            if (withFlash && index > n.index && index - n.index <= FLASH_MOST)
              for (let i = n.index; i < index; i++) {
                const e = playLog.events[i] as Keystroke;
                const before = playLog.standing(e.cell, i);
                if (
                  before !== null &&
                  (e.value === null || before.userId !== e.userId)
                )
                  flash(e.cell, e.userId);
              }
          }
          n.index = index;
        },
        spotlight(cells, strong, veiled = true) {
          const svg = svgRef.current;
          if (!svg) return;
          const p = rules.current.puzzle;
          const veil = svg.querySelector<SVGPathElement>("[data-veil]");
          const outline = svg.querySelector<SVGPathElement>("[data-outline]");
          if (!veil || !outline) return;
          if (cells === null || cells.length === 0) {
            veil.style.opacity = "0";
            outline.style.opacity = "0";
            return;
          }
          const lit = new Set(cells);
          // Black squares keep their full weight; only the white squares step back.
          const hole =
            `M0 0H${p.cols * UNIT}V${p.rows * UNIT}H0Z` +
            squaresPath(p, p.blocks) +
            squaresPath(p, lit);
          veil.setAttribute("d", hole);
          veil.toggleAttribute("data-strong", strong === true);
          veil.style.opacity = veiled ? "1" : "0";
          outline.setAttribute("d", outlinePath(p, lit));
          outline.style.opacity = "1";
        },
        light(cells, color) {
          const svg = svgRef.current;
          if (!svg) return;
          svg.toggleAttribute("data-lit", cells !== null);
          if (color !== undefined) svg.style.setProperty("--lit", color);
          n.wash.forEach((wash, cell) =>
            wash?.parentElement?.toggleAttribute(
              "data-on",
              cells !== null && cells.has(cell),
            ),
          );
        },
        setInstant(on) {
          svgRef.current?.toggleAttribute("data-instant", on);
        },
        setRest(on) {
          svgRef.current?.toggleAttribute("data-rest", on);
        },
        setLabel(text) {
          svgRef.current?.setAttribute("aria-label", text);
        },
        cellAt(clientX, clientY) {
          const svg = svgRef.current;
          if (!svg) return null;
          const p = rules.current.puzzle;
          const hit = squareAt(
            p,
            svg.getBoundingClientRect(),
            clientX,
            clientY,
          );
          return hit === null || p.blocks.has(hit.square) ? null : hit.square;
        },
      };
    }, []);
    useImperativeHandle(ref, () => api, [api]);

    // Collect the per-square nodes once the structure exists. A new grid or a new log starts
    // from the finished board; new colours repaint what stands.
    useLayoutEffect(() => {
      const svg = svgRef.current;
      if (!svg) return;
      const n = nodes.current;
      n.wash = [];
      n.ring = [];
      n.text = [];
      n.hand = [];
      n.cache = [];
      svg.querySelectorAll<SVGRectElement>("[data-wash]").forEach((el) => {
        n.wash[Number(el.dataset["wash"])] = el;
      });
      svg.querySelectorAll<SVGRectElement>("[data-ring]").forEach((el) => {
        n.ring[Number(el.dataset["ring"])] = el;
      });
      svg.querySelectorAll<SVGTextElement>("[data-letter]").forEach((el) => {
        n.text[Number(el.dataset["letter"])] = el;
      });
      svg.querySelectorAll<SVGPathElement>("[data-hand]").forEach((el) => {
        n.hand[Number(el.dataset["hand"])] = el;
      });
      n.flash = [...svg.querySelectorAll<SVGRectElement>("[data-flash]")];
      n.index = -1;
      if (log === null) return;
      // The letters and whose they are come up together, on the board's first frame: a colour fades only
      // from one moment of the play to the next. Reading the box settles the paint before it can fade.
      svg.toggleAttribute("data-first", true);
      api.paint(log.count, false);
      svg.getBoundingClientRect();
      svg.toggleAttribute("data-first", false);
    }, [api, puzzle, log, hands]);

    useLayoutEffect(() => {
      api.setLabel(label);
    }, [api, label]);

    const squares = useMemo(() => {
      const out = [];
      for (let cell = 0; cell < cols * rows; cell++) {
        const x = xOf(puzzle, cell);
        const y = yOf(puzzle, cell);
        const block = puzzle.blocks.has(cell);
        const number = puzzle.numbers.get(cell);
        // Without keystrokes the letters are the game view's, drawn once and left alone.
        const still = log === null ? (letters?.get(cell) ?? "") : "";
        const hand = hands.get(cell);
        out.push(
          <g key={cell}>
            <rect
              x={x}
              y={y}
              width={UNIT}
              height={UNIT}
              fill={block ? "var(--cell-block)" : "var(--cell-default)"}
              stroke="var(--stroke)"
              strokeWidth={0.6}
            />
            {!block && (
              <>
                <rect
                  data-wash={cell}
                  className="eg-wash"
                  x={x + 0.3}
                  y={y + 0.3}
                  width={UNIT - 0.6}
                  height={UNIT - 0.6}
                  style={{ opacity: 0 }}
                />
                {puzzle.shadedCircles?.has(cell) && (
                  <ShadedCircle cell={cell} left={x} top={y} />
                )}
                <rect
                  data-ring={cell}
                  className="eg-wash"
                  x={x + 2.6}
                  y={y + 2.6}
                  width={UNIT - 5.2}
                  height={UNIT - 5.2}
                  rx={2}
                  fill="none"
                  strokeWidth={2.4}
                  style={{ opacity: 0 }}
                />
                {puzzle.circles.has(cell) && (
                  <circle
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
                    x={x + PLACE.number.x}
                    y={y + PLACE.number.y}
                    fontSize={PLACE.number.size}
                    fontWeight={PLACE.number.weight}
                    fill="var(--clue-number)"
                  >
                    {number}
                  </text>
                )}
                <SquareValue
                  value={still}
                  left={x}
                  top={y}
                  data-letter={cell}
                  data-x0={x}
                  data-y0={y}
                  data-value={still}
                  fill="var(--letter)"
                  {...(hand !== undefined && { style: { display: "none" } })}
                />
                {hand !== undefined && (
                  <HandLetter
                    path={hand.path}
                    value={
                      letters?.get(cell) ??
                      log?.standing(cell, log.count)?.value ??
                      ""
                    }
                    left={x}
                    top={y}
                    data-hand={cell}
                    fill="var(--letter)"
                  />
                )}
              </>
            )}
          </g>,
        );
      }
      return out;
    }, [puzzle, cols, rows, log, letters, hands]);

    const dotMarks = useMemo(
      () =>
        [...dots].map((cell) => (
          <circle
            key={cell}
            cx={xOf(puzzle, cell) + PLACE.pick.x}
            cy={yOf(puzzle, cell) + PLACE.pick.y}
            r={PLACE.pick.radius}
            fill="var(--letter)"
          />
        )),
      [dots, puzzle],
    );

    return (
      <svg
        ref={svgRef}
        className="board ph-no-capture eg-board"
        viewBox={viewBoxOf(puzzle)}
        role="img"
        data-interactive={interactive ? "" : undefined}
      >
        {squares}
        <g className="eg-dots">{dotMarks}</g>
        <path data-veil className="eg-veil" fillRule="evenodd" />
        {Array.from({ length: FLASH_POOL }, (_, i) => (
          <rect
            key={i}
            data-flash
            width={UNIT}
            height={UNIT}
            style={{ opacity: 0 }}
          />
        ))}
        <path
          data-outline
          className="eg-outline"
          fill="none"
          stroke="var(--letter)"
          strokeWidth={2.6}
          strokeLinecap="square"
        />
        <rect
          className="board-frame"
          x={1}
          y={1}
          width={cols * UNIT - 2}
          height={rows * UNIT - 2}
          fill="none"
          stroke="var(--board-frame)"
          strokeWidth={2}
        />
      </svg>
    );
  }),
);
