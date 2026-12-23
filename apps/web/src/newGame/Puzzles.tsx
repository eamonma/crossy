// The puzzles New game chooses from: a row of the next ones under the board, and all of them on a wall
// with a search. Every puzzle is drawn at one size for each square, so a big puzzle is big.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import {
  CheckIcon,
  Cross2Icon,
  MagnifyingGlassIcon,
} from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorLine } from "../ui/ErrorLine";
import { Silhouette } from "../ui/Silhouette";
import { vars } from "./Board";
import { factsOf, matching, sizeOf } from "./library";
import type { Item, Played } from "./library";
import type { Library } from "./useLibrary";

const C = Copy.create;

/** What a tile is called by somebody who cannot see it. */
const spoken = (item: Item): string =>
  [item.title, factsOf(item.puzzle), item.note]
    .filter((part) => part !== null)
    .join(", ");

function Art({ item, chosen }: { item: Item; chosen: boolean }) {
  return (
    <span className="ng-art" data-chosen={chosen || undefined}>
      <Silhouette
        mask={item.puzzle.mask}
        muted={item.played === "solved" && !chosen}
        className="ng-art-puzzle"
      />
      <span className="ng-check" aria-hidden>
        <CheckIcon />
      </span>
    </span>
  );
}

function Tile({
  item,
  name,
  chosen,
  onChoose,
  onTake,
  words = false,
}: {
  item: Item;
  name: string;
  chosen: boolean;
  onChoose: (puzzleId: string) => void;
  /** A press on the tile, and not a step onto it with the arrows. */
  onTake?: () => void;
  words?: boolean;
}) {
  const { puzzleId, cols, rows, title, author } = item.puzzle;
  return (
    <label
      className="ng-tile"
      title={words ? undefined : item.title}
      style={vars({ "--cols": cols, "--rows": rows })}
    >
      <input
        type="radio"
        name={name}
        className="sr-only"
        aria-label={spoken(item)}
        data-puzzle={puzzleId}
        checked={chosen}
        onChange={() => onChoose(puzzleId)}
        // A press on the puzzle that is chosen already changes nothing, and is an answer all the same.
        onClick={(e) => e.detail > 0 && onTake?.()}
      />
      <Art item={item} chosen={chosen} />
      {words && (
        <span className="ng-tile-words" aria-hidden>
          <span className="ng-tile-title">{item.title}</span>
          <span className="ng-tile-note">
            {/* A puzzle with no title is called by its size already. */}
            {title === null ? author : sizeOf(item.puzzle)}
          </span>
          {item.note !== null && (
            <span className="ng-tile-note">{item.note}</span>
          )}
        </span>
      )}
    </label>
  );
}

const tileOf = (box: Element | null, puzzleId: string | undefined) =>
  puzzleId === undefined
    ? null
    : (box
        ?.querySelector(`[data-puzzle="${CSS.escape(puzzleId)}"]`)
        ?.closest<HTMLElement>(".ng-tile") ?? null);

/* ---- The row under the board ---- */

/** Past this many a row is no way to look, and Show all puzzles is. */
const IN_ROW = 30;

