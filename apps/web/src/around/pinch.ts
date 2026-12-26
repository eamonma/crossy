// A pinch over the board, from two fingers on glass or on a trackpad, as one growing or shrinking number.
//
// A trackpad's pinch comes to a page in two ways. Chrome, Edge and Firefox send a wheel with `ctrlKey` set
// and no Control key down; Safari on a Mac sends its own gesture events. A person who holds Control and
// scrolls sends the first of those too, and that is how a browser's page is made larger: it is theirs, so a
// wheel with the key really held down is left alone. So is every pinch nobody here asked for (`takes`), so
// that a page can still be magnified over the board.

export interface PinchHandler {
  /** Whether a pinch that gets smaller, or larger, is taken. Asked once, as it begins. */
  takes(smaller: boolean): boolean;
  start(): void;
  /** How large the pinch is now over how large it began. */
  move(scale: number): void;
  end(): void;
}

/** A trackpad says nothing at the end of a pinch, so this long without a word is one. */
const QUIET_MS = 150;

interface GestureEvent extends UIEvent {
  readonly scale: number;
}

/** Listen for pinches that begin where `over` says. The answer stops listening. */
export function listenForPinch(
  root: HTMLElement,
  over: (target: EventTarget | null) => boolean,
  pinch: PinchHandler,
): () => void {
  const undo: (() => void)[] = [];
  const on = <K extends string>(
    target: EventTarget,
    type: K,
    heard: (e: never) => void,
    options: AddEventListenerOptions = {},
  ): void => {
    target.addEventListener(type, heard as EventListener, options);
    undo.push(() =>
      target.removeEventListener(type, heard as EventListener, options),
    );
  };

  // The wheel.
  let control = false;
  const key = (down: boolean) => (e: KeyboardEvent) => {
    if (e.key === "Control") control = down;
  };
  on(window, "keydown", key(true), { capture: true });
  on(window, "keyup", key(false), { capture: true });
  on(window, "blur", () => (control = false));
  let wheeled: number | null = null;
  let quiet: ReturnType<typeof setTimeout> | null = null;
  const wheelEnd = (): void => {
    quiet = null;
    wheeled = null;
    pinch.end();
  };
  on(
    root,
    "wheel",
    (e: WheelEvent) => {
      if (!e.ctrlKey || control || e.deltaY === 0) return;
      if (wheeled === null) {
        if (!over(e.target) || !pinch.takes(e.deltaY > 0)) return;
        wheeled = 1;
        pinch.start();
      }
      e.preventDefault();
      wheeled *= Math.exp(-Math.min(26, Math.max(-26, e.deltaY)) * 0.012);
      pinch.move(wheeled);
      if (quiet !== null) clearTimeout(quiet);
      quiet = setTimeout(wheelEnd, QUIET_MS);
    },
    { passive: false },
  );
  undo.push(() => {
    if (quiet !== null) clearTimeout(quiet);
  });

  // Two fingers on glass.
  let apart: number | null = null;
  let taken = false;
  // Heard on what was touched, since that can leave the page before the finger does: the small board's own
  // cover goes as the board comes back under it, and what is said to an element that is gone goes no further.
  let touched: (() => void)[] = [];
  const letGo = (): void => {
    for (const off of touched) off();
    touched = [];
  };
  undo.push(letGo);
  const distance = (e: TouchEvent): number =>
    Math.hypot(
      e.touches[0]!.clientX - e.touches[1]!.clientX,
      e.touches[0]!.clientY - e.touches[1]!.clientY,
    );
  const moved = (e: TouchEvent): void => {
    if (apart === null || e.touches.length !== 2) return;
    const now = distance(e);
    if (!taken) {
      if (now === apart || !e.cancelable) return;
      if (!pinch.takes(now < apart)) {
        apart = null;
        return;
      }
      taken = true;
      pinch.start();
    }
    e.preventDefault();
    pinch.move(now / apart);
  };
  const lifted = (e: TouchEvent): void => {
    if (e.touches.length >= 2) return;
    apart = null;
    letGo();
    if (!taken) return;
    taken = false;
    pinch.end();
  };
  on(
    root,
    "touchstart",
    (e: TouchEvent) => {
      if (taken) return;
      letGo();
      apart = null;
      if (
        e.touches.length !== 2 ||
        ![...e.touches].every((t) => over(t.target))
      )
        return;
      apart = distance(e);
      const move = moved as EventListener;
      const lift = lifted as EventListener;
      for (const el of new Set([...e.touches].map((t) => t.target))) {
        el.addEventListener("touchmove", move, { passive: false });
        el.addEventListener("touchend", lift);
        el.addEventListener("touchcancel", lift);
        touched.push(() => {
          el.removeEventListener("touchmove", move);
          el.removeEventListener("touchend", lift);
          el.removeEventListener("touchcancel", lift);
        });
      }
    },
    { passive: true },
  );

  // Safari on a Mac. A phone's Safari sends these beside its touches, which are heard above.
  let gesture = false;
  if (navigator.maxTouchPoints === 0) {
    on(
      root,
      "gesturestart",
      (e: GestureEvent) => {
        // Only its start can be taken from the page, before anyone knows which way it goes.
        if (!over(e.target) || !pinch.takes(true)) return;
        e.preventDefault();
        gesture = true;
        pinch.start();
      },
      { passive: false },
    );
    on(
      root,
      "gesturechange",
      (e: GestureEvent) => {
        if (!gesture) return;
        e.preventDefault();
        pinch.move(e.scale);
      },
      { passive: false },
    );
    on(root, "gestureend", (e: GestureEvent) => {
      if (!gesture) return;
      e.preventDefault();
      gesture = false;
      pinch.end();
    });
  }
  return () => undo.forEach((off) => off());
}
