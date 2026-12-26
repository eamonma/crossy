// The rebus lab, behind `?demo=rebus` (design/solve/REBUS.md, "The lab"). Three directions for
// composing several letters into one square, on the real board, the real keys and the real entry
// state, so they can be driven at phone and desktop sizes and compared:
//
//   Lens (chosen): the entry stands beside its square, off the word being solved.
//   Loupe: the square itself magnified over its neighbours, drawn as it will rest.
//   In the square: no chrome; the square takes the letters, ringed.
//   Clue slot (today on the phones): the entry takes the clue's place under the board.
//
// `?direction=lens|loupe|square|slot` picks one; `&open=HEART` opens an entry already holding those
// letters, `&cell=` and `&down` place the cursor, `&hint=0` hides the first-time line, `&full` shows
// the cap's refusal. The lab keeps every direction so the verdict stays checkable.
import { useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { Copy } from "@crossy/copy/web";
import type { Grid } from "@crossy/engine";
import { CrosswordGrid } from "../ui/CrosswordGrid";
import type { PresenceEntry } from "../ui/CrosswordGrid";
import { initialInk } from "../ui/initialInk";
import { Keyboard } from "../ui/Keyboard";
import { RebusLens } from "../ui/RebusLens";
import { rebusFace } from "../grid/parts/rebusFace";
import { UNIT } from "../grid/units";
import { lensPlacement } from "../ui/lensPlacement";
import { cellClick, keyEffect } from "../input/actions";
import type { Mutation, Selection } from "../input/actions";
import { openRebus, rebusLetter } from "../input/rebus";
import { useRebusEntry } from "../input/useRebusEntry";
import type { RebusEntry } from "../input/rebus";
import { MOSAIC_LETTERS, MOSAIC_PUZZLE, SOLVERS } from "./mosaicFixture";
import type { Clue } from "../domain/types";

type Direction = "lens" | "loupe" | "square" | "slot";

const DIRECTIONS: readonly {
  id: Direction;
  name: string;
  verdict: string;
}[] = [
  {
    id: "lens",
    name: "Lens",
    verdict:
      "Chosen. The letters stand where the eyes already are, at a size you can read at a glance, and never over the word in hand. The square under it shows exactly how the entry will rest.",
  },
  {
    id: "loupe",
    name: "Loupe",
    verdict:
      "Lost. Honest about the result, but it covers a square on every side, the word's own neighbours and the crossing letters that tell you what the square holds.",
  },
  {
    id: "square",
    name: "In the square",
    verdict:
      "Lost. No chrome at all, but from five letters on a 15 by 15 phone board the entry is about 8 px type you are typing blind into, and an accidental start is easy to miss.",
  },
  {
    id: "slot",
    name: "Clue slot",
    verdict:
      "Today's phones, kept for comparison. The clue you are answering leaves exactly when you need it, and the letters sit a board's height from their square.",
  },
];

const CLUE_TEXT = [
  "Organ with four chambers, and the theme",
  "Like a quiet evening, maybe",
  "Shining point in a night sky",
  "Opposite of off",
  "Number of fingers, usually",
  "Fruit on a bramble",
  "Where the anthem plays",
];

const grid: Grid = {
  cols: MOSAIC_PUZZLE.cols,
  rows: MOSAIC_PUZZLE.rows,
  blocks: MOSAIC_PUZZLE.blocks,
};
const playable = [...Array(grid.cols * grid.rows).keys()].filter(
  (c) => !grid.blocks.has(c),
);

/** A busy board: most squares filled, a few rebus squares of every length on the ladder. */
function startingFills(): Map<number, string> {
  const fills = new Map<number, string>();
  for (const [cell, letter] of MOSAIC_LETTERS)
    if (cell % 7 !== 0 && cell % 5 !== 1) fills.set(cell, letter);
  fills.set(playable[3]!, "ON");
  fills.set(playable[40]!, "STAR");
  fills.set(playable[58]!, "HEART");
  fills.set(playable[100]!, "TEN");
  fills.set(playable[133]!, "BLACKBERRY");
  return fills;
}

const PENCIL = new Set([playable[100]!]);
const WRONG = new Set([playable[40]!]);
const FRIEND: PresenceEntry = {
  userId: "u-sena",
  initial: "S",
  avatarUrl: null,
  color: SOLVERS[2]!.color,
  ink: initialInk(SOLVERS[2]!.color, false),
  direction: "across",
};

function clueOf(selection: Selection): Clue | undefined {
  const list =
    selection.direction === "across"
      ? MOSAIC_PUZZLE.acrossClues
      : MOSAIC_PUZZLE.downClues;
  return list.find((c) => c.cells.includes(selection.cell));
}

export default function RebusLab({ params }: { params: URLSearchParams }) {
  const pick = (params.get("direction") ?? "lens") as Direction;
  const [direction, setDirection] = useState<Direction>(
    DIRECTIONS.some((d) => d.id === pick) ? pick : "lens",
  );
  const startCell = Number(params.get("cell") ?? playable[58]);
  const [selection, setSelection] = useState<Selection>({
    cell: startCell,
    direction: params.has("down") ? "down" : "across",
  });
  const [fills, setFills] = useState(startingFills);
  const [pencilCells, setPencilCells] = useState<ReadonlySet<number>>(PENCIL);
  const [pencilMode, setPencilMode] = useState(params.has("pencil"));
  const board = useRef<HTMLDivElement>(null);

  const filled = useMemo(() => new Set(fills.keys()), [fills]);
  const presence = useMemo(
    () => new Map([[playable[40]!, [FRIEND] as const]]),
    [],
  );
  const puzzle = useMemo(() => ({ ...MOSAIC_PUZZLE, wrong: WRONG }), []);

  const apply = (mutations: readonly Mutation[]) => {
    if (mutations.length === 0) return;
    const next = new Map(fills);
    const pencils = new Set(pencilCells);
    for (const m of mutations) {
      if (m.type === "placeLetter") {
        next.set(m.cell, m.value);
        if (m.pencil === true) pencils.add(m.cell);
        else pencils.delete(m.cell);
      } else {
        next.delete(m.cell);
        pencils.delete(m.cell);
      }
    }
    setFills(next);
    setPencilCells(pencils);
  };

  const env = () => ({
    grid,
    filled,
    selection,
    frozen: false,
    pencil: pencilMode,
  });

  // The live room's own entry (input/useRebusEntry.ts), so the lab drives what ships. `open`
  // seeds an entry for stills: typed letters, or with `fresh` the square's value, selected.
  const room = useRebusEntry({
    env,
    values: fills,
    enabled: true,
    apply,
    select: setSelection,
    togglePencil: () => setPencilMode((on) => !on),
    initial: () => {
      const open = params.get("open");
      if (open === null) return null;
      if (params.has("fresh")) return openRebus(startCell, open);
      let e = { ...openRebus(startCell, null) };
      for (const ch of open) {
        const next = rebusLetter(e, ch);
        if (next !== "full") e = next;
      }
      return e;
    },
  });
  const entry = room.entry;
  const hint = room.hint && params.get("hint") !== "0";
  const full = room.full + (params.has("full") ? 1 : 0);

  const handleKey = (key: string, shift: boolean, repeat = false): boolean => {
    if (room.key(key, shift, repeat)) return true;
    const effect = keyEffect(env(), key, shift);
    if (effect === null) return false;
    if (effect.togglePencil === true) setPencilMode((on) => !on);
    apply(effect.mutations);
    setSelection(effect.selection);
    return true;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (handleKey(e.key, e.shiftKey, e.repeat)) e.preventDefault();
  };

  const onCellClick = (cell: number) => {
    board.current?.focus();
    if (entry !== null && cell === entry.cell) {
      room.keep();
      return;
    }
    room.leave();
    const next = cellClick(grid, selection, cell);
    if (next !== null) setSelection(next);
  };

  const onCellHold = (cell: number) => {
    board.current?.focus();
    room.hold(cell);
  };

  const clue = clueOf(selection);
  const clueText =
    clue === undefined ? "" : (CLUE_TEXT[clue.number % CLUE_TEXT.length] ?? "");
  const showPreview = entry !== null && direction !== "slot";

  return (
    <div className="flex min-h-dvh flex-col bg-background text-text">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3">
        <span className="text-ui font-semibold">Rebus lab</span>
        <div className="flex gap-1" role="radiogroup" aria-label="Direction">
          {DIRECTIONS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={direction === d.id}
              onClick={() => {
                setDirection(d.id);
                board.current?.focus();
              }}
              className={`rounded-2 px-2.5 py-1 text-ui ${
                direction === d.id
                  ? "bg-text text-background"
                  : "text-text-muted hover:bg-fill-quiet"
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>
      </header>

      <main className="flex flex-1 flex-col md:flex-row md:items-start md:justify-center md:gap-10 md:p-8">
        <div className="flex w-full flex-col md:max-w-lg">
          <div
            ref={board}
            className="board-wrap relative outline-none"
            tabIndex={0}
            onKeyDown={onKeyDown}
            aria-label={Copy.solve.grid.focus}
          >
            <CrosswordGrid
              puzzle={puzzle}
              fills={fills}
              selection={selection}
              presence={presence}
              flashes={new Map()}
              pencil={pencilCells}
              pencilMode={pencilMode}
              rebus={
                showPreview
                  ? { cell: entry.cell, letters: entry.letters }
                  : null
              }
              onCellClick={onCellClick}
              onCellHold={onCellHold}
              onFlashEnd={() => {}}
            />
            {entry !== null && direction === "lens" && (
              <RebusLens
                cols={grid.cols}
                rows={grid.rows}
                direction={selection.direction}
                entry={entry}
                pencil={pencilMode}
                hint={hint}
                full={full}
                onKeep={room.keep}
                onDone={room.press}
              />
            )}
            {entry !== null && direction === "loupe" && (
              <Loupe
                entry={entry}
                pencil={pencilMode}
                direction={selection.direction}
              />
            )}
          </div>

          {/* The phone's clue bar: the clue, or, in the slot direction, the entry in its place. */}
          <div className="mx-3 my-2 flex min-h-13 items-center gap-3 rounded-3 bg-fill-quiet px-3 text-ui md:mx-0">
            <span className="w-9 shrink-0 font-semibold tabular-nums">
              {clue === undefined
                ? ""
                : Copy.solve.clueTag({
                    number: clue.number,
                    direction: clue.direction,
                  })}
            </span>
            {entry !== null && direction === "slot" ? (
              <span className="flex items-center text-lead tracking-wide">
                {entry.letters === "" ? (
                  <span className="text-text-muted">
                    {Copy.solve.rebus.placeholder}
                  </span>
                ) : (
                  entry.letters
                )}
                <span className="rebus-lens-caret" aria-hidden />
              </span>
            ) : (
              <span>{clueText}</span>
            )}
          </div>
          {entry !== null && direction === "square" && hint && (
            <p className="mx-3 text-ui text-text-muted md:mx-0">
              {Copy.solve.rebus.hint}
            </p>
          )}

          <Keyboard
            onKey={(key) => handleKey(key, false)}
            rebus={{ open: entry !== null, onPress: room.press }}
          />
        </div>

        <aside className="hidden max-w-sm flex-col gap-4 text-ui md:flex">
          {DIRECTIONS.map((d) => (
            <div key={d.id} data-current={d.id === direction || undefined}>
              <p className="font-semibold">{d.name}</p>
              <p className="text-text-muted">{d.verdict}</p>
            </div>
          ))}
          <p className="text-text-muted">
            Escape or Insert opens an entry on the cursor's square; a press held
            on any square does too. Enter puts the letters in; Escape cancels.
          </p>
        </aside>
      </main>
    </div>
  );
}

/** The loupe direction: the square magnified over its neighbours, drawn on the ladder. */
function Loupe({
  entry,
  pencil,
  direction,
}: {
  entry: RebusEntry;
  pencil: boolean;
  direction: "across" | "down";
}) {
  const place = lensPlacement({
    cols: grid.cols,
    rows: grid.rows,
    cell: entry.cell,
    direction,
  });
  const face = rebusFace(entry.letters);
  const scale = 2.8;
  const style: CSSProperties = {
    left: `${place.square.left + place.square.width / 2 - (place.square.width * scale) / 2}%`,
    top: `${place.square.top + place.square.height / 2 - (place.square.height * scale) / 2}%`,
    width: `${place.square.width * scale}%`,
    height: `${place.square.height * scale}%`,
  };
  return (
    <div
      className="pointer-events-none absolute z-10 overflow-hidden rounded-4"
      style={{
        ...style,
        boxShadow: "0 0 0 2px var(--color-focus-ring), var(--shadow-md)",
      }}
    >
      <svg viewBox={`0 0 ${UNIT} ${UNIT}`} className="block size-full">
        <rect width={UNIT} height={UNIT} fill="var(--cell-default)" />
        <text
          textAnchor="middle"
          fontSize={face.size}
          fill={pencil ? "var(--letter-pencil)" : "var(--letter)"}
        >
          {face.lines.map((line, i) => (
            <tspan key={i} x={face.x} y={face.baselines[i]}>
              {line}
            </tspan>
          ))}
        </text>
      </svg>
    </div>
  );
}
