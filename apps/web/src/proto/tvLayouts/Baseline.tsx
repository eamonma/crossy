// PROTOTYPE (tv-layouts): throwaway. The solve phase as it ships (clues off), the ground every
// layout returns to when its clues are turned off. `corner` and `masthead` are where a layout puts
// the join QR when it is on; a layout that seats it in the strip passes `seat`.
import type { ReactNode } from "react";
import {
  Board,
  Clock,
  Head,
  JOIN_CODE,
  JOIN_TITLE,
  JoinQr,
  Strip,
  boxAt,
} from "./shared";
import type { Room } from "./shared";

export function Baseline({
  r,
  corner,
  masthead,
  seat,
}: {
  r: Room;
  corner?: boolean;
  masthead?: boolean;
  seat?: ReactNode;
}) {
  const box = boxAt(r, 50);
  return (
    <div className="tv-stage">
      <div
        className="tv-side tv-left"
        style={{ height: `calc(var(--u) * ${box.h})` }}
      >
        <Head title={r.title} />
        {masthead === true ? <MastheadJoin /> : <span />}
      </div>
      <Board r={r} box={box} />
      <div
        className="tv-side tv-right"
        style={{ height: `calc(var(--u) * ${box.h})` }}
      >
        <Clock r={r} />
        {corner === true ? <CornerJoin /> : <span />}
      </div>
      <Strip r={r} seat={seat} />
    </div>
  );
}

/** The lobby's corner, smaller: the QR at 10 units (the lobby's is 14), its title and the code. */
export function CornerJoin() {
  return (
    <div className="tvp-corner">
      <JoinQr />
      <div className="tvp-join-title">{JOIN_TITLE}</div>
      <div className="tvp-join-code">{JOIN_CODE}</div>
    </div>
  );
}

/** The QR with the room's name: beside the title, the way a front page carries its code. */
export function MastheadJoin() {
  return (
    <div className="tvp-masthead-join">
      <JoinQr />
      <div>
        <div className="tvp-join-title">{JOIN_TITLE}</div>
        <div className="tvp-join-code">{JOIN_CODE}</div>
      </div>
    </div>
  );
}

/** The QR as the next seat in the strip: one more place at the table. */
export function SeatJoin() {
  return (
    <li className="tvp-seat">
      <JoinQr />
      <div>
        <div className="tvp-join-title">{JOIN_TITLE}</div>
        <div className="tvp-join-code">{JOIN_CODE}</div>
      </div>
    </li>
  );
}
