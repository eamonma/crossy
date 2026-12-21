// The open clues as a clue view (owner ruling 2026-12-20): every clue with an empty square, Across
// then Down, across the whole frame with no board, each with its own row of squares under its text
// holding the room's fill as it stands (clueView.ts). A lit clue keeps the names of who is on it
// beside its colour bar, its row of squares outlined in their colour and each awake person's square
// lit, as their word is on the board. A clue is never cut: the type shrinks toward the TV's floor
// of 2.25 units, across one to three columns as the answers allow, until every clue fits whole,
// and only past the floor do the clues page, turning on their own. The room's reactions stand on
// their squares here (ClueViewStickers.tsx), never over a clue's text or number.
import { RebusText, rebusStyle } from "../../ui/RebusText";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../../domain/types";
import type { ReactionEntry } from "../../reactions/reactionModel";
import { ClueText } from "../../ui/ClueText";
import { richParts } from "../../ui/richText";
import { SquareStickers } from "./ClueViewStickers";
import type { SquareStickerMap } from "./ClueViewStickers";
import { COL_GAP, clueSquares, fitLadder, numberEm, seatsOn } from "./clueView";
import type { ClueFit, SquareMarks } from "./clueView";
import type { Box } from "./layout";
import { clueKey } from "./roll";
import type { LitClue } from "./roll";
import type { NewestWord } from "./words";

/** How long a page holds before the next. */
const PAGE_MS = 12_000;

export interface OpenClueListProps {
  open: readonly Clue[];
  lit: readonly LitClue[];
  fills: ReadonlyMap<number, string>;
  marks: SquareMarks;
  words: readonly NewestWord[];
  /** People whose word rests: their square goes out. */
  resting: ReadonlySet<string>;
  colorOf: (userId: string) => string;
  onNight: (wire: string) => string;
  /** The open clues hold the screen: pages turn only then. */
  active: boolean;
  /** Where the clues stand (TV units). */
  box: Box;
  /** Reports the page count and the page showing, for the head's line. */
  onPages: (pages: number, shown: number) => void;
  /** Reports the clues on the page showing, by key, in screen order: where a sticker can land.
   * Null until the list has measured its pages. */
  onShown: (keys: readonly string[] | null) => void;
  /** The room's stickers on the clues' squares (ClueViewStickers.tsx). */
  stickers: SquareStickerMap;
  reduced: boolean;
}

export function OpenClueList({
  open,
  lit,
  fills,
  marks,
  words,
  resting,
  colorOf,
  onNight,
  active,
  box,
  onPages,
  onShown,
  stickers,
  reduced,
}: OpenClueListProps) {
  const cols = useRef<HTMLDivElement>(null);
  const longest = open.reduce((n, c) => Math.max(n, c.cells.length), 1);
  const maxNumber = open.reduce((n, c) => Math.max(n, c.number), 0);
  const ladder = fitLadder(box.w, longest, maxNumber);
  const floor = ladder[ladder.length - 1] as ClueFit;
  const [fit, setFit] = useState<{
    fit: ClueFit;
    pages: number;
    /** Each clue's page, by key, as "key:page" joined, compared whole; null until measured. */
    pageOf: string | null;
  }>({
    fit: floor,
    pages: 1,
    pageOf: null,
  });
  const [page, setPage] = useState(0);
  const litBy = new Map(lit.map((l) => [l.key, l]));
  const across = open.filter((c) => c.direction === "across");
  const down = open.filter((c) => c.direction === "down");
  // What changes a clue's height: which clues are open, who is on them, and the room's width.
  // Letters land in squares of a fixed size, so a fill never re-fits the screen.
  const sig = `${box.w}|${open.map(clueKey).join(",")}|${lit
    .map((l) => `${l.key}:${l.people.map((x) => x.userId).join("+")}`)
    .join(",")}`;

  // The largest type at which every clue fits whole, in the fewest columns at that size; at the
  // floor, as many pages as it takes. Columns overflow sideways, so a list that does not fit is
  // wider than its box.
  useLayoutEffect(() => {
    const el = cols.current;
    if (el === null) return;
    const set = (f: ClueFit) => {
      el.style.setProperty("--clue", String(f.size));
      el.style.setProperty("--cols", String(f.cols));
      el.style.setProperty("--sq", String(f.square));
    };
    let chosen = floor;
    for (const f of ladder) {
      set(f);
      if (el.scrollWidth <= el.clientWidth + 2) {
        chosen = f;
        break;
      }
    }
    set(chosen);
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    // A page is the box's width and one gap; a box not laid out yet is one page.
    const step = el.clientWidth + gap;
    const pages =
      el.clientWidth > 0
        ? Math.max(1, Math.round((el.scrollWidth + gap) / step))
        : 1;
    // Each clue's page, from where its column stands against the page showing.
    const base = el.getBoundingClientRect().left;
    const pageOf = [...el.querySelectorAll<HTMLElement>(".tv-open-clue")]
      .map((c) => {
        const at = c.getBoundingClientRect().left - base;
        const n = el.clientWidth > 0 ? Math.floor((at + 1) / step) : 0;
        return `${c.dataset.clue ?? ""}:${Math.max(0, n)}`;
      })
      .join(",");
    setFit((prev) =>
      prev.fit.size === chosen.size &&
      prev.fit.cols === chosen.cols &&
      prev.fit.square === chosen.square &&
      prev.pages === pages &&
      prev.pageOf === pageOf
        ? prev
        : { fit: chosen, pages, pageOf },
    );
    // The ladder follows from the signature.
  }, [sig]);

  const pages = fit.pages;
  const shown = page % pages;
  // The clues on the page showing, in screen order: Across, then Down.
  const onPage = (fit.pageOf ?? "")
    .split(",")
    .filter((kv) => kv.endsWith(`:${shown}`))
    .map((kv) => kv.slice(0, kv.lastIndexOf(":")))
    .join(",");
  const measured = fit.pageOf !== null;
  useLayoutEffect(
    () => onShown(!measured ? null : onPage === "" ? [] : onPage.split(",")),
    [onShown, onPage, measured],
  );
  useEffect(() => {
    if (!active || pages < 2) return;
    const id = window.setInterval(
      () => setPage((n) => (n + 1) % pages),
      PAGE_MS,
    );
    return () => window.clearInterval(id);
  }, [active, pages]);
  useEffect(() => onPages(pages, shown), [onPages, pages, shown]);

  const entry = (c: Clue) => {
    const on = litBy.get(clueKey(c));
    return (
      <OpenClue
        key={clueKey(c)}
        clue={c}
        lit={on}
        fills={fills}
        marks={marks}
        seats={seatsOn(on, words, resting)}
        colorOf={colorOf}
        onNight={onNight}
        stickers={stickers.get(clueKey(c))}
        reduced={reduced}
      />
    );
  };

  return (
    <div
      className="tv-open-clues"
      style={{
        left: `calc(var(--u) * ${box.x})`,
        top: `calc(var(--u) * ${box.y})`,
        width: `calc(var(--u) * ${box.w})`,
        height: `calc(var(--u) * ${box.h})`,
      }}
    >
      <div
        key={shown}
        ref={cols}
        className="tv-open-cols"
        data-size={fit.fit.size}
        data-cols={fit.fit.cols}
        style={
          {
            "--clue": fit.fit.size,
            "--cols": fit.fit.cols,
            "--sq": fit.fit.square,
            "--col-gap": COL_GAP,
            "--num": numberEm(maxNumber),
            transform: `translateX(calc(-${shown} * (100% + var(--u) * ${COL_GAP})))`,
          } as CSSProperties
        }
      >
        {across.length > 0 && (
          <h3 className="tv-open-dir">
            {Copy.solve.direction.name({ direction: "across" })}
          </h3>
        )}
        {across.map(entry)}
        {down.length > 0 && (
          <h3 className="tv-open-dir">
            {Copy.solve.direction.name({ direction: "down" })}
          </h3>
        )}
        {down.map(entry)}
      </div>
    </div>
  );
}

