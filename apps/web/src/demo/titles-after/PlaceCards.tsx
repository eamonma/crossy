// Prototype, throwaway. Direction: Place cards. Axis: on the board, at the deed. Each title stands
// on the finished board as a small card beside its last tile, the title's name over who, readable
// without opening anything. The last tile itself stays clear: that is where the title's porcelain
// animal will stand, so a card never covers any title's last tile. A tap plays that title's moment.
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useMaybeEngine } from "../../endgame/playerContext";
import { useRestingTitles } from "../../endgame/titles/TitlesSection";
import {
  AnimalSpots,
  lastTile,
  namesOf,
  useNode,
  useProto,
  useSize,
} from "./shared";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Side = "right" | "left" | "above" | "below" | "corner" | "foot";
interface Placed extends Rect {
  side: Side;
}

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

const NO_SUBSCRIBE = () => () => {};

function useAtRest(): boolean {
  const engine = useMaybeEngine();
  return useSyncExternalStore(
    engine?.subscribe ?? NO_SUBSCRIBE,
    () => engine?.getSnapshot().atRestOnFinish ?? true,
  );
}

export function PlaceCards() {
  const resting = useRestingTitles();
  const board = useNode(".er-board");
  const atRest = useAtRest();
  if (!resting || !board) return null;
  return createPortal(<Layer board={board} hidden={!atRest} />, board);
}

function Layer({ board, hidden }: { board: HTMLElement; hidden: boolean }) {
  const { titles, puzzle, nameOf, colorOf, play, members } = useProto();
  const { w: W, h: H } = useSize(board);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const [placed, setPlaced] = useState<(Placed | null)[]>([]);
  const cols = puzzle.cols;
  const rows = puzzle.rows;
  const cw = W / cols;
  const ch = H / rows;

  // Lay out after measuring: the rarest (played last) first, so it gets the nearest seat.
  useLayoutEffect(() => {
    if (W === 0) return;
    const tileRect = (cell: number): Rect => ({
      x: (cell % cols) * cw,
      y: Math.floor(cell / cols) * ch,
      w: cw,
      h: ch,
    });
    const spots = titles
      .map(lastTile)
      .filter((c): c is number => c !== null)
      .map(tileRect);
    const deeds = titles.flatMap((t) => t.cells.map(tileRect));
    const out: (Placed | null)[] = titles.map(() => null);
    const taken: Rect[] = [];
    const order = titles.map((_, i) => i).reverse();
    for (const i of order) {
      const el = cards.current[i];
      const t = titles[i]!;
      if (!el) continue;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const cell = lastTile(t);
      const g = Math.max(3, cw * 0.14);
      let cands: Placed[];
      if (cell === null) {
        cands = [{ x: (W - w) / 2, y: H - h - g, w, h, side: "foot" }];
      } else {
        const r = tileRect(cell);
        const midY = r.y + r.h / 2 - h / 2;
        const midX = r.x + r.w / 2 - w / 2;
        cands = [
          { x: r.x + r.w + g, y: midY, w, h, side: "right" },
          { x: r.x - g - w, y: midY, w, h, side: "left" },
          { x: midX, y: r.y - g - h, w, h, side: "above" },
          { x: midX, y: r.y + r.h + g, w, h, side: "below" },
          { x: r.x + r.w + g, y: r.y - h + r.h * 0.3, w, h, side: "corner" },
          { x: r.x - g - w, y: r.y - h + r.h * 0.3, w, h, side: "corner" },
          { x: r.x + r.w + g, y: r.y + r.h * 0.7, w, h, side: "corner" },
          { x: r.x - g - w, y: r.y + r.h * 0.7, w, h, side: "corner" },
        ];
        // Slid along the tile's row or column, when the straight seats are crowded.
        for (const f of [-0.35, 0.35, -0.7, 0.7])
          cands.push(
            { x: midX + w * f, y: r.y - g - h, w, h, side: "corner" },
            { x: midX + w * f, y: r.y + r.h + g, w, h, side: "corner" },
          );
      }
      let best: Placed | null = null;
      let bestScore = Infinity;
      for (const [k, c] of cands.entries()) {
        const outside =
          c.x < 0 || c.y < 0 || c.x + c.w > W || c.y + c.h > H ? 1 : 0;
        let score = outside * 1e9 + k * 0.5;
        for (const r of taken) score += overlap(c, r) * 40;
        for (const s of spots) score += overlap(c, s) * 25;
        for (const d of deeds) score += overlap(c, d) * 1;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
      if (best === null) continue;
      const b: Placed = { ...best };
      // Kept inside the board if nothing fit cleanly.
      b.x = Math.min(Math.max(0, b.x), W - b.w);
      b.y = Math.min(Math.max(0, b.y), H - b.h);
      out[i] = b;
      taken.push(b);
    }
    setPlaced(out);
  }, [W, H, cw, ch, cols, titles]);

  const all = useMemo(() => members.map((m) => m.userId), [members]);

  return (
    <div
      className="ta-cards"
      data-hidden={hidden ? "" : undefined}
      data-small={cw < 30 ? "" : undefined}
    >
      <AnimalSpots cols={cols} rows={rows} />
      {titles.map((t, i) => {
        const p = placed[i];
        const who = t.userIds.length > 0 ? t.userIds : all;
        const bands = who.map((id) => colorOf(id));
        const names = namesOf(t, nameOf);
        return (
          <button
            key={i}
            ref={(el) => {
              cards.current[i] = el;
            }}
            type="button"
            className="ta-card"
            data-side={p?.side}
            data-room={t.userIds.length === 0 ? "" : undefined}
            style={
              {
                left: p ? p.x : 0,
                top: p ? p.y : 0,
                visibility: p ? "visible" : "hidden",
                "--ta-band": `linear-gradient(90deg, ${bands
                  .map(
                    (c, k) =>
                      `${c} ${(k / bands.length) * 100}% ${((k + 1) / bands.length) * 100}%`,
                  )
                  .join(", ")})`,
              } as CSSProperties
            }
            aria-label={`${t.name}${names ? `, ${names}` : ""}. ${t.line} Play this moment.`}
            title={t.line}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              play(i);
            }}
          >
            <span className="ta-card-name">{t.name}</span>
            {t.userIds.length > 0 ? (
              <span className="ta-card-who">{names}</span>
            ) : (
              <span className="ta-card-dots" aria-hidden>
                {who.map((id) => (
                  <i key={id} style={{ background: colorOf(id) }} />
                ))}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
