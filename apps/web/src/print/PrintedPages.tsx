// A printed puzzle: the sheets a plan (plan.ts) lays out. The options draw these small as the preview, and
// the browser prints these, so what somebody chose is what comes out. Every length is in millimetres or in
// the clues' own size, and nothing takes a colour from the room's palette.
//
// INV-6: this is handed the puzzle and never the board, so no letter anybody typed can be on the page.
import { memo, useMemo } from "react";
import type { CSSProperties, ReactNode } from "react";
import { renderSVG } from "uqr";
import { Copy } from "@crossy/copy/web";
import type { PuzzleFrom } from "@crossy/protocol";
import type { Puzzle } from "../domain/types";
import { ClueText } from "../ui/ClueText";
import type { Box, Item, Plan, Sheet } from "./plan";
import "./print.css";

/** What is said on the page beside the puzzle. */
export interface PageWords {
  readonly title: string;
  /** Who made it and who published it, as one line, or null. */
  readonly byline: string | null;
  readonly copyright: string | null;
  /** What the code opens, or null for a page with no code. */
  readonly link: string | null;
}
export type Ink = "full" | "little";

/** The page's own millimetre (print.css): a real one on the screen, and on paper its share of the width. */
const mm = (n: number): string => `calc(${n} * var(--mm))`;
const at = ({ x, y, width, height }: Box): CSSProperties => ({
  left: mm(x),
  top: mm(y),
  width: mm(width),
  height: mm(height),
});

/** Who made the puzzle and who published it, as far as anybody said. */
export const pageByline = (
  author: string | null,
  from: PuzzleFrom | null,
): string | null =>
  [author, from?.publisher ?? null].filter((one) => one !== null).join(" · ") ||
  null;

/** A title longer than this is set smaller. */
const LONG_TITLE = 40;

export function PageHeader({ words }: { words: PageWords }) {
  return (
    <header
      className="pp-header"
      data-long={words.title.length > LONG_TITLE || undefined}
    >
      <h1>{words.title}</h1>
      {words.byline !== null && <p>{words.byline}</p>}
    </header>
  );
}

export function PageItem({ item }: { item: Item }) {
  return item.kind === "head" ? (
    <h2 className="pp-head">
      {Copy.solve.direction.name({ direction: item.direction })}
    </h2>
  ) : (
    <p className="pp-clue">
      <b>{item.clue.number}</b>
      {/* A clue in a script that runs the other way runs that way. */}
      <span dir="auto">
        <ClueText clue={item.clue} />
      </span>
    </p>
  );
}

export const PrintedPages = memo(function PrintedPages({
  puzzle,
  plan,
  words,
  ink,
}: {
  puzzle: Puzzle;
  plan: Plan;
  words: PageWords;
  ink: Ink;
}) {
  const code = useMemo(
    () =>
      words.link === null
        ? null
        : renderSVG(words.link, {
            ecc: "M",
            border: 0,
            whiteColor: "none",
            blackColor: "currentColor",
          }),
    [words.link],
  );
  return (
    <>
      {plan.sheets.map((sheet, i) => (
        <section
          key={i}
          className="pp-sheet"
          data-runs={sheet.runs || undefined}
          style={
            {
              "--across": plan.paper.width,
              "--margin": plan.paper.margin,
              width: mm(plan.paper.width),
              height: mm(plan.paper.height),
            } as CSSProperties
          }
        >
          <SheetOf
            sheet={sheet}
            margin={plan.paper.margin}
            pt={plan.pt}
            puzzle={puzzle}
            words={words}
            ink={ink}
            code={code}
          />
        </section>
      ))}
    </>
  );
});

function SheetOf({
  sheet: { header, columns, grid, aside, copyright, runs },
  margin,
  pt,
  puzzle,
  words,
  ink,
  code,
}: {
  sheet: Sheet;
  margin: number;
  pt: number;
  puzzle: Puzzle;
  words: PageWords;
  ink: Ink;
  code: string | null;
}) {
  return (
    <>
      {header !== null && (
        <Placed box={header}>
          <PageHeader words={words} />
        </Placed>
      )}
      {columns.map((column, i) => (
        <Placed
          key={i}
          box={column}
          className="pp-column"
          pt={pt}
          // Under the title, where the sheet has one: a column that goes on over the page is in its flow.
          under={runs && header !== null ? column.y - margin : 0}
        >
          {column.items.map((item, k) => (
            <PageItem key={k} item={item} />
          ))}
        </Placed>
      ))}
      {grid !== null && (
        <Placed box={grid}>
          <PrintedGrid
            puzzle={puzzle}
            square={grid.square}
            number={grid.number}
            ink={ink}
          />
        </Placed>
      )}
      {aside !== null && (
        <Placed box={aside}>
          <div className="pp-aside" data-row={aside.row || undefined}>
            {[
              Copy.print.page.solvedBy,
              Copy.print.page.date,
              Copy.print.page.time,
            ].map((label) => (
              <div key={label} className="pp-write">
                {label}
              </div>
            ))}
            {code !== null && (
              <div className="pp-code">
                <div dangerouslySetInnerHTML={{ __html: code }} />
                <p>{Copy.print.page.code}</p>
              </div>
            )}
          </div>
        </Placed>
      )}
      {copyright !== null && (
        <Placed box={copyright}>
          <p className="pp-copyright">{words.copyright}</p>
        </Placed>
      )}
    </>
  );
}

