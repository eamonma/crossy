// PROTOTYPE (tv-layouts): throwaway. Roll call: the strip becomes a list. Each person keeps a row,
// in room order, with the clue they are on in their colour; two on one word share the clue once.
// The board moves right and grows into the strip's height. The join QR is the next seat at the
// table: the roll's last row with clues on, the strip's last place with them off.
import type { CSSProperties } from "react";
import { Baseline, SeatJoin } from "./Baseline";
import {
  Board,
  Head,
  JOIN_CODE,
  JOIN_TITLE,
  JoinQr,
  Prose,
  boxAt,
  useRoom,
} from "./shared";
import type { LayoutProps, LitClue, Room } from "./shared";
import { formatDuration } from "../../ui/gameTime";
import { Copy } from "@crossy/copy/web";

/** The roll's height in TV units, under the head row; what decides one line or two. */
const ROLL_UNITS = 47;

export function RollCall({ room, clues, qr }: LayoutProps) {
  const r = useRoom(room);
  if (!clues) return <Baseline r={r} seat={qr ? <SeatJoin /> : undefined} />;

  const box = boxAt(r, 58);
  return (
    <div className="tvp-roll-stage">
      <RollColumn r={r} qr={qr} height={box.h} />
      <Board r={r} box={box} />
    </div>
  );
}

/** The roll: the head, the clock and one row per person, the QR as its last seat. */
export function RollColumn({
  r,
  qr,
  height: units,
}: {
  r: Room;
  qr: boolean;
  height: number;
}) {
  // One row per person, in room order: the first on a word carries its clue, the next says so.
  const shown = new Set<string>();
  const rows = r.row.members.map((m) => {
    const lit = r.lit.find((l) => l.people.some((p) => p.userId === m.userId));
    const first = lit !== undefined && !shown.has(lit.key);
    if (lit !== undefined) shown.add(lit.key);
    return { m, lit, first };
  });
  // Two lines a clue while they fit, else one: a seat for the QR costs the clues a line. A line
  // holds about 40 characters of the serif at 2.4 units in this column.
  const height = (cap: number) =>
    rows.reduce((h, x) => {
      if (!x.first || x.lit === undefined) return h + 4.6;
      const n = Math.min(cap, Math.ceil((x.lit.clue.text ?? "").length / 40));
      return h + 2.2 + 0.35 + Math.max(1, n) * 2.85 + 1.3;
    }, 0) + (qr ? 11 : 0);
  const lines = height(2) <= ROLL_UNITS ? 2 : 1;

  return (
    <div className="tvp-roll" style={{ height: `calc(var(--u) * ${units})` }}>
      <div className="tvp-roll-head">
        <Head title={r.title} />
        <div className="tvp-roll-clock">
          <div className="tv-clock">{formatDuration(r.elapsed)}</div>
          <div className="tv-line">
            {Copy.party.progress({
              solved: r.progress.solved,
              total: r.progress.total,
            })}
          </div>
        </div>
      </div>
      <ol
        className="tvp-roll-list"
        style={{ "--lines": lines } as CSSProperties}
      >
        {rows.map(({ m, lit, first }) => (
          <Row
            key={m.userId}
            initial={m.initial}
            name={m.name}
            color={r.onNight(m.color)}
            lit={lit}
            first={first}
            glow={m.glow}
          />
        ))}
        {qr && (
          <li className="tvp-roll-row tvp-roll-seat">
            <JoinQr />
            <div>
              <div className="tvp-join-title">{JOIN_TITLE}</div>
              <div className="tvp-join-code">{JOIN_CODE}</div>
            </div>
          </li>
        )}
      </ol>
    </div>
  );
}

function Row({
  initial,
  name,
  color,
  lit,
  first,
  glow,
}: {
  initial: string;
  name: string;
  color: string;
  lit: LitClue | undefined;
  first: boolean;
  glow: string;
}) {
  const style = { "--who": color } as CSSProperties;
  if (lit === undefined)
    return (
      <li className="tvp-roll-row" data-slim style={style}>
        <span className="tvp-roll-face" data-glow={glow}>
          {initial}
        </span>
        <span className="tvp-roll-meta">
          <span className="tvp-roll-name">{name}</span>
        </span>
      </li>
    );
  if (!first) {
    const lead = lit.people.find((p) => p.name !== name) ?? lit.people[0];
    return (
      <li
        className="tvp-roll-row"
        data-slim
        data-rest={lit.resting || undefined}
        style={style}
      >
        <span className="tvp-roll-face" data-glow={glow}>
          {initial}
        </span>
        <span className="tvp-roll-meta">
          <span className="tvp-roll-name">{name}</span>
          <span className="tvp-roll-where">
            {" "}
            with {lead?.name}, {lit.label}
          </span>
        </span>
      </li>
    );
  }
  return (
    <li
      className="tvp-roll-row"
      data-rest={lit.resting || undefined}
      style={style}
    >
      <span className="tvp-roll-face" data-glow={glow}>
        {initial}
      </span>
      <div className="tvp-roll-body">
        <div className="tvp-roll-meta">
          <span className="tvp-roll-name">{name}</span>
          <span className="tvp-roll-where"> {lit.label}</span>
        </div>
        <p className="tvp-roll-clue" key={lit.key}>
          <Prose clue={lit.clue} />
        </p>
      </div>
    </li>
  );
}
