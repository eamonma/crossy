// The Studio's board (design/studio/GRID.md section 5): the shared grid's host and layers over one open
// puzzle, listed in paint order. For grounds the order is also the precedence: an error covers a
// selected area, which covers the cursor's entry, which covers a theme entry. To change which wins,
// move a line.
//
// It reads slices of the puzzle and the session, and each layer takes only its own, so a letter
// redraws the letters. What gestures and keys mean is input.ts's. Every change to a puzzle goes
// through there.
import { useMemo, useRef } from "react";
import type { ClipboardEvent, KeyboardEvent, ReactNode } from "react";
import { AccessGrid } from "../../grid/AccessGrid";
import { GridHost } from "../../grid/GridHost";
import {
  Bars,
  Circles,
  Corners,
  CursorSquare,
  EntryBand,
  Frame,
  Letters,
  Outline,
  Over,
  Paper,
  Rails,
  Rules,
  StreamLetters,
  Tint,
} from "../../grid/layers";
import { createSource, useSource } from "../../grid/source";
import type { Source } from "../../grid/source";
import { colOf, rowOf } from "../../grid/units";
import { useBoardFollow } from "../../ui/boardFollow";
import { RebusLens } from "../../ui/RebusLens";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { useNavPrefs } from "../../ui/useNavPrefs";
import { useSession, useStudio } from "../contracts";
import type { EntryView, SessionState, StudioBoardProps } from "../contracts";
import {
  NO_MARKS,
  boardInput,
  copied,
  entryAimed,
  entryAsk,
  entryLine,
  pasted,
  squareNames,
} from "@crossy/studio-desk";
import type { StudioIntent } from "@crossy/studio-desk";
import { BlackSquares } from "./BlackSquares";
import { studioClaims } from "./claims";
import { studioGlyphs } from "./glyphs";
import { Aimed, Losing, Ring, SymmetryPreview } from "./layers";
import type { BoardMarks } from "../contracts";
import { useStrip } from "./useStrip";
import { words } from "./words";
import { boardTools } from "./tools";

const noMarks: Source<BoardMarks> = createSource(NO_MARKS);

/** The largest a square is drawn, in pixels: past this a small grid is a poster. */
const LARGEST = 64;

