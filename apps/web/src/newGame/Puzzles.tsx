// The puzzles New game chooses from, as a list to read beside the board. The board shows whichever puzzle
// the pointer or the keyboard is on, so nothing covers the picture of what is being chosen.
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Cross2Icon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorLine } from "../ui/ErrorLine";
import { Silhouette } from "../ui/Silhouette";
import type { OnMake } from "./AddPuzzle";
import { vars } from "./Board";
import { factsOf, matching } from "./library";
import type { Item, Played } from "./library";
import type { Library } from "./useLibrary";

const C = Copy.create;

const GROUPS: readonly (readonly [Played, string])[] = [
  ["not", C.played.not],
  ["live", C.played.live],
  ["solved", C.played.solved],
];
/** Drawn at once, and again each time the end comes near: a puzzle is a hundred shapes. */
const AT_ONCE = 60;

export function PuzzleList({
  library,
  chosen,
  onChoose,
  onLook,
  onClose,
  onMake,
}: {
  library: Library;
  chosen: Item | null;
  onChoose: (puzzleId: string) => void;
  /** The puzzle under the pointer, or null once the pointer has left. */
  onLook: (item: Item | null) => void;
  onClose: () => void;
  onMake: OnMake | undefined;
}) {
  const { items, rest } = library;
  const [words, setWords] = useState("");
  const asked = words.trim();
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const found = useMemo(() => matching(items, words), [items, words]);
  // Escape puts back the puzzle that was chosen when the list opened.
  const [was] = useState(chosen?.puzzle.puzzleId);

  const [count, setCount] = useState(
    () =>
      Math.max(
        0,
        items.findIndex((item) => item === chosen),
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

  // It opens on the chosen puzzle, ready to be typed into where that opens no keyboard over the puzzles.
  useEffect(() => {
    box.current
      ?.querySelector("input:checked")
      ?.closest("label")
      ?.scrollIntoView({ block: "center" });
    (window.matchMedia("(pointer: fine)").matches
      ? search
      : title
    ).current?.focus({ preventScroll: true });
  }, []);

  const look = (next: string): void => {
    setWords(next);
    setCount(AT_ONCE);
    onLook(null);
    box.current?.scrollTo({ top: 0 });
  };
  const take = (item: Item | undefined): void => {
    if (item === undefined) return;
    onChoose(item.puzzle.puzzleId);
    onClose();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (words !== "") return look("");
      if (was !== undefined && was !== chosen?.puzzle.puzzleId) onChoose(was);
      onClose();
    }
    // Return takes the puzzle it is on. It would start the game from anywhere else in the form.
    const on = e.target;
    if (e.key === "Enter" && on instanceof HTMLInputElement) {
      e.preventDefault();
      take(
        on === search.current
          ? found[0]
          : items.find((one) => one.puzzle.puzzleId === on.dataset["puzzle"]),
      );
    }
  };
  const shown = found.slice(0, count);
  return (
    <div
      ref={box}
      className="ng-list"
      role="region"
      aria-label={Copy.shell.nav.puzzles}
      onPointerLeave={() => onLook(null)}
      onKeyDown={onKeyDown}
    >
      <header className="ng-list-head">
        <div className="ng-way-head">
          <h2 ref={title} tabIndex={-1} className="ng-heading outline-none">
            {Copy.shell.nav.puzzles}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={C.all.close}
            onClick={onClose}
          >
            <Cross2Icon />
          </Button>
        </div>
        <div className="ng-search">
          <MagnifyingGlassIcon aria-hidden />
          <Input
            ref={search}
            type="search"
            aria-label={C.search.placeholder}
            placeholder={C.search.placeholder}
            autoComplete="off"
            value={words}
            onChange={(e) => look(e.target.value)}
          />
        </div>
      </header>
      <div role="radiogroup" aria-label={Copy.shell.nav.puzzles}>
        {GROUPS.map(([played, says]) => {
          const some = shown.filter((item) => item.played === played);
          return (
            some.length > 0 && (
              <section key={played}>
                <h3>
                  {says}{" "}
                  <span>
                    {found.filter((item) => item.played === played).length}
                  </span>
                </h3>
                {some.map((item) => (
                  <Line
                    key={item.puzzle.puzzleId}
                    item={item}
                    chosen={item === chosen}
                    onChoose={onChoose}
                    onLook={onLook}
                    onTake={onClose}
                  />
                ))}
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
            {C.search.none({ words: asked })}
          </p>
          {onMake !== undefined && (
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => onMake(asked)}
            >
              {C.search.make({ words: asked })}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => {
              look("");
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

function Line({
  item,
  chosen,
  onChoose,
  onLook,
  onTake,
}: {
  item: Item;
  chosen: boolean;
  onChoose: (puzzleId: string) => void;
  onLook: (item: Item) => void;
  onTake: () => void;
}) {
  const { puzzleId, cols, rows, mask } = item.puzzle;
  const facts = factsOf(item.puzzle);
  return (
    <label
      className="ng-puzzle focus-host"
      onPointerEnter={(e) => e.pointerType === "mouse" && onLook(item)}
    >
      <input
        type="radio"
        name="every-puzzle"
        // What the line is called by somebody who cannot see it.
        aria-label={[item.title, facts, item.note]
          .filter((part) => part !== null)
          .join(", ")}
        data-puzzle={puzzleId}
        checked={chosen}
        onChange={() => onChoose(puzzleId)}
        // A press takes the puzzle, the chosen one too. A step onto it with the arrows only looks.
        onClick={(e) => e.detail > 0 && onTake()}
      />
      <span
        className="ng-art"
        style={vars({ "--cols": cols, "--rows": rows })}
        aria-hidden
      >
        <Silhouette mask={mask} muted={item.played === "solved"} />
      </span>
      <span className="ng-puzzle-words" aria-hidden>
        <span className="ng-puzzle-title">{item.title}</span>
        <span className="ng-puzzle-note">
          {/* The heading says that a puzzle is in progress, and not when one was solved. */}
          {[facts, ...(item.played === "solved" ? [item.note] : [])].join(
            " · ",
          )}
        </span>
      </span>
    </label>
  );
}
