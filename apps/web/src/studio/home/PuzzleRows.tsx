// The puzzles a maker is making: the latest with its picture and its name large, since that is most often
// what they are here for, then a line for each of the others. A press anywhere on one opens it.
import { useRef } from "react";
import type { ReactNode } from "react";
import { DotsHorizontalIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { ErrorLine } from "../../ui/ErrorLine";
import { relativeTime } from "../../ui/homeData";
import { LIST_ROW, LIST_ROW_ART, LIST_ROW_NAME } from "../../ui/listRow";
import { cx } from "../../ui/primitives";
import { Silhouette } from "../../ui/Silhouette";
import type { PuzzleSummary } from "../contracts";
import { GridPicture } from "./GridPicture";

const words = Copy.studio.list;
/** With this many or fewer the latest has more room, and its picture takes some. */
const FEW = 3;
/** A smaller grid's picture stays small, or its squares would be the largest thing on the page. */
const SMALL_SIDE = 9;

const LATEST =
  "relative flex items-center gap-3 border-b border-border pb-4 md:gap-5";
const FACT = "hidden shrink-0 text-ui text-text-muted lg:block";
const latestArt = (few: boolean, side: number): string =>
  cx(
    "aspect-square w-2/5 max-w-34 shrink-0",
    few && side > SMALL_SIDE && "md:max-w-52",
  );

export const titleOf = (puzzle: PuzzleSummary): string =>
  puzzle.title === "" ? words.untitled : puzzle.title;

/** A puzzle's black squares, as rows of text. */
export const maskOf = ({
  rows,
  cols,
  blocks,
}: Pick<PuzzleSummary, "rows" | "cols" | "blocks">): string[] => {
  const black = new Set(blocks);
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) =>
      black.has(row * cols + col) ? "#" : ".",
    ).join(""),
  );
};

/** What the list says of a puzzle beside its name. */
function factsOf(puzzle: PuzzleSummary, now: number) {
  const { filled, openSquares, published, savedAt } = puzzle;
  return {
    size: words.size({ cols: puzzle.cols, rows: puzzle.rows }),
    filled: published
      ? words.published
      : words.filled({
          percent: String(
            Math.floor((100 * filled.length) / Math.max(1, openSquares)),
          ),
        }),
    saved: words.saved({
      ago: relativeTime(new Date(savedAt).toISOString(), new Date(now)),
    }),
  };
}

export interface RowActions {
  readonly href: (id: string) => string;
  readonly onOpen: (puzzle: PuzzleSummary) => void;
  readonly onRename: (puzzle: PuzzleSummary) => void;
  readonly onDuplicate: (puzzle: PuzzleSummary) => void;
  readonly onExport: (puzzle: PuzzleSummary) => void;
  readonly onDelete: (puzzle: PuzzleSummary) => void;
  readonly onSaveToAccount: (puzzle: PuzzleSummary) => void;
}

export function PuzzleRows({
  puzzles,
  now,
  actions,
}: {
  puzzles: readonly PuzzleSummary[];
  now: number;
  actions: RowActions;
}) {
  const few = puzzles.length <= FEW;
  return (
    <ul className="m-0 list-none p-0">
      {puzzles.map((puzzle, i) => {
        const { size, filled, saved } = factsOf(puzzle, now);
        // One button wherever its puzzle stands: a rename makes the puzzle the latest, and the keyboard
        // is on the button.
        const menu = <Options key="menu" puzzle={puzzle} actions={actions} />;
        const kept = <Kept puzzle={puzzle} actions={actions} />;
        return i === 0 ? (
          <li key={puzzle.id} className={cx(LATEST, "st-latest")}>
            <GridPicture
              puzzle={puzzle}
              className={latestArt(few, Math.max(puzzle.rows, puzzle.cols))}
            />
            <div className="min-w-0 flex-1">
              <Name
                puzzle={puzzle}
                actions={actions}
                className="text-lead font-semibold md:text-title"
              />
              <p className="mt-1 text-ui text-text-muted">
                {size} · {filled}
              </p>
              <p className="m-0 text-ui text-text-muted">{saved}</p>
              {kept}
            </div>
            {menu}
          </li>
        ) : (
          <li key={puzzle.id} className={cx(LIST_ROW, "st-row relative")}>
            <Silhouette mask={maskOf(puzzle)} className={LIST_ROW_ART} />
            <div className="min-w-0 flex-1 py-1 lg:py-0">
              <Name
                puzzle={puzzle}
                actions={actions}
                className={LIST_ROW_NAME}
              />
              <p className="m-0 text-caption text-text-muted lg:hidden">
                {[size, filled, saved].join(" · ")}
              </p>
              {kept}
            </div>
            <p className={cx(FACT, "w-20 font-mono tabular-nums")}>{size}</p>
            <p className={cx(FACT, "w-24")}>{filled}</p>
            <p className={cx(FACT, "w-36")}>{saved}</p>
            {menu}
          </li>
        );
      })}
    </ul>
  );
}

