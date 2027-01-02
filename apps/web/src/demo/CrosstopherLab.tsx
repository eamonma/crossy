// Crosstopher's bench, behind `?demo=crosstopher`: a dev surface, never a product screen. Him in
// Next door's stub (the Still variant) following the pointer, with his lamp and every expression
// to switch through; a demo board whose Finish plays the finish wake on its block, at any cell
// size, and whose Milestone plays the glance at a word; and the header lockup, whose "A friend
// joins" plays the join blink on its mark. The frame check (e2e/src/crosstopher.spec.ts) sweeps a
// pointer over this page.
//
//   ?demo=crosstopher&theme=dark&lamp=bright&expr=curious&cell=40
import { Select } from "@/components/ui/select";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import Crosstopher from "../crosstopher/Crosstopher";
import FinishWake from "../crosstopher/FinishWake";
import { headerBlink } from "../crosstopher/joinBlink";
import { Logo } from "../ui/primitives";
import { EXPRESSIONS, isExpression } from "../crosstopher/rig";
import type { ExprName } from "../crosstopher/rig";
import type { LampState } from "../crosstopher/stage";
import { plateSet } from "../crosstopher/plates";
import { finishWake } from "../crosstopher/wakeChooser";
import type { DrawnWake } from "../crosstopher/FinishWake";
import { boardWords, glanceAt } from "../crosstopher/milestone";
import type { WakeKind } from "../crosstopher/wakeBeats";
import { boardById } from "../domain/boards";
import { CrosswordGrid } from "../ui/CrosswordGrid";
import { useTheme } from "../ui/useTheme";

const LAMPS: readonly LampState[] = ["on", "bright", "gone"];
const STUB_SIZE = plateSet("stub")?.manifest.size ?? [1152, 900];

export default function CrosstopherLab({
  params,
}: {
  params: URLSearchParams;
}) {
  const { theme, toggle } = useTheme();
  const q = params.get("expr") ?? "watching";
  const [expr, setExpr] = useState<ExprName>(isExpression(q) ? q : "watching");
  const l = params.get("lamp");
  const [lamp, setLamp] = useState<LampState>(
    l === "bright" || l === "gone" ? l : "on",
  );
  const [cell, setCell] = useState(Number(params.get("cell")) || 64);
  const [wake, setWake] = useState<DrawnWake | null>(null);
  const [kind, setKind] = useState<WakeKind>("finish");
  const [runs, setRuns] = useState(0);
  const board = boardById("mini");
  const [fills, setFills] = useState(board.initialFills);
  const puzzle = board.puzzle;
  // The last open square beside a block, as if it had just been filled.
  // (Within its row: the square at a row's end is not beside the next row's first cell.)
  const last = useMemo(() => {
    for (let i = 0; i < puzzle.cols * puzzle.rows; i++) {
      const rowEnd = i % puzzle.cols === puzzle.cols - 1;
      if (!rowEnd && !puzzle.blocks.has(i) && puzzle.blocks.has(i + 1))
        return i;
    }
    return 0;
  }, [puzzle]);

  const button: CSSProperties = {
    padding: "4px 10px",
    borderRadius: 8,
    border: "1px solid var(--color-border)",
    font: "inherit",
    fontSize: "var(--text-ui)",
  };
  // Inline styles throughout, so the bench adds no utility classes to the app's stylesheet.
  const row: CSSProperties = { display: "flex", gap: 8, alignItems: "center" };
  const column: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  };

  return (
    <main
      style={{
        ...column,
        minHeight: "100dvh",
        padding: 24,
        gap: 32,
        background: "var(--color-background)",
        color: "var(--color-text)",
      }}
      data-testid="crosstopher-lab"
    >
      <div style={{ ...row, flexWrap: "wrap", justifyContent: "center" }}>
        <button type="button" style={button} onClick={toggle}>
          {theme === "dark" ? "Light" : "Dark"}
        </button>
        {LAMPS.map((v) => (
          <button
            key={v}
            type="button"
            style={{ ...button, fontWeight: v === lamp ? 700 : 400 }}
            onClick={() => setLamp(v)}
          >
            {v}
          </button>
        ))}
        <Select
          aria-label="Expression"
          value={expr}
          onChange={(e) => {
            const v = e.target.value;
            if (isExpression(v)) setExpr(v);
          }}
        >
          {EXPRESSIONS.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </Select>
      </div>

      <Crosstopher
        set="stub"
        lamp={lamp}
        expression={expr}
        followPointer
        label="Crosstopher, a black crossword square with two big eyes, watching the gold cell beside him"

        style={{
          width: "min(92vw, 640px)",
          aspectRatio: `${STUB_SIZE[0]} / ${STUB_SIZE[1]}`,
          borderRadius: 16,
        }}
      />

      <section style={{ ...column, gap: 12 }}>
        <div style={row}>
          <label style={{ fontSize: "var(--text-ui)" }}>
            Cell{" "}
            <input
              type="range"
              min={24}
              max={72}
              value={cell}
              onChange={(e) => setCell(Number(e.target.value))}
            />{" "}
            {cell} px
          </label>
          <button
            type="button"
            style={button}
            data-testid="finish"
            onClick={() => {
              setWake(null);
              setRuns((n) => n + 1);
              setKind("finish");
              setWake(
                finishWake({
                  bloom: true,
                  finalCell: last,
                  reduce: false,
                  board: puzzle,
                }),
              );
            }}
          >
            Finish
          </button>
          <button
            type="button"
            style={button}
            data-testid="milestone"
            onClick={() => {
              // Finish a real word first: the teammate's SOU becomes SOUND (7-Across), and the
              // block nearest it glances at it, as the room does when a fill crosses half.
              const sound = boardWords(puzzle).find((w) =>
                w.cells.includes(15),
              );
              const next = new Map(fills);
              [..."SOUND"].forEach((ch, i) => {
                const cell = sound?.cells[i];
                if (cell !== undefined) next.set(cell, ch);
              });
              setFills(next);
              setWake(null);
              setRuns((n) => n + 1);
              setWake(sound ? glanceAt(puzzle, sound, 0.5) : null);
              setKind("milestone");
            }}
          >
            Milestone
          </button>
        </div>
        <div
          className="board-fit"
          style={{
            width: cell * puzzle.cols,
            aspectRatio: `${puzzle.cols} / ${puzzle.rows}`,
          }}
        >
          <div className="board-wrap" style={{ position: "relative" }}>
            <CrosswordGrid
              puzzle={puzzle}
              fills={fills}
              selection={null}
              presence={new Map()}
              flashes={new Map()}
              onCellClick={() => {}}
              onFlashEnd={() => {}}
            />
          </div>
        </div>
        {wake && (
          <FinishWake
            key={runs}
            kind={kind}
            wake={wake}
            cols={puzzle.cols}
            rows={puzzle.rows}
            onDone={() => setWake(null)}
          />
        )}
      </section>

      <section style={{ ...row, gap: 16 }} data-testid="lab-header">
        <Logo />
        <button
          type="button"
          style={button}
          data-testid="join"
          onClick={() => headerBlink.fire()}
        >
          A friend joins
        </button>
      </section>
    </main>
  );
}
