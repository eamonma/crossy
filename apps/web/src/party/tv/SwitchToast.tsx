// Why the solve screen switched, said once per reason per room (switchReason.ts): a short line on
// the TV's raised key colour, centred, that comes up as the switch settles and leaves on its own.
// Low under Roll call; over the clue view, whose clues run to the frame's foot, it stands in the
// head's band on the clock's line, clear of every clue. Calm and silent. Under Reduce Motion it is
// a cut both ways.
import { useEffect, useRef, useState } from "react";
import { Copy } from "@crossy/copy/web";
import { explain, readSaid, switchReason, writeSaid } from "./switchReason";
import type { SolveView, SwitchReason } from "./switchReason";
import "./switchToast.css";

/** The line waits for the switch's own motion (tv.css, about two seconds) to mostly land. */
export const TOAST_DELAY_MS = 1_600;
/** From the line's first frame to its last, its fades included. */
export const TOAST_MS = 7_000;

const LINES: Record<SwitchReason, string> = {
  quiet: Copy.party.reason.quiet,
  typing: Copy.party.reason.typing,
  openOn: Copy.party.reason.openOn,
  openOff: Copy.party.reason.openOff,
};

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

interface Said {
  readonly room: string | null;
  readonly said: ReadonlySet<SwitchReason>;
}

function load(room: string | null): Said {
  const s = room === null ? null : storage();
  return {
    room,
    said: s === null || room === null ? new Set() : readSaid(s, room),
  };
}

export function SwitchToast({
  view,
  room,
  reduced,
}: {
  view: SolveView;
  /** The room's game id, to remember what this TV has said in it; null remembers until unmount. */
  room: string | null;
  reduced: boolean;
}) {
  const [shown, setShown] = useState<{
    reason: SwitchReason;
    n: number;
    /** Where it stands, fixed as it comes up: the head's band over the clue view, whose clues
     * run to the frame's foot; the foot under Roll call. */
    at: "head" | "foot";
  } | null>(null);
  const before = useRef<SolveView | null>(null);
  const said = useRef<Said | null>(null);
  if (said.current?.room !== room) said.current = load(room);

  const { phase, mode, option } = view;
  useEffect(() => {
    const now = { phase, mode, option };
    const reason = switchReason(before.current, now);
    before.current = now;
    const memo = said.current;
    if (memo === null) return;
    const next = explain(memo.said, reason);
    if (next.say === null) return;
    said.current = { room: memo.room, said: next.said };
    const s = memo.room === null ? null : storage();
    if (s !== null && memo.room !== null) writeSaid(s, memo.room, next.said);
    const say = next.say;
    const at = mode === "open" ? "head" : "foot";
    setShown((x) => ({ reason: say, n: (x?.n ?? 0) + 1, at }));
  }, [phase, mode, option]);

  useEffect(() => {
    if (shown === null) return;
    const id = window.setTimeout(
      () => setShown(null),
      (reduced ? 0 : TOAST_DELAY_MS) + TOAST_MS,
    );
    return () => window.clearTimeout(id);
  }, [shown, reduced]);

  if (shown === null) return null;
  return (
    <p
      key={shown.n}
      className="tv-toast"
      role="status"
      aria-live="polite"
      data-at={shown.at}
      data-reduced={reduced || undefined}
    >
      {LINES[shown.reason]}
    </p>
  );
}