/** The puzzle's name, which opens the puzzle, and is as large to press as the whole of its line. */
function Name({
  puzzle,
  actions,
  className,
}: {
  puzzle: PuzzleSummary;
  actions: RowActions;
  className: string;
}) {
  return (
    <a
      href={actions.href(puzzle.id)}
      className={cx("st-puzzle-link", className)}
      onClick={(e) => {
        // A new tab or window is the browser's to open.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        actions.onOpen(puzzle);
      }}
    >
      {titleOf(puzzle)}
    </a>
  );
}

/** What a maker would want to know before they lose the puzzle, and what there is to do about it. */
function Kept({
  puzzle,
  actions,
}: {
  puzzle: PuzzleSummary;
  actions: RowActions;
}): ReactNode {
  const { refused, goneFromAccount, canSaveToAccount } = puzzle;
  if (refused !== undefined)
    return (
      <ErrorLine className="text-caption [&>svg]:mt-px">
        {words.refused[refused]}
      </ErrorLine>
    );
  if (!goneFromAccount && !canSaveToAccount) return null;
  return (
    <p className="m-0 flex flex-wrap gap-x-3 text-caption text-text-muted">
      {goneFromAccount ? words.goneFromAccount : words.onlyHere}
      {canSaveToAccount && (
        <Button
          variant="quietLink"
          onClick={() => actions.onSaveToAccount(puzzle)}
        >
          {Copy.studio.account.save}
        </Button>
      )}
    </p>
  );
}

function Options({
  puzzle,
  actions,
}: {
  puzzle: PuzzleSummary;
  actions: RowActions;
}) {
  /** What was chosen. It starts once the menu has given the keyboard back to its button, so a dialog
   * gives the keyboard back there too. */
  const chosen = useRef<((puzzle: PuzzleSummary) => void) | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="icon-lg"
          aria-label={words.options({ title: titleOf(puzzle) })}
        >
          <DotsHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52"
        onCloseAutoFocus={(e) => {
          const run = chosen.current;
          chosen.current = null;
          if (run === null) return;
          e.preventDefault();
          trigger.current?.focus();
          run(puzzle);
        }}
      >
        <DropdownMenuItem
          onSelect={() => void (chosen.current = actions.onRename)}
        >
          {words.rename}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => void (chosen.current = actions.onDuplicate)}
        >
          {words.duplicate}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => void (chosen.current = actions.onExport)}
        >
          {Copy.studioFiles.export.row}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => void (chosen.current = actions.onDelete)}
        >
          {words.delete}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The list before it is here: as many lines as it had last time (docs/design/loading.md). */
export function PuzzleRowsLoading({ count }: { count: number }) {
  const few = count <= FEW;
  return (
    <div role="status" aria-busy aria-label={words.loading}>
      {Array.from({ length: count }, (_, i) =>
        i === 0 ? (
          <div key={i} className={LATEST}>
            <Skeleton className={latestArt(few, 15)} />
            <div className="min-w-0 flex-1">
              <div className="text-lead md:text-title">
                <SkeletonText bar="w-1/2" />
              </div>
              <div className="mt-1 text-ui">
                <SkeletonText bar="w-1/4" />
                <SkeletonText bar="w-1/4" />
              </div>
            </div>
          </div>
        ) : (
          <div key={i} className={LIST_ROW}>
            <Skeleton className={LIST_ROW_ART} />
            <div className="min-w-0 flex-1 py-1 lg:py-0">
              <div className="text-ui">
                <SkeletonText bar="w-1/3" />
              </div>
              <div className="text-caption lg:hidden">
                <SkeletonText bar="w-1/2" />
              </div>
            </div>
          </div>
        ),
      )}
    </div>
  );
}
