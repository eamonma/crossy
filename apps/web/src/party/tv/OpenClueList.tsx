// The open clues (owner ruling 2026-12-19): every clue with an empty square, Across then Down, in
// two columns across the left of the TV, each lit clue with the names of who is on it beside its
// colour bar. A clue is never cut: the type shrinks toward the TV's floor of 2.25 units until every
// clue fits whole, and only past the floor do the clues page, turning on their own.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../../domain/types";
import { ClueText } from "../../ui/ClueText";
import { richParts } from "../../ui/richText";
import { OPEN } from "./layout";
import { clueKey } from "./roll";
import type { LitClue } from "./roll";

/** Type sizes tried for the clues, largest first, down to the TV's floor (units). */
export const CLUE_SIZES = [3.2, 3.0, 2.8, 2.6, 2.4, 2.25] as const;
/** How long a page holds before the next. */
const PAGE_MS = 12_000;

export function OpenClueList({
  open,
  lit,
  onNight,
  active,
  pagesX,
}: {
  open: readonly Clue[];
  lit: readonly LitClue[];
  onNight: (wire: string) => string;
  /** The open clues hold the screen: pages turn only then. */
  active: boolean;
  /** Where the page count stands, under the board's column (units). */
  pagesX: number;
}) {
  const cols = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ size: number; pages: number }>({
    size: 2.6,
    pages: 1,
  });
  const [page, setPage] = useState(0);
  const litBy = new Map(lit.map((l) => [l.key, l]));
  const across = open.filter((c) => c.direction === "across");
  const down = open.filter((c) => c.direction === "down");
  const sig = `${open.map(clueKey).join(",")}|${lit
    .map((l) => `${l.key}:${l.people.map((x) => x.userId).join("+")}`)
    .join(",")}`;

  // The largest size at which every clue fits whole; at the floor, as many pages as it takes.
  // Columns overflow sideways, so a list that does not fit is wider than its box.
  useLayoutEffect(() => {
    const el = cols.current;
    if (el === null) return;
    let chosen: number = CLUE_SIZES[CLUE_SIZES.length - 1] ?? 2.25;
    for (const size of CLUE_SIZES) {
      el.style.setProperty("--clue", String(size));
      if (el.scrollWidth <= el.clientWidth + 2) {
        chosen = size;
        break;
      }
    }
    el.style.setProperty("--clue", String(chosen));
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const pages = Math.max(
      1,
      Math.round((el.scrollWidth + gap) / (el.clientWidth + gap)),
    );
    setFit((f) =>
      f.size === chosen && f.pages === pages ? f : { size: chosen, pages },
    );
  }, [sig]);

  const pages = fit.pages;
  const shown = page % pages;
  useEffect(() => {
    if (!active || pages < 2) return;
    const id = window.setInterval(
      () => setPage((n) => (n + 1) % pages),
      PAGE_MS,
    );
    return () => window.clearInterval(id);
  }, [active, pages]);

  return (
    <>
      {pages > 1 && (
        <div
          className="tv-open-pages"
          style={{ left: `calc(var(--u) * ${pagesX})` }}
        >
          {Copy.party.openClues.page({ page: shown + 1, pages })}
          {Array.from({ length: pages }, (_, i) => (
            <span key={i} data-on={i === shown || undefined} aria-hidden />
          ))}
        </div>
      )}
      <div
        className="tv-open-clues"
        style={{
          left: `calc(var(--u) * ${OPEN.cluesX})`,
          top: `calc(var(--u) * ${OPEN.cluesY})`,
          width: `calc(var(--u) * ${OPEN.cluesW})`,
          height: `calc(var(--u) * ${OPEN.cluesH})`,
        }}
      >
        <div
          key={shown}
          ref={cols}
          className="tv-open-cols"
          data-size={fit.size}
          style={
            {
              "--clue": fit.size,
              transform: `translateX(calc(-${shown} * (100% + var(--u) * 2.5)))`,
            } as CSSProperties
          }
        >
          {across.length > 0 && (
            <h3 className="tv-open-dir">
              {Copy.solve.direction.name({ direction: "across" })}
            </h3>
          )}
          {across.map((c) => (
            <OpenClue
              key={clueKey(c)}
              clue={c}
              lit={litBy.get(clueKey(c))}
              onNight={onNight}
            />
          ))}
          {down.length > 0 && (
            <h3 className="tv-open-dir">
              {Copy.solve.direction.name({ direction: "down" })}
            </h3>
          )}
          {down.map((c) => (
            <OpenClue
              key={clueKey(c)}
              clue={c}
              lit={litBy.get(clueKey(c))}
              onNight={onNight}
            />
          ))}
        </div>
      </div>
    </>
  );
}

function OpenClue({
  clue,
  lit,
  onNight,
}: {
  clue: Clue;
  lit: LitClue | undefined;
  onNight: (wire: string) => string;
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
