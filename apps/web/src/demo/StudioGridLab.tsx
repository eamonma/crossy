// The Studio's grid on its own, behind `?demo=studio-grid` in development only (App.tsx): a 15 by 15
// and a 21 by 21 that nothing saves, with every mark the grid can draw and stand-ins for what the
// panels will work out. `&size=21` opens the large one, `&phone` the phone's form with its keys.
import { apply, derive } from "@crossy/studio";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { createSource, useSource } from "../grid/source";
import { boardInput } from "@crossy/studio-desk";
import { StudioBoard, StudioKeys } from "../studio/board";
import type { BoardMarks } from "../studio/contracts";
import { useSession, useStudio } from "../studio/contracts";
import type {
  GridCommand,
  GridSlices,
  MenuRequest,
  StudioStore,
} from "../studio/contracts";
import { drawn, fakeServices, fakeStudio } from "../studio/contracts/fakes";

const FIFTEEN = [
  "HANG#DUPLO#CASE",
  "AREA#ONION#ITAL",
  "VIAL#UTERO#VOID",
  "EARLYBIRD#BINGE",
  "####ATE##SUCCOR",
  "ATEAMS#RATS#ENS",
  "OMAR##VENICE###",
  "CIRCADIANRHYTHM",
  "###HUMBLE##....",
  "...#DEEM#......",
  "......##...####",
  ".....#NIGHTOWLS",
  "....#TEMPO#....",
  "....#.....#....",
  "....#.....#....",
];
const HALF = [
  "....#.....#.....#....",
  "....#.....#.....#....",
  "..........#.....#....",
  "...#...#.....#.......",
  "###....#......#...###",
  ".....#....#......#...",
  "....#.....#...#......",
  "...#.......#....#....",
  "......#...#....#.....",
  ".......#.....#...#...",
  "###...#.......#...###",
];
const TWENTY_ONE = [
  ...HALF,
  ...HALF.slice(0, 10)
    .reverse()
    .map((row) => [...row].reverse().join("")),
];

/** The same letters every time: a stand-in for a fill, and for an answer from the filler. */
const pick = (square: number, by: number) => (square * 7919) % by;
const letterAt = (square: number) =>
  String.fromCharCode(65 + pick(square + 3, 26));

function open(size: 15 | 21): StudioStore {
  const start = drawn(size === 15 ? FIFTEEN : TWENTY_ONE, {
    symmetry: "rotational",
    preset: "american",
  });
  const run = (command: GridCommand) => {
    document = apply(document, command);
  };
  let document = start;
  const { structure, letters, pattern } = derive(start).slices;
  const long = [...structure.across].sort(
    (a, b) => b.squares.length - a.squares.length,
  );
  const themes = long.slice(0, size === 15 ? 3 : 4);
  if (size === 21) {
    const squares = [...Array(size * size).keys()].filter(
      (s) => !pattern.blocks.has(s) && pick(s, 10) < 7,
    );
    run({ type: "fill", squares, values: squares.map(letterAt) });
  }
  const guess = structure.across
    .slice(1, size === 15 ? 8 : 18)
    .filter((_, i) => i % 3 !== 2)
    .flatMap((e) => e.squares);
  const filled = derive(document).slices.letters;
  const held = guess.filter((s) => filled.has(s));
  run({ type: "clear", squares: held });
  run({
    type: "suggest",
    squares: held,
    values: held.map((s) => filled.get(s)!),
    run: {
      at: "2026-12-21T00:00:00Z",
      engine: "lab",
      seed: 1,
      wordLists: [],
      minScore: 50,
      ownWords: 0,
    },
  });
  for (const { squares } of themes) {
    const answer = squares.map((s) => letters.get(s) ?? letterAt(s)).join("");
    run({ type: "fill", squares, values: [...answer] });
    run({ type: "lock", squares });
    document = apply(document, { type: "addThemeEntry", answer });
  }
  const free = structure.down[2]!.squares;
  run({ type: "lock", squares: [free[free.length - 1]!] });
  run({ type: "setCircle", squares: themes[0]!.squares.slice(0, 3), on: true });
  run({ type: "setShade", squares: [free[1]!, free[2]!], shade: "gray" });
  return fakeStudio(document);
}

/** What the filler would say: one entry with no words, and a count in every other empty square. */
function marksFor({ letters, pattern, structure }: GridSlices): BoardMarks {
  const empty = [...Array(pattern.cols * pattern.rows).keys()].filter(
    (s) => !pattern.blocks.has(s) && !letters.has(s),
  );
  const stuck = structure.down.find(
    ({ squares }) => squares.filter((s) => !letters.has(s)).length === 3,
  );
  const errors = new Set(stuck?.squares);
  return {
    errors,
    warnings: new Set(empty.slice(4, 6)),
    counts: new Map(
      empty.filter((s) => !errors.has(s)).map((s) => [s, 1 + pick(s, 23)]),
    ),
  };
}

