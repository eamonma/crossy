// A small picture of a layout, drawn from the layout itself, so a changed one shows its true shape.
// The grid is the dark block.
import type { PanelId } from "../contracts";
import { BOOK } from "../panels";
import type { Layout, LayoutColumn } from "./format";

const [WIDTH, HEIGHT, GAP] = [20, 14, 1];

export function LayoutPicture({ layout }: { layout: Layout }) {
  // One still being made is drawn where it will be, so the layouts look like themselves.
  const shut = (tabs: readonly PanelId[]): boolean =>
    !tabs.some((tab) => BOOK.get(tab)?.notReady);
  const weight = (column: LayoutColumn): number => {
    if (column.main) return 0;
    if (column.shut && column.cells.some((cell) => shut(cell.tabs))) return 1.4;
    if (column.w !== null) return Math.max(2.5, column.w * 26);
    const wide = column.cells.some((cell) =>
      cell.tabs.some((tab) => BOOK.get(tab)?.idealSize === "wide"),
    );
    return wide ? 6.5 : 4;
  };
  const gaps = GAP * (layout.cols.length - 1);
  const beside = layout.cols.reduce((n, column) => n + weight(column), 0);
  const main = Math.max(5, WIDTH - gaps - beside);
  const scale = Math.min(1, (WIDTH - gaps - main) / (beside || 1));
  let x = 1;
  const blocks = layout.cols.flatMap((column, i) => {
    const w = column.main ? main : weight(column) * scale;
    const cells = column.cells.filter((cell) => !cell.shut || !shut(cell.tabs));
    const room = HEIGHT - GAP * (cells.length - 1);
    let y = 1;
    const drawn = cells.map((cell, j) => {
      const last = j === cells.length - 1;
      const share = cell.h ?? 1 / cells.length;
      const h = last ? HEIGHT + 1 - y : Math.max(3, share * room);
      const rect = (
        <rect
          key={`${i}-${j}`}
          x={x}
          y={y}
          width={w}
          height={h}
          rx={1}
          opacity={cell.on === "grid" ? 1 : 0.36}
        />
      );
      y += h + GAP;
      return rect;
    });
    x += w + GAP;
    return drawn;
  });
  return (
    <svg
      viewBox="0 0 22 16"
      className="st-layout-picture"
      fill="currentColor"
      aria-hidden
    >
      {blocks}
    </svg>
  );
}
