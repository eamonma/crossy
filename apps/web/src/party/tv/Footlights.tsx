// Footlights: the party screen's controls, a row of keys along the front edge of the stage, down
// until someone reaches for them. The screen is a computer showing on a TV or a projector, run from
// its keyboard and mouse across a room. Any key or a move of the mouse raises the row over the
// faces strip, everything in one row and nothing nested: Left and Right move, Enter presses, a
// click presses directly, and the lit key is the one you are on. Escape, or six quiet seconds,
// puts it away, and the mouse's cursor hides with it until the mouse moves again.
//
// Sound says its state in its own key. Full screen is offered where the browser can fill the
// screen and is not already. On a paired TV (PROTOCOL.md §12b, DELETE /screens/self) the last key
// takes the room off it, and asks first in the same row with Keep showing lit, so a second press
// or a key held down keeps the room: re-pairing a TV left by accident needs a phone in the room and
// a new code. In a member's Party mode the last key leaves it, at once.
//
// When the screen starts showing a room, one line says how to reach the controls for six seconds.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { LogOut, Maximize, TvMinimal, Volume2, VolumeX } from "lucide-react";

/** How long the row, the hint and the cursor stay with nothing pressed or moved, in ms. */
export const QUIET_MS = 6000;

/** The row's last key: a paired TV takes the room off itself; a member's Party mode leaves. */
export type FootlightsExit =
  | { readonly kind: "tv"; readonly onLeave: () => Promise<boolean> }
  | { readonly kind: "party"; readonly onExit: () => void };

type View = "row" | "asking" | "working" | "failed";
type KeyId = "sound" | "fullScreen" | "off" | "keep" | "disconnect";

/** Keys the row uses up, so they do nothing else (scroll the page, press what has focus). */
const USED = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Enter",
  " ",
]);

/** Another control's own keys stay with it (the TV's Show it here, for one). */
const OTHER_CONTROL =
  "button, a[href], input, textarea, select, [contenteditable], [tabindex]";