export default function StudioGridLab({ params }: { params: URLSearchParams }) {
  const [size, setSize] = useState<15 | 21>(
    params.get("size") === "21" ? 21 : 15,
  );
  const studio = useMemo(() => open(size), [size]);
  return (
    <Lab
      key={size}
      studio={studio}
      phone={params.has("phone")}
      other={size === 15 ? 21 : 15}
      onSize={() => setSize(size === 15 ? 21 : 15)}
    />
  );
}

function Lab({
  studio,
  phone,
  other,
  onSize,
}: {
  studio: StudioStore;
  phone: boolean;
  other: number;
  onSize: () => void;
}) {
  const services = useMemo(() => fakeServices(), []);
  const slices = useStudio(studio, (s) => s.view.slices);
  const { tool, area, cursor, direction, trying } = useSession(
    studio.session,
    (s) => s,
  );
  const [showMarks, setShowMarks] = useState(true);
  const [marks] = useState(() => createSource<BoardMarks>(marksFor(slices)));
  const [searching] = useState(() =>
    createSource<ReadonlyMap<number, string>>(new Map()),
  );
  const atWork = useSource(searching, (letters) => letters.size > 0);
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  const rebus = useSource(boardInput(studio).rebus);

  useEffect(() => {
    const none = { errors: new Set<number>(), warnings: new Set<number>() };
    marks.set(showMarks ? marksFor(slices) : { ...none, counts: new Map() });
  }, [marks, showMarks, slices]);

  // Autofill at work, sixty times a second, until the button is pressed again.
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let tick = 0;
    const draw = () => {
      tick += 1;
      const { letters, pattern } = studio.read().view.slices;
      searching.set(
        new Map(
          [...Array(pattern.cols * pattern.rows).keys()]
            .filter((s) => !pattern.blocks.has(s) && !letters.has(s))
            .map((s) => [s, letterAt(s + Math.floor((tick + s) / 4))]),
        ),
      );
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      searching.set(new Map());
    };
  }, [running, searching, studio]);

  const over = area?.squares ?? [cursor];
  const run = (command: GridCommand) => {
    studio.run(command);
    setMenu(null);
  };
  const act = (
    label: string,
    type: "clear" | "lock" | "unlock" | "accept" | "addBlock" | "removeBlock",
    squares: readonly number[],
  ) => (
    <Button
      key={label}
      variant="outline"
      onClick={() => run({ type, squares })}
    >
      {label}
    </Button>
  );
  const entry = slices.structure.entryAt(cursor, direction);

  return (
    <div className="flex h-dvh flex-col bg-background text-text">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border p-2">
        <Button variant="outline" onClick={onSize}>
          {`${other} by ${other}`}
        </Button>
        <Button
          variant="outline"
          aria-pressed={tool === "blackSquares"}
          onClick={() =>
            studio.session.set({
              tool: tool === "select" ? "blackSquares" : "select",
            })
          }
        >
          {tool === "select" ? "Tool: Select" : "Tool: Black squares"}
        </Button>
        {act("Clear", "clear", over)}
        {act("Remove black squares", "removeBlock", over)}
        {act("Lock", "lock", area?.squares ?? entry?.squares ?? over)}
        {act("Unlock", "unlock", area?.squares ?? entry?.squares ?? over)}
        <Button
          variant="outline"
          aria-pressed={trying !== null}
          onClick={() =>
            studio.session.set({
              trying:
                trying !== null || entry === undefined
                  ? null
                  : {
                      squares: entry.squares,
                      values: entry.squares.map(letterAt),
                    },
            })
          }
        >
          Try a word
        </Button>
        <Button
          variant="outline"
          aria-pressed={running}
          onClick={() => setRunning(!running)}
        >
          {atWork ? "Stop autofill" : "Autofill at work"}
        </Button>
        <Button
          variant="outline"
          aria-pressed={showMarks}
          onClick={() => setShowMarks(!showMarks)}
        >
          Marks
        </Button>
        <span data-lab-state className="text-caption text-text-muted">
          {`${cursor} ${direction}${area === null ? "" : `, area of ${area.squares.length}`}${rebus === null ? "" : ", rebus"}`}
        </span>
      </div>
      <div className="min-h-0 flex-1 p-2">
        <StudioBoard
          studio={studio}
          services={services}
          form={phone ? "phone" : "desktop"}
          onMenu={setMenu}
          marks={marks}
          searching={searching}
        />
      </div>
      {phone && <StudioKeys studio={studio} />}
      {menu !== null && (
        <div
          data-lab-menu
          className="fixed flex flex-col gap-1 rounded-3 border border-border bg-panel p-2 shadow-lg"
          style={{ left: menu.x, top: menu.y }}
        >
          {act("Clear", "clear", menu.squares)}
          {act("Remove black squares", "removeBlock", menu.squares)}
          {act("Lock", "lock", menu.squares)}
          <Button variant="ghost" onClick={() => setMenu(null)}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}