function Placed({
  box,
  className = "",
  pt,
  under = 0,
  children,
}: {
  box: Box;
  className?: string;
  pt?: number;
  under?: number;
  children: ReactNode;
}) {
  return (
    <div
      className={`pp-placed ${className}`}
      style={{
        ...at(box),
        ...(pt !== undefined && { fontSize: mm((pt * 25.4) / 72) }),
      }}
    >
      {under > 0 && <div className="pp-under" style={{ height: mm(under) }} />}
      {children}
    </div>
  );
}

/** How thick the grid's edge is. It stands outside the squares. */
const RIM = 0.5;

/** The grid as shapes, so that black squares print where a browser leaves backgrounds out. */
export function PrintedGrid({
  puzzle: { cols, rows, blocks, numbers, circles, shadedCircles },
  square: u,
  number,
  ink,
}: {
  puzzle: Puzzle;
  square: number;
  number: number;
  ink: Ink;
}) {
  const width = u * cols;
  const height = u * rows;
  const placed = (cells: Iterable<number>) =>
    [...cells]
      .filter((cell) => cell >= 0 && cell < cols * rows)
      .map((cell) => ({
        cell,
        x: (cell % cols) * u,
        y: Math.floor(cell / cols) * u,
      }));
  const open = (cells: Iterable<number>) =>
    placed(cells).filter(({ cell }) => !blocks.has(cell));
  const lines = [
    ...Array.from(
      { length: cols - 1 },
      (_, i) => `M${(i + 1) * u} 0V${height}`,
    ),
    ...Array.from({ length: rows - 1 }, (_, i) => `M0 ${(i + 1) * u}H${width}`),
  ].join("");
  // Little ink: a black square is a small tile with air round it.
  const tile = u * 0.42;
  return (
    <svg
      className="pp-grid"
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${-RIM} ${-RIM} ${width + 2 * RIM} ${height + 2 * RIM}`}
      style={{
        width: mm(width + 2 * RIM),
        height: mm(height + 2 * RIM),
        margin: mm(-RIM),
      }}
    >
      {open(shadedCircles ?? []).map(({ cell, x, y }) => (
        <rect
          key={cell}
          data-mark="shade"
          x={x}
          y={y}
          width={u}
          height={u}
          className="pp-shade"
        />
      ))}
      {open(circles).map(({ cell, x, y }) => (
        <circle
          key={cell}
          data-mark="circle"
          cx={x + u / 2}
          cy={y + u / 2}
          r={u / 2 - 0.25}
          fill="none"
          className="pp-line"
          strokeWidth={0.2}
        />
      ))}
      <path d={lines} className="pp-line" strokeWidth={0.16} fill="none" />
      {placed(blocks).map(({ cell, x, y }) =>
        ink === "full" ? (
          <rect
            key={cell}
            data-mark="block"
            x={x - 0.02}
            y={y - 0.02}
            width={u + 0.04}
            height={u + 0.04}
            className="pp-ink"
          />
        ) : (
          <rect
            key={cell}
            data-mark="block"
            x={x + (u - tile) / 2}
            y={y + (u - tile) / 2}
            width={tile}
            height={tile}
            rx={tile * 0.2}
            className="pp-ink"
          />
        ),
      )}
      {/* A ring opens for the number it would run through. */}
      {open(circles)
        .filter(({ cell }) => numbers.has(cell))
        .map(({ cell, x, y }) => (
          <rect
            key={cell}
            x={x + u * 0.03}
            y={y + u * 0.03}
            width={
              u * 0.08 +
              String(numbers.get(cell)).length * number * 0.3528 * 0.62
            }
            height={u * 0.05 + number * 0.3}
            className={
              shadedCircles?.has(cell) === true ? "pp-shade" : "pp-paper"
            }
          />
        ))}
      {open(numbers.keys()).map(({ cell, x, y }) => (
        <text
          key={cell}
          x={x + u * 0.07}
          y={y + number * 0.3 + u * 0.075}
          fontSize={number * 0.3528}
          className="pp-ink"
        >
          {numbers.get(cell)}
        </text>
      ))}
      <rect
        x={-RIM / 2}
        y={-RIM / 2}
        width={width + RIM}
        height={height + RIM}
        className="pp-rim"
        strokeWidth={RIM}
        fill="none"
      />
    </svg>
  );
}