/** The page count and dots, for the head's line under the clock. */
export function OpenPages({ pages, shown }: { pages: number; shown: number }) {
  if (pages < 2) return null;
  return (
    <span className="tv-open-pages">
      {Array.from({ length: pages }, (_, i) => (
        <span key={i} data-on={i === shown || undefined} aria-hidden />
      ))}
      {Copy.party.openClues.page({ page: shown + 1, pages })}
    </span>
  );
}

function OpenClue({
  clue,
  lit,
  fills,
  marks,
  seats,
  colorOf,
  onNight,
  stickers,
  reduced,
}: {
  clue: Clue;
  lit: LitClue | undefined;
  fills: ReadonlyMap<number, string>;
  marks: SquareMarks;
  seats: ReadonlyMap<number, string>;
  colorOf: (userId: string) => string;
  onNight: (wire: string) => string;
  /** The stickers on this clue's squares, by square. */
  stickers: ReadonlyMap<number, readonly ReactionEntry[]> | undefined;
  reduced: boolean;
}) {
  const first = lit?.people[0];
  const second = lit?.people[1] ?? first;
  const style =
    first === undefined || second === undefined
      ? undefined
      : ({
          "--who": onNight(first.color),
          "--who2": onNight(second.color),
        } as CSSProperties);
  return (
    <div
      className="tv-open-clue"
      data-clue={clueKey(clue)}
      data-lit={lit !== undefined || undefined}
      data-rest={lit?.resting || undefined}
      style={style}
    >
      <span className="tv-open-num">{clue.number}</span>
      <span className="tv-open-body">
        {lit !== undefined && (
          <span className="tv-open-who">
            {whoParts(lit.people.length).map((part, i) => {
              if (!("arg" in part)) return <span key={i}>{part.text}</span>;
              const p = lit.people[Number(part.arg.slice(1))];
              return p === undefined ? null : (
                <span key={p.userId} style={{ color: onNight(p.color) }}>
                  {p.name}
                </span>
              );
            })}
          </span>
        )}
        <span className="tv-open-text">
          <ClueText clue={clue} />
        </span>
        <span className="tv-open-squares">
          {clueSquares(clue, fills, marks, seats).map((s) => (
            <span
              key={s.cell}
              className="tv-sq"
              data-cell={s.cell}
              data-pencil={s.pencil || undefined}
              data-wrong={s.wrong || undefined}
              data-here={s.who !== null || undefined}
              style={
                {
                  ...(s.who === null ? {} : { "--at": colorOf(s.who) }),
                  ...(s.letter === null ? {} : rebusStyle(s.letter)),
                } as CSSProperties
              }
            >
              {s.letter !== null && (
                <span key={s.letter}>
                  <RebusText value={s.letter} />
                </span>
              )}
              {stickers?.has(s.cell) && (
                <SquareStickers
                  entries={stickers.get(s.cell) as readonly ReactionEntry[]}
                  reduced={reduced}
                />
              )}
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}

/** Names read in a row, "Sena, Bartholomew", split at each name so each takes its colour. */
function whoParts(n: number) {
  const names = Array.from({ length: n }, (_, i) => `p${i}`);
  return richParts(
    (a: Record<string, string>) =>
      names
        .map((k) => a[k] ?? "")
        .reduceRight((rest, first) => Copy.common.list.series({ first, rest })),
    names,
  );
}