export function PuzzleRow({
  items,
  chosen,
  waits,
  onChoose,
  children,
}: {
  items: readonly Item[];
  chosen: Item | null;
  waits: boolean;
  onChoose: (puzzleId: string) => void;
  /** The buttons beside the row. */
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const chosenId = chosen?.puzzle.puzzleId;
  const some = items.slice(0, IN_ROW);
  // One chosen from further down stands at the front, and stays there while others are looked at: the row
  // never moves under the finger that is on it.
  const [guest, setGuest] = useState<string | null>(null);
  if (chosen !== null && !some.includes(chosen) && guest !== chosenId)
    setGuest(chosenId!);
  const asGuest = some.some((item) => item.puzzle.puzzleId === guest)
    ? undefined
    : items.find((item) => item.puzzle.puzzleId === guest);
  const listed = asGuest === undefined ? some : [asGuest, ...some];
  useEffect(() => {
    const box = row.current;
    const tile = tileOf(box, chosenId);
    if (box === null || tile === null) return;
    const left = tile.offsetLeft - box.offsetLeft;
    const right = left + tile.offsetWidth;
    if (
      left < box.scrollLeft + 24 ||
      right > box.scrollLeft + box.clientWidth - 24
    )
      box.scrollTo({ left: left - (box.clientWidth - tile.offsetWidth) / 2 });
  }, [chosenId]);
  return (
    <div className="ng-shelf">
      <div
        ref={row}
        className="ng-row"
        role="radiogroup"
        aria-label={C.yourPuzzles}
      >
        {waits
          ? [15, 15, 15, 15].map((cols, i) => (
              <div
                key={i}
                className="ng-tile"
                style={vars({ "--cols": cols, "--rows": cols })}
              >
                <span className="ng-art">
                  <Skeleton className="size-full" />
                </span>
              </div>
            ))
          : listed.map((item) => (
              <Tile
                key={item.puzzle.puzzleId}
                item={item}
                name="puzzle"
                chosen={item === chosen}
                onChoose={onChoose}
              />
            ))}
      </div>
      <div className="ng-buttons">{children}</div>
    </div>
  );
}

/* ---- Every puzzle ---- */

const GROUPS: readonly (readonly [Played, string])[] = [
  ["not", C.played.not],
  ["live", C.played.live],
  ["solved", C.played.solved],
];
/** Drawn at once, and again each time the end comes near: a puzzle is a hundred shapes. */
const AT_ONCE = 60;

/** Up and down go to the puzzle above and below, which a group of radio buttons does not do by itself. */
function goUpOrDown(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
  const from = (e.target as Element).closest(".ng-tile");
  if (from === null) return;
  e.preventDefault();
  const down = e.key === "ArrowDown";
  const at = from.getBoundingClientRect();
  const middle = (box: DOMRect): number => box.left + box.width / 2;
  const further = [...e.currentTarget.querySelectorAll(".ng-tile")]
    .map((tile) => ({ tile, box: tile.getBoundingClientRect() }))
    // Tiles in a line stand on one foot.
    .filter(({ box }) =>
      down ? box.bottom > at.bottom + 4 : box.bottom < at.bottom - 4,
    );
  const line = Math.min(
    ...further.map(({ box }) => Math.abs(box.bottom - at.bottom)),
  );
  const next = further
    .filter(({ box }) => Math.abs(box.bottom - at.bottom) < line + 4)
    .sort(
      (a, b) =>
        Math.abs(middle(a.box) - middle(at)) -
        Math.abs(middle(b.box) - middle(at)),
    )[0];
  const input = next?.tile.querySelector("input");
  if (input == null) return;
  input.focus();
  input.click();
  next!.tile.scrollIntoView({ block: "nearest" });
}

export function PuzzleWall({
  library,
  chosen,
  onChoose,
  onClose,
  buttons,
  children,
}: {
  library: Library;
  chosen: Item | null;
  onChoose: (puzzleId: string) => void;
  onClose: () => void;
  /** The ways to get a puzzle, beside the search. */
  buttons: ReactNode;
  /** The ways to add a puzzle, when they are open. */
  children: ReactNode;
}) {
  const adding = Boolean(children);
  const { items, rest } = library;
  const [words, setWords] = useState("");
  const heading = useId();
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const found = useMemo(() => matching(items, words), [items, words]);
  const chosenId = chosen?.puzzle.puzzleId;

  const [count, setCount] = useState(
    () =>
      Math.max(
        0,
        items.findIndex((item) => item.puzzle.puzzleId === chosenId),
      ) + AT_ONCE,
  );
  const end = useRef<HTMLDivElement>(null);
  const more = found.length > count;
  useEffect(() => {
    if (!more || end.current === null) return;
    const near = new IntersectionObserver(
      (seen) => {
        if (seen.some((one) => one.isIntersecting))
          setCount((n) => n + AT_ONCE);
      },
      { root: box.current, rootMargin: "100% 0px" },
    );
    near.observe(end.current);
    return () => near.disconnect();
  }, [more, count]);

  // It opens on the chosen puzzle, or on the ways to add one, ready to be typed into where that opens no keyboard over the puzzles.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (!adding)
      tileOf(box.current, chosenId)?.scrollIntoView({ block: "nearest" });
    (window.matchMedia("(pointer: fine)").matches
      ? search
      : title
    ).current?.focus({ preventScroll: true });
  }, [adding, chosenId]);

  const take = (item: Item | undefined): void => {
    if (item === undefined) return;
    onChoose(item.puzzle.puzzleId);
    onClose();
  };
  const shown = found.slice(0, count);
  return (
    <div
      ref={box}
      className="ng-wall"
      role="region"
      aria-labelledby={heading}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          if (words === "") onClose();
          else setWords("");
        }
        // Return takes the puzzle it is on. It would start the game from anywhere else in the form.
        const on = e.target as HTMLElement;
        if (e.key === "Enter" && on instanceof HTMLInputElement) {
          e.preventDefault();
          take(
            on === search.current
              ? found[0]
              : items.find(
                  (one) => one.puzzle.puzzleId === on.dataset["puzzle"],
                ),
          );
        }
      }}
    >
      <header className="ng-wall-head">
        <h2 id={heading} ref={title} tabIndex={-1} className="ng-heading">
          {C.yourPuzzles}
        </h2>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>
          <Cross2Icon />
          {C.all.close}
        </Button>
        <div className="ng-tools">
          <div className="ng-search">
            <MagnifyingGlassIcon aria-hidden />
            <Input
              ref={search}
              type="search"
              aria-label={C.search.label}
              placeholder={C.search.placeholder}
              autoComplete="off"
              value={words}
              onChange={(e) => {
                setWords(e.target.value);
                setCount(AT_ONCE);
              }}
            />
          </div>
          {buttons}
        </div>
      </header>
      {children}
      <div role="radiogroup" aria-label={C.yourPuzzles} onKeyDown={goUpOrDown}>
        {GROUPS.map(([played, says]) => {
          const some = shown.filter((item) => item.played === played);
          return (
            some.length > 0 && (
              <section key={played} className="ng-group" data-played={played}>
                {/* One kind of puzzle needs no heading. */}
                {some.length < found.length && (
                  <h3 className="ng-heading">{says}</h3>
                )}
                <div className="ng-tiles">
                  {some.map((item) => (
                    <Tile
                      key={item.puzzle.puzzleId}
                      item={item}
                      name="every-puzzle"
                      chosen={item === chosen}
                      onChoose={onChoose}
                      onTake={onClose}
                      words
                    />
                  ))}
                </div>
              </section>
            )
          );
        })}
      </div>
      {more && <div ref={end} />}
      {rest === "failed" && !more && (
        <div className="ng-aside">
          <ErrorLine>{C.restFailed}</ErrorLine>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={library.retry}
          >
            {Copy.puzzles.retry}
          </Button>
        </div>
      )}
      {found.length === 0 && rest === "loading" && (
        <p role="status" className="ng-aside m-0 text-text-muted">
          {Copy.puzzles.loading}
        </p>
      )}
      {found.length === 0 && rest === "done" && (
        <div className="ng-aside">
          <p role="status" className="m-0 text-text">
            {C.search.none({ words: words.trim() })}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={() => {
              setWords("");
              search.current?.focus();
            }}
          >
            {C.search.clear}
          </Button>
        </div>
      )}
    </div>
  );
}
