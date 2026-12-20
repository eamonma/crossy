// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
//
// Lifted's drawing (party/tv/LiftedWord.tsx), driven by one clock the harness owns so the word, its
// rows and the tape stay on the same frame, and so a still can be taken at any moment. The squares
// are LiftedWord's own, copied; the flight is lifted.ts's. Its target is the variant's to choose:
// in place (Lifted), or into a card.
import type { CSSProperties } from "react";
import { SETTLED_WASH_ALPHA, WASH_ALPHA } from "../../ui/mosaicReveal";
import type { Face } from "../../party/follower/wordScreening";
import { flight, squares } from "../../party/tv/lifted";
import type { Rect, Run } from "../../party/tv/lifted";

const CELL = 36;

const letterSize = (length: number): number =>
  length <= 1 ? 24 : length === 2 ? 15 : length === 3 ? 11 : 8.5;

export const at = (r: Rect): CSSProperties => ({
  left: `calc(var(--u) * ${r.x})`,
  top: `calc(var(--u) * ${r.y})`,
  width: `calc(var(--u) * ${r.size})`,
  height: `calc(var(--u) * ${r.size})`,
});

export function Lift({
  from,
  to,
  open,
  faces,
  ink,
  step,
  settled,
  number,
  colorOf,
  reduced,
  veil,
  layer = "all",
}: {
  /** The word on the board. */
  from: Run;
  /** Where it rises to. */
  to: Run;
  /** 0 on the board, 1 up. */
  open: number;
  faces: readonly Face[];
  ink: number;
  step: number;
  settled: boolean;
  number: number;
  colorOf: (userId: string | null) => string;
  reduced: boolean;
  /** How dark the board goes under it, at full lift. */
  veil: number;
  /** The veil and the socket, the word, or both: a card between them splits the two. */
  layer?: "all" | "under" | "over";
}) {
  const n = faces.length;
  const rects = faces.map((_, i) => flight(from, to, i, 1, open));
  return (
    <div
      className="tv-lifted"
      aria-hidden
      data-reduced={reduced || undefined}
      style={{ "--lift": open } as CSSProperties}
    >
      {layer !== "over" && (
        <>
          <div className="tv-lifted-veil" style={{ opacity: veil * open }} />
          <div className="tv-lifted-socket" style={{ opacity: open }}>
            {squares(from, n).map((r, i) => (
              <i key={i} style={at(r)} />
            ))}
          </div>
        </>
      )}
      {layer !== "under" && (
        <div className="tv-lifted-word">
          {rects.map((r, i) => {
            const f = faces[i] ?? { k: "empty" };
            const fresh = f.k !== "empty" && f.fresh && !reduced;
            return (
              <svg
                key={i}
                className="tv-lifted-sq"
                viewBox={`0 0 ${CELL} ${CELL}`}
                style={at(r)}
              >
                <rect
                  width={CELL}
                  height={CELL}
                  fill="var(--cell-default)"
                  stroke="var(--stroke)"
                  strokeWidth={0.6}
                />
                {f.k === "letter" && f.correct && (
                  <rect
                    x={0.3}
                    y={0.3}
                    width={CELL - 0.6}
                    height={CELL - 0.6}
                    className="tv-lifted-wash"
                    fill={colorOf(f.by)}
                    style={{
                      opacity: settled ? SETTLED_WASH_ALPHA : WASH_ALPHA * ink,
                    }}
                  />
                )}
                {f.k === "letter" && !f.correct && (
                  <rect
                    x={2.6}
                    y={2.6}
                    width={CELL - 5.2}
                    height={CELL - 5.2}
                    rx={2}
                    fill="none"
                    stroke={colorOf(f.by)}
                    strokeWidth={2.4}
                    opacity={ink}
                  />
                )}
                {i === 0 && (
                  <text
                    x={2}
                    y={10}
                    fontSize={10}
                    fontWeight={700}
                    fill="var(--clue-number)"
                  >
                    {number}
                  </text>
                )}
                {f.k !== "empty" && (
                  <text
                    key={fresh ? `${step}` : "still"}
                    className={fresh ? "tv-lifted-land" : undefined}
                    x={CELL / 2}
                    y={32 - (f.letter.length > 1 ? 6 : 0)}
                    fontSize={letterSize(f.letter.length)}
                    textAnchor="middle"
                    fill="var(--letter)"
                    opacity={(f.k === "erased" ? 0.5 : 1) * ink}
                  >
                    {f.letter}
                  </text>
                )}
                {f.k === "erased" && (
                  <line
                    x1={10}
                    y1={27}
                    x2={26}
                    y2={9}
                    stroke={colorOf(f.by)}
                    strokeWidth={2}
                    strokeLinecap="round"
                    opacity={ink}
                  />
                )}
                {fresh && f.k === "erased" && (
                  <rect
                    key={`flash-${step}`}
                    className="tv-lifted-flash"
                    width={CELL}
                    height={CELL}
                    fill={colorOf(f.by)}
                  />
                )}
              </svg>
            );
          })}
        </div>
      )}
    </div>
  );
}
