// PROTOTYPE (tv-layouts): throwaway. Subtitle: one clue at a time, the screening's grammar during
// the solve. The line follows the room's latest move and holds each clue long enough to read from
// the sofa; its number is in the mover's colour and their face in the strip carries a speaker's
// bar. The board gives up five units to the line. The join QR is the lobby's corner, smaller.
import { useMemo } from "react";
import type { CSSProperties } from "react";
import { Baseline, CornerJoin } from "./Baseline";
import {
  Board,
  Clock,
  Head,
  Prose,
  Strip,
  boxAt,
  useHeld,
  useRoom,
} from "./shared";
import type { LayoutProps, LitClue } from "./shared";

/** How long a clue holds the line before the next move may take it. */
const HOLD_MS = 5000;

export function Subtitle({ room, clues, qr }: LayoutProps) {
  const r = useRoom(room);
  const newest: LitClue | null = r.lit[0] ?? null;
  const held = useHeld(newest, (l) => l?.key ?? "", HOLD_MS);
  // The held clue's people as they stand now (someone may have joined it).
  const line =
    held === null ? null : (r.lit.find((l) => l.key === held.key) ?? held);
  const speaking = useMemo(
    () => new Set(line?.people.map((p) => p.userId) ?? []),
    [line],
  );
  if (!clues) return <Baseline r={r} corner={qr} />;

  const box = boxAt(r, 45);
  return (
    <div className="tv-stage tvp-sub-stage">
      <div
        className="tv-side tv-left"
        style={{ height: `calc(var(--u) * ${box.h})` }}
      >
        <Head title={r.title} />
        <span />
      </div>
      <Board r={r} box={box} />
      <div
        className="tv-side tv-right"
        style={{ height: `calc(var(--u) * ${box.h})` }}
      >
        <Clock r={r} />
        {qr ? <CornerJoin /> : <span />}
      </div>
      <div className="tvp-sub" aria-live="polite">
        {line !== null && (
          <p key={line.key} className="tvp-sub-line">
            <span className="tvp-sub-label">
              {line.people.map((p) => (
                <span
                  key={p.userId}
                  className="tvp-sub-dot"
                  style={{ "--who": p.color } as CSSProperties}
                />
              ))}
              <span style={{ color: line.people[0]?.color }}>{line.label}</span>
            </span>{" "}
            <Prose clue={line.clue} />
          </p>
        )}
      </div>
      <Strip r={r} speaking={speaking} />
    </div>
  );
}
