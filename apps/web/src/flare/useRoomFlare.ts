// The React seam over a room's flare (model.ts; design/solve/FLARE.md F7 to F18): it hears the
// store's flare notices, keeps the one showing on the clock, and hands the view what to draw and
// what to say. It never moves a cursor: `go` and `back` return where the caller's cursor should go,
// and the caller moves it as if the person had put it there (F12, F13).
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Direction } from "@crossy/engine";
import type { Puzzle } from "../domain/types";
import type { GameStore } from "../store/gameStore";
import { announceLine } from "./lines";
import {
  FLARE_FADE_MS,
  flareEnd,
  flareGoal,
  flarePhase,
  goToFlare,
  receiveFlare,
} from "./model";
import type { FlareChange, FlareShown } from "./model";
import { flareWord } from "./target";

/** F17: under reduced motion the marks and the line leave in 150 ms or less. */
export const FLARE_FADE_REDUCED_MS = 150;

type Cursor = { readonly cell: number; readonly direction: Direction };

export interface RoomFlare {
  readonly shown: FlareShown | null;
  /** Null when nothing shows. */
  readonly phase: "on" | "fading" | null;
  /** The last thing to speak, for a polite live region (F18); empty until a call lands. */
  readonly announce: string;
  /** Going (F12): returns the called square and direction, and keeps the way back. */
  go(from: Cursor): Cursor | null;
  /** The way back (F12): returns where the cursor was, and clears the line. */
  back(): Cursor | null;
  /** Clears the line and the marks on this screen (F12). */
  dismiss(): void;
}

export function useRoomFlare(opts: {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  /** The board is on screen (F16): no sheet over it, the page visible. */
  readonly boardShown: boolean;
  readonly reduced: boolean;
  /** How long a call holds; the room's TV holds it longer (F19). */
  readonly holdMs?: number;
  /** A call landed, replaced another, or joined the one showing: the board's duck listens. */
  readonly onCall?: (shown: FlareShown, change: FlareChange) => void;
}): RoomFlare {
  const { store } = opts;
  const [shown, setShown] = useState<FlareShown | null>(null);
  const [announce, setAnnounce] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const live = useRef(opts);
  live.current = opts;
  const fadeMs = opts.reduced ? FLARE_FADE_REDUCED_MS : FLARE_FADE_MS;

  useEffect(
    () =>
      store.subscribeFlare((notice) => {
        const o = live.current;
        const at = Date.now();
        const r = receiveFlare(
          shownRef.current,
          notice,
          {
            selfUserId: store.selfUserId,
            puzzle: o.puzzle,
            ongoing: store.status === "ongoing",
            boardShown: o.boardShown && !documentHidden(),
            person: (id) => {
              const p = store.participants.find((x) => x.userId === id);
              return p === undefined
                ? null
                : {
                    name: p.displayName.trim() || null,
                    color: p.color,
                    avatarUrl: p.avatarUrl,
                  };
            },
          },
          at,
          o.holdMs,
        );
        if (r.change === "ignored" || r.shown === null) return;
        shownRef.current = r.shown;
        setShown(r.shown);
        setNow(at);
        // F18: once for a call, once more when the names change; a second call by someone already
        // in the line says nothing new.
        if (r.change !== "moved") setAnnounce(announceLine(r.shown));
        o.onCall?.(r.shown, r.change);
      }),
    [store],
  );

  // F10: the game leaving `ongoing` clears it at once; F16: so does the board leaving the screen.
  useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  const ongoing = store.status === "ongoing";
  useEffect(() => {
    if ((!ongoing || !opts.boardShown) && shownRef.current !== null) {
      shownRef.current = null;
      setShown(null);
    }
  });

  // The clock: wake at the start of the fade and at its end.
  useEffect(() => {
    if (shown === null) return;
    const end = flareEnd(shown);
    const next = now < end ? end : end + fadeMs;
    const id = setTimeout(
      () => {
        const at = Date.now();
        setNow(at);
        if (flarePhase(shown, at, fadeMs) === "gone") {
          shownRef.current = null;
          setShown(null);
        }
      },
      Math.max(0, next - now),
    );
    return () => clearTimeout(id);
  }, [shown, now, fadeMs]);

  const go = useCallback((from: Cursor): Cursor | null => {
    const s = shownRef.current;
    if (s === null) return null;
    const at = Date.now();
    const next = goToFlare(
      s,
      from,
      at,
      flareWord(live.current.puzzle, from.cell, from.direction),
    );
    shownRef.current = next;
    setShown(next);
    setNow(at);
    return flareGoal(s);
  }, []);

  const back = useCallback((): Cursor | null => {
    const from = shownRef.current?.went?.from ?? null;
    shownRef.current = null;
    setShown(null);
    return from;
  }, []);

  // A dismiss clears the line and the marks on this screen only (F12).
  const dismiss = useCallback((): void => {
    shownRef.current = null;
    setShown(null);
  }, []);

  const phase = shown === null ? null : flarePhase(shown, now, fadeMs);
  return {
    shown: phase === "gone" ? null : shown,
    phase: phase === "gone" ? null : phase,
    announce,
    go,
    back,
    dismiss,
  };
}

function documentHidden(): boolean {
  return (
    typeof document !== "undefined" && document.visibilityState === "hidden"
  );
}