export function Footlights({
  sound,
  exit,
}: {
  sound: { readonly on: boolean; readonly toggle: () => void };
  /** Null where the screen has nowhere to go (a `?party` link opened on its own). */
  exit: FootlightsExit | null;
}) {
  const [up, setUp] = useState(false);
  // The cursor shows while someone is about; the hint, once, until the row has been up.
  const [awake, setAwake] = useState(true);
  const [hinted, setHinted] = useState(true);
  const [view, setView] = useState<View>("row");
  const [at, setAt] = useState(0);
  // Bumped by every key and move: the quiet seconds count from the latest.
  const [stir, setStir] = useState(0);
  const full = useFullScreen();
  const row = useRef<HTMLDivElement>(null);
  const keyEls = useRef<(HTMLButtonElement | null)[]>([]);
  const focusLit = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const rowKeys: KeyId[] = [
    "sound",
    ...(full.offer ? (["fullScreen"] as const) : []),
    ...(exit === null ? [] : (["off"] as const)),
  ];
  const keys: KeyId[] = view === "row" ? rowKeys : ["keep", "disconnect"];
  const lit = Math.min(at, keys.length - 1);

  // Quiet: the row goes down, a standing question with it, and the cursor hides. Never while the
  // room is being taken off.
  useEffect(() => {
    if (view === "working") return;
    const t = window.setTimeout(() => {
      setUp(false);
      setAwake(false);
      setHinted(false);
      setView("row");
    }, QUIET_MS);
    return () => window.clearTimeout(t);
  }, [stir, view]);

  // Focus follows the lit key when the keyboard moved it, and leaves the row when it goes down.
  useEffect(() => {
    if (up && focusLit.current) {
      focusLit.current = false;
      keyEls.current[lit]?.focus();
    }
    if (!up && row.current?.contains(document.activeElement))
      (document.activeElement as HTMLElement | null)?.blur();
  });

  const stirred = (): void => {
    setStir((n) => n + 1);
    setAwake(true);
  };
  const raise = (): void => {
    stirred();
    setUp(true);
    setHinted(false);
  };
  const offIndex = rowKeys.indexOf("off");

  const press = (k: KeyId): void => {
    if (k === "sound") sound.toggle();
    else if (k === "fullScreen") full.request();
    else if (k === "off") {
      if (exit === null) return;
      if (exit.kind === "party") return exit.onExit();
      setView("asking");
      setAt(0);
      focusLit.current = true;
    } else if (k === "keep") {
      setView("row");
      setAt(offIndex);
      focusLit.current = true;
    } else if (k === "disconnect") {
      if (view === "working") return;
      setView("working");
      if (exit?.kind === "tv")
        void exit.onLeave().then((left) => {
          // Left: the screen is about to show a new code, and the row goes with the room.
          if (!left && mounted.current) setView("failed");
        });
    }
  };

  // The keyboard, read once for the screen, through the latest render's state.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target;
    if (
      target instanceof Element &&
      !row.current?.contains(target) &&
      target.closest(OTHER_CONTROL) !== null
    )
      return;
    if (view === "working") {
      if (USED.has(e.key) || e.key === "Escape") e.preventDefault();
      return;
    }
    if (!up) {
      // Escape with the row down is the browser's (leaving full screen, for one).
      if (e.key === "Escape") return;
      // Any other key raises the row, and does nothing else.
      raise();
      setAt(0);
      focusLit.current = true;
      if (USED.has(e.key)) e.preventDefault();
      return;
    }
    stirred();
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      setAt(
        e.key === "ArrowLeft"
          ? Math.max(0, lit - 1)
          : Math.min(keys.length - 1, lit + 1),
      );
      focusLit.current = true;
    } else if (e.key === "Enter" || e.key === " ") {
      // Space on a focused key is the button's own, pressed as it lets go.
      if (
        e.key === " " &&
        keyEls.current.includes(document.activeElement as never)
      )
        return;
      e.preventDefault();
      const k = keys[lit];
      if (k !== undefined) press(k);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (view === "asking" || view === "failed") {
        setView("row");
        setAt(offIndex);
        focusLit.current = true;
      } else setUp(false);
    }
  };

  // The mouse: a real move raises the row and brings the cursor back. The first reading only
  // places the pointer, so a cursor resting where the screen appeared raises nothing.
  const onMove = useRef<(e: PointerEvent | MouseEvent) => void>(() => {});
  const last = useRef<{ x: number; y: number } | null>(null);
  onMove.current = (e) => {
    const was = last.current;
    last.current = { x: e.screenX, y: e.screenY };
    if (was === null || (was.x === e.screenX && was.y === e.screenY)) return;
    if (view === "working") return;
    raise();
  };

  // Listening starts in the commit that draws the row, not after paint: a key pressed as the
  // screen appears is the browser's next input event, ahead of React's passive effects, and
  // would otherwise fall on a screen not yet listening.
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent): void => onKey.current(e);
    const move = (e: PointerEvent | MouseEvent): void => onMove.current(e);
    window.addEventListener("keydown", key);
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointermove", move);
    };
  }, []);

  const label = (k: KeyId): ReactNode => {
    switch (k) {
      case "sound":
        return (
          <>
            {sound.on ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
            {sound.on ? Copy.party.sound.on : Copy.party.sound.off}
          </>
        );
      case "fullScreen":
        return (
          <>
            <Maximize aria-hidden />
            {Copy.party.controls.fullScreen}
          </>
        );
      case "off":
        return exit?.kind === "party" ? (
          <>
            <LogOut aria-hidden />
            {Copy.party.leave}
          </>
        ) : (
          <>
            <TvMinimal aria-hidden />
            {Copy.party.disconnect.button}
          </>
        );
      case "keep":
        return Copy.party.disconnect.keep;
      case "disconnect":
        return view === "working"
          ? Copy.party.disconnect.working
          : Copy.party.disconnect.confirm;
    }
  };

  return (
    <>
      <p
        data-part="tv-hint"
        className="tv-foot-hint"
        data-shown={(hinted && !up) || undefined}
      >
        {Copy.party.controls.hint}
      </p>
      <div
        ref={row}
        role="toolbar"
        aria-label={Copy.party.controls.name}
        className="tv-foot"
        data-up={up || undefined}
        data-quiet={!awake || undefined}
        inert={!up}
      >
        {view !== "row" && (
          <p className="tv-foot-ask" aria-live="polite">
            {view === "failed"
              ? Copy.party.disconnect.failed
              : Copy.party.disconnect.ask}
          </p>
        )}
        {keys.map((k, i) => (
          <button
            key={k}
            ref={(el) => {
              keyEls.current[i] = el;
            }}
            type="button"
            className="tv-foot-key"
            data-key={k}
            data-at={i === lit || undefined}
            data-on={(k === "sound" && sound.on) || undefined}
            aria-disabled={view === "working" || undefined}
            onPointerEnter={() => setAt(i)}
            onFocus={() => setAt(i)}
            onClick={() => {
              stirred();
              setAt(i);
              if (view !== "working") press(k);
            }}
          >
            {label(k)}
          </button>
        ))}
      </div>
    </>
  );
}

/** Whether to offer Full screen: the browser can, and the page is not already. */
function useFullScreen(): { offer: boolean; request: () => void } {
  const read = (): boolean =>
    typeof document !== "undefined" &&
    document.fullscreenEnabled === true &&
    typeof document.documentElement.requestFullscreen === "function" &&
    document.fullscreenElement == null;
  const [offer, setOffer] = useState(read);
  useEffect(() => {
    const change = (): void => setOffer(read());
    change();
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  return {
    offer,
    request: () => {
      void document.documentElement.requestFullscreen().catch(() => {});
    },
  };
}
