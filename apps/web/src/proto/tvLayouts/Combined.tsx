// PROTOTYPE (tv-layouts, round 2): throwaway. The combination the owner approved: Roll call is the
// everyday screen (activity glow, the QR as the roll's last seat), and the open clues take the
// screen during a stall or when a member turns them on from the remote. Open clues lists only the
// clues with an empty square, so the list shrinks as the room goes; every clue wraps whole, the
// type shrinks toward the 2.25 unit floor and then pages, never cuts. A lit clue carries its
// solvers' names beside its colour bar. When letters resume the board comes back.
//
// The change is calm and slow both ways: the roll steps out, the board glides to a small place on
// the right and dims a little, then the clues come up; back, the reverse. Reduce Motion cuts.
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import type { Clue } from "../../domain/types";
import { formatDuration } from "../../ui/gameTime";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { STALL_MS } from "../../party/tv/phase";
import { Baseline, SeatJoin } from "./Baseline";
import { RollColumn } from "./RollCall";
import {
  Board,
  Head,
  JOIN_CODE,
  JOIN_TITLE,
  JoinQr,
  OpenCluesContext,
  Prose,
  boxAt,
  clueKey,
  useNow,
  useRoom,
} from "./shared";
import type { LayoutProps, LitClue, Room } from "./shared";

/** Type sizes tried for the open clues, largest first, down to the TV's floor (units). */
const SIZES = [3.2, 3.0, 2.8, 2.6, 2.4, 2.25] as const;
/** How long a page of open clues holds before the next. */
const PAGE_MS = 12_000;

export function Combined({ room, clues, qr }: LayoutProps) {
  const r = useRoom(room);
  const { forced, remote } = useContext(OpenCluesContext);
  const now = useNow(1000);
  const reduced = useReducedMotion();
  // The TV's own stall (phase.ts): no letter for STALL_MS. The harness can force one.
  const stalled = forced || now - r.lastLetterAt >= STALL_MS;
  const mode = stalled || remote ? "open" : "roll";
  if (!clues) return <Baseline r={r} seat={qr ? <SeatJoin /> : undefined} />;

  const box = boxAt(r, 58);
  const open = [...r.puzzle.acrossClues, ...r.puzzle.downClues].filter((c) =>
    c.cells.some((cell) => !r.fills.has(cell)),
  );
  return (
    <div
      className="tvc-frame"
      data-mode={mode}
      data-reduced={reduced || undefined}
      style={{ "--tv-dim": mode === "open" ? 0.82 : 1 } as CSSProperties}
    >
      <div className="tvc-roll" aria-hidden={mode === "open" || undefined}>
        <RollColumn r={r} qr={qr} height={box.h} />
      </div>

      <div className="tvc-board">
        <Board r={r} box={box} />
      </div>

      <section className="tvc-open" aria-hidden={mode === "roll" || undefined}>
        <div className="tvc-open-head">
          <Head title={r.title} />
        </div>
        <div className="tvc-open-side">
          <div className="tvc-open-clock">
            <span className="tv-clock">{formatDuration(r.elapsed)}</span>
          </div>
          <div className="tvc-open-count">
            {open.length === 1
              ? "1 clue still open"
              : `${open.length} clues still open`}
          </div>
        </div>
        <OpenColumns r={r} open={open} active={mode === "open"} />
        {qr && (
          <div className="tvc-open-qr">
            <JoinQr />
            <div>
              <div className="tvp-join-title">{JOIN_TITLE}</div>
              <div className="tvp-join-code">{JOIN_CODE}</div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function OpenColumns({
  r,
  open,
  active,
}: {
  r: Room;
  open: readonly Clue[];
  active: boolean;
}) {
  const cols = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ size: number; pages: number }>({
    size: 2.6,
    pages: 1,
  });
  const [page, setPage] = useState(0);
  const lit = new Map<string, LitClue>(r.lit.map((l) => [l.key, l]));
  const across = open.filter((c) => c.direction === "across");
  const down = open.filter((c) => c.direction === "down");
  const sig = `${open.map(clueKey).join(",")}|${r.lit
    .map((l) => `${l.key}:${l.people.length}`)
    .join(",")}`;

  // The largest size at which every open clue fits whole; at the floor, as many pages as it takes.
  useLayoutEffect(() => {
    const el = cols.current;
    if (el === null) return;
    let chosen: number = SIZES[SIZES.length - 1] ?? 2.25;
    for (const size of SIZES) {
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
      () => setPage((p) => (p + 1) % pages),
      PAGE_MS,
    );
    return () => window.clearInterval(id);
  }, [active, pages]);

  return (
    <>
      {pages > 1 && (
        <div className="tvc-pages" aria-label={`Page ${shown + 1} of ${pages}`}>
          {shown + 1} of {pages}
          {Array.from({ length: pages }, (_, i) => (
            <span key={i} data-on={i === shown || undefined} />
          ))}
        </div>
      )}
      <div className="tvc-open-clues">
        <div
          key={shown}
          ref={cols}
          className="tvc-cols"
          style={
            {
              "--clue": fit.size,
              transform: `translateX(calc(-${shown} * (100% + var(--u) * 4)))`,
            } as CSSProperties
          }
        >
          {across.length > 0 && <h3 className="tvc-dir">Across</h3>}
          {across.map((c) => (
            <OpenClue key={clueKey(c)} clue={c} lit={lit.get(clueKey(c))} />
          ))}
          {down.length > 0 && <h3 className="tvc-dir">Down</h3>}
          {down.map((c) => (
            <OpenClue key={clueKey(c)} clue={c} lit={lit.get(clueKey(c))} />
          ))}
        </div>
      </div>
    </>
  );
}

function OpenClue({ clue, lit }: { clue: Clue; lit: LitClue | undefined }) {
  const style =
    lit === undefined
      ? undefined
      : ({
          "--who": lit.people[0]?.color,
          "--who2": lit.people[1]?.color ?? lit.people[0]?.color,
        } as CSSProperties);
  return (
    <div
      className="tvc-clue"
      data-lit={lit !== undefined || undefined}
      data-rest={lit?.resting || undefined}
      style={style}
    >
      <span className="tvc-num">{clue.number}</span>
      <span className="tvc-body">
        {lit !== undefined && (
          <span className="tvc-who">
            {lit.people.map((p, i) => (
              <span key={p.userId} style={{ color: p.color }}>
                {i > 0 ? ", " : ""}
                {p.name}
              </span>
            ))}
          </span>
        )}
        <span className="tvc-text">
          <Prose clue={clue} />
        </span>
      </span>
    </div>
  );
}