export function StudioBoard({
  studio,
  onMenu,
  marks: marksSource = noMarks,
  searching,
  losing,
  over,
  strip = null,
}: StudioBoardProps) {
  const slices = useStudio(studio, (s) => s.view.slices);
  const entries = useStudio(studio, (s) => s.view.entries);
  const editable = useStudio(studio, (s) => s.editable);
  const session = useSession(studio.session, (s) => s);
  const marks = useSource(marksSource);
  const input = boardInput(studio);
  const rebus = useSource(input.rebus);
  const ask = entryAsk(studio);
  const asked = useSource(ask.now);
  const { prefs } = useNavPrefs();
  const still = useReducedMotion();

  const { shape, pattern, structure } = slices;
  const { direction, area, tool, trying } = session;
  // A grid made smaller can leave the cursor past its end.
  const cursor = Math.min(session.cursor, shape.cols * shape.rows - 1);
  const squares = area?.squares ?? null;
  const entry = entries.find(
    (e) => e.dir === direction && e.squares.includes(cursor),
  );

  // Not on the letters: typing leaves every corner as it is.
  const { notes, loneLocks } = slices;
  const claims = useMemo(
    () => studioClaims({ structure, notes, loneLocks }, marks),
    [structure, notes, loneLocks, marks],
  );
  const tried = useMemo(
    () =>
      trying === null
        ? null
        : new Map(trying.squares.map((s, i) => [s, trying.values[i] ?? ""])),
    [trying],
  );
  const names = useMemo(
    () => squareNames(slices, marks, tried),
    [slices, marks, tried],
  );
  const selected = useMemo(() => new Set(squares), [squares]);
  // The square a rebus is being composed for shows the letters so far.
  const composing = rebus?.entry;
  const letters = useMemo(
    () =>
      composing === undefined
        ? slices.letters
        : new Map(slices.letters).set(composing.cell, composing.letters),
    [slices.letters, composing],
  );
  // Where the keys have got to while the grid is asked for an entry, the cursor staying where it is.
  const aim = asked?.aim ?? null;
  const aimed = asked && aim ? entryAimed(entries, aim, asked.by) : null;
  const line = useAnnouncement(aimed ?? entry, session);
  const at = aim?.square ?? cursor;

  const keepsKeyboard = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  useBoardFollow(stage, pattern, at, direction, strip === null);
  useStrip(stage, strip, shape, at, (aimed ?? entry)?.squares, still);

  const perform = (intent: StudioIntent) => {
    if (asked !== null) {
      if (intent.type === "placeCursor") ask.press(intent.square);
      return;
    }
    input.send(intent);
    if (intent.type !== "openMenu") return;
    onMenu?.({
      squares: intent.squares,
      ...(intent.about !== undefined && { about: intent.about }),
      ...(intent.touch !== undefined && { touch: intent.touch }),
      ...(intent.at === null && intent.touch !== true && { byKey: true }),
      ...(intent.at ?? middleOf(stage.current, studio.session.read().cursor)),
    });
  };
  /** The middle of a square on screen, for a menu asked for by a key. */
  const middleOf = (within: HTMLElement | null, square: number) => {
    const box = within?.querySelector("svg.board")?.getBoundingClientRect();
    if (box === undefined) return { x: 0, y: 0 };
    return {
      x: box.left + ((colOf(shape, square) + 0.5) * box.width) / shape.cols,
      y: box.top + ((rowOf(shape, square) + 0.5) * box.height) / shape.rows,
    };
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (ask.key(e, prefs)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const intents = input.read(e, prefs);
    if (intents === null) return;
    e.preventDefault();
    // The page's shortcuts hear only the keys the grid did not take.
    e.stopPropagation();
    studio.press(() => intents.forEach(perform));
  };

  const onCopy = (e: ClipboardEvent) => {
    const from = squares ?? entry?.squares;
    if (from === undefined) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copied(slices, from));
  };
  const onCut = (e: ClipboardEvent) => {
    if (squares === null || !editable) return;
    onCopy(e);
    perform({ type: "run", command: { type: "clear", squares } });
  };
  const onPaste = (e: ClipboardEvent) => {
    if (!editable) return;
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    const at = area?.squares[0] ?? cursor;
    const found = pasted(text, { slices, cursor: at, direction });
    if (found !== null)
      perform({ type: "run", command: { type: "fill", ...found } });
  };

  return (
    // The stage is the box the Studio's frame gives the grid. The grid is as large as fits it, and
    // pans once its squares would be too small to read.
    <div
      ref={stage}
      className="ph-no-capture flex size-full min-h-0 overflow-auto overscroll-contain"
      style={{ containerType: "size" }}
      data-asked={asked !== null || undefined}
      // Whoever asks for an entry keeps the keyboard, and the caret in the clue. A finger's mousedown
      // comes after its press has been answered.
      onPointerDown={() => {
        keepsKeyboard.current = asked !== null;
      }}
      onMouseDown={(e) => {
        if (keepsKeyboard.current) e.preventDefault();
      }}
    >
      <div
        className="board-fit relative m-auto shrink-0"
        style={{
          width:
            strip !== null
              ? shape.cols * strip
              : `max(min(100cqw, 100cqh * ${shape.cols / shape.rows}, ${shape.cols * LARGEST}px), ${shape.cols} * var(--cell-floor))`,
        }}
      >
        <AccessGrid
          shape={shape}
          label={words.name(shape)}
          aria-description={words.leave}
          names={names}
          active={cursor}
          selected={selected}
          aria-readonly={!editable}
          onKeyDown={onKeyDown}
          onCopy={onCopy}
          onCut={onCut}
          onPaste={onPaste}
          // The Menu key raises this on the element with focus, after its key was answered above.
          onContextMenu={(e) => {
            if (e.target === e.currentTarget) e.preventDefault();
          }}
        >
          <GridHost
            shape={shape}
            label={null}
            tool={boardTools(studio)[asked === null ? tool : "select"]}
            onIntent={perform}
            className={
              asked !== null
                ? "cursor-copy"
                : tool === "select"
                  ? "cursor-cell"
                  : "cursor-crosshair"
            }
          >
            <Paper pattern={pattern} />
            <Tint squares={slices.shaded} paint="var(--cell-shaded)" />
            <Tint squares={slices.themeSquares} paint="var(--cell-theme)" />
            <Named layer="cursor">
              <EntryBand
                structure={structure}
                square={cursor}
                direction={direction}
                paint="var(--cell-word)"
              />
            </Named>
            <Named layer="marks">
              <Tint squares={squares} paint="var(--cell-area)" />
              <Tint squares={marks.errors} paint="var(--cell-error)" />
              <Tint squares={marks.changed ?? null} paint="var(--cell-area)" />
            </Named>
            <Named layer="cursor">
              <CursorSquare square={cursor} paint="var(--cell-current)" />
            </Named>
            <Named layer="aimed">
              <Aimed ask={ask} entries={entries} />
            </Named>
            <Named layer="blackSquares">
              <BlackSquares
                pattern={pattern}
                suggested={slices.suggestedBlocks}
                still={still}
              />
            </Named>
            <SymmetryPreview
              slices={slices}
              tool={asked === null ? tool : "select"}
              stroke={input.stroke}
            />
            <Rules pattern={pattern} />
            <Bars pattern={pattern} />
            <Circles squares={slices.circled} />
            <Rails entries={slices.lockedEntries} paint="var(--lock)" />
            <Named layer="corners">
              <Corners claims={claims} glyphs={studioGlyphs} />
            </Named>
            <Named layer="letters">
              <Letters letters={letters} gray={slices.suggested} />
            </Named>
            {losing !== undefined && <Losing squares={losing} />}
            <Named layer="trying">
              <Over
                letters={tried}
                under={slices.letters}
                paint="var(--letter-preview)"
              />
            </Named>
            {/* With reduced motion the panel says how far autofill is, and the letters come at the
                end, in the puzzle. */}
            {searching !== undefined && !still && (
              <Named layer="searching">
                <StreamLetters
                  source={searching}
                  paint="var(--letter-preview)"
                />
              </Named>
            )}
            {/* A line as well as a ground: a black square hides its ground. */}
            <Named layer="marks">
              <Outline
                squares={marks.changed ?? squares}
                paint="var(--area-edge)"
              />
            </Named>
            {/* A black square covers the cursor's ground, so there the cursor is a ring. */}
            {pattern.blocks.has(cursor) && (
              <Named layer="cursor">
                <Ring square={cursor} paint="var(--cell-current)" />
              </Named>
            )}
            {composing !== undefined && (
              <Named layer="cursor">
                <Ring
                  square={composing.cell}
                  paint="var(--color-border-active)"
                />
              </Named>
            )}
            <Frame pattern={pattern} />
            <Named layer="aimed">
              <Aimed ask={ask} entries={entries} edge />
            </Named>
            {/* Over the frame, which would hide it along the grid's edge. */}
            <Named layer="marks">
              <Outline
                squares={marks.wrong ?? null}
                paint="var(--color-danger-border)"
              />
            </Named>
          </GridHost>
        </AccessGrid>
        {over !== undefined && (
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            {over}
          </div>
        )}
        {composing !== undefined && (
          <div
            className="board-wrap pointer-events-none absolute inset-0"
            data-layer="cursor"
          >
            <RebusLens
              cols={shape.cols}
              rows={shape.rows}
              direction={direction}
              entry={composing}
              pencil={false}
              hint={false}
              full={rebus?.refused ?? 0}
              onKeep={input.keepRebus}
              onDone={() => input.pressRebus(prefs)}
            />
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {line}
      </p>
    </div>
  );
}

/** A group with its layer's name, to find it by in a test or an inspector. */
function Named({ layer, children }: { layer: string; children: ReactNode }) {
  return <g data-layer={layer}>{children}</g>;
}

/** What to announce: the entry the cursor has come into, or the size of the selected area. It is the
 * entry as it was on arrival, so typing in it says nothing over again. */
function useAnnouncement(
  entry: EntryView | undefined,
  { area }: SessionState,
): string {
  const said = useRef({ about: "", line: "" });
  const about =
    area !== null
      ? `area ${area.squares.length}`
      : entry !== undefined
        ? `${entry.dir} ${entry.squares[0]}`
        : "";
  if (about !== said.current.about) {
    const line =
      area !== null
        ? words.area({ count: area.squares.length })
        : entry !== undefined
          ? entryLine(entry)
          : "";
    said.current = { about, line };
  }
  return said.current.line;
}
