// PROTOTYPE (tv-layouts): throwaway. Newspaper: every clue on the screen, Across to the left of the
// board and Down to the right, the way a paper sets them. The clues people are on are lit in their
// colours and open to two lines; filled ones step back; each column glides to keep its newest lit
// clue in view. The board gives up four units to the columns. The join QR sits with the room's
// name, the way a front page carries its code.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Clue } from "../../domain/types";
import { Baseline, MastheadJoin } from "./Baseline";
import { Board, Head, Prose, Strip, boxAt, clueKey, useRoom } from "./shared";
import type { LayoutProps, LitClue, Room } from "./shared";
import { formatDuration } from "../../ui/gameTime";
import { Copy } from "@crossy/copy/web";

export function Newspaper({ room, clues, qr }: LayoutProps) {
  const r = useRoom(room);
  if (!clues) return <Baseline r={r} masthead={qr} />;
  const box = boxAt(r, 46);
  const height = { height: `calc(var(--u) * ${box.h})` };
  return (
    <div className="tv-stage tvp-news-stage">
      <div className="tv-side tvp-news-col" style={height}>
        <Head title={r.title} />
        {qr && <MastheadJoin />}
        <Column r={r} heading="Across" list={r.puzzle.acrossClues} />
      </div>
      <Board r={r} box={box} />
      <div className="tv-side tvp-news-col" style={height}>
        <div className="tvp-news-clock">
          <span className="tv-clock">{formatDuration(r.elapsed)}</span>
          <span className="tv-line">
            {Copy.party.progress({
              solved: r.progress.solved,
              total: r.progress.total,
            })}
          </span>
        </div>
        <Column r={r} heading="Down" list={r.puzzle.downClues} />
      </div>
      <Strip r={r} />
    </div>
  );
}

function Column({
  r,
  heading,
  list,
}: {
  r: Room;
  heading: string;
  list: readonly Clue[];
}) {
  const view = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLOListElement>(null);
  const [offset, setOffset] = useState(0);
  const litBy = new Map<string, LitClue>(r.lit.map((l) => [l.key, l]));
  // The column follows the newest lit clue it holds.
  const target = r.lit.find((l) => list.includes(l.clue))?.key ?? null;

  useLayoutEffect(() => {
    const v = view.current;
    const ol = inner.current;
    if (v === null || ol === null || target === null) return;
    const li = ol.querySelector<HTMLElement>(`[data-key="${target}"]`);
    if (li === null) return;
    const max = Math.max(0, ol.scrollHeight - v.clientHeight);
    const want = Math.min(max, li.offsetTop - v.clientHeight * 0.32);
    // Start the window on a whole clue, never half of one under the top edge.
    let top = 0;
    for (const item of ol.children) {
      const y = (item as HTMLElement).offsetTop;
      if (y > want) break;
      top = y;
    }
    setOffset(top);
  }, [target, r.lit.length]);

  return (
    <section className="tvp-news">
      <h2 className="tvp-news-heading">{heading}</h2>
      <div className="tvp-news-view" ref={view}>
        <ol
          ref={inner}
          className="tvp-news-list"
          style={{ transform: `translateY(${-offset}px)` }}
        >
          {list.map((c) => {
            const key = clueKey(c);
            const lit = litBy.get(key);
            const filled = c.cells.every((cell) => r.fills.has(cell));
            return (
              <li
                key={key}
                data-key={key}
                className="tvp-news-item"
                data-lit={lit !== undefined || undefined}
                data-rest={lit?.resting || undefined}
                data-filled={(filled && lit === undefined) || undefined}
                style={
                  lit === undefined
                    ? undefined
                    : ({
                        "--who": lit.people[0]?.color,
                        "--who2": lit.people[1]?.color ?? lit.people[0]?.color,
                      } as CSSProperties)
                }
              >
                <span className="tvp-news-num">{c.number}</span>
                <span className="tvp-news-text">
                  <Prose clue={c} />
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
