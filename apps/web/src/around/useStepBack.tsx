// Stepping back from the board (PROTOCOL.md section 12g for the colours; the drawings are the owner's
// ruling of 2026-12-25). The board gets smaller where it is and everyone in the room stands round it, each
// in their colour. Nothing else on the page moves: the clue, the lists, the reactions and the keys stay
// where they are, so the clue and your square are in view all along and the next letter goes into it.
//
// There by the faces in the bar, `-`, or a pinch over the board. Back by the same three, Escape, a press on
// the board or beside it, or any key that does something. No press and no letter is lost to it: a press on a
// square is a press on that square, small as it is, and a letter goes into yours. A room being solved with
// somebody else in it opens this way, once in a tab: for as long as a look round takes, and for whoever
// started it, until their first press or letter. Alone it is the same view and never opens by itself, and in
// a crew's puzzle whoever has not come stands there as an outline (everyone.ts), which is not company.
//
// With the board at its own size this is three listeners and one number, so a letter costs what it did.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode, RefObject } from "react";
import type { StackMember } from "../ui/primitives";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { useLatest } from "../hooks/useLatest";
import { Camera } from "./camera";
import type { Placed } from "./camera";
import { everyone, inOrder } from "./everyone";
import { hasLooked, setLooked } from "./looked";
import { listenForPinch } from "./pinch";
import { STEP_KEY } from "./stepKey";
import { RoundTheBoard } from "./RoundTheBoard";
import type { Rest } from "./RoundTheBoard";
import { measure } from "./measure";
import type { Measured } from "./measure";
import { useYourColour } from "./useYourColour";
import type { YourColourInput } from "./useYourColour";
import "./around.css";

/** How long somebody who comes into a room looks round before the board comes to them. */
const LOOK_MS = 1_800;

export interface StepBackInput extends Omit<
  YourColourInput,
  "on" | "pressed" | "key"
> {
  /** What the room is drawn in: the board is found in it by its `data-place`. */
  readonly frame: RefObject<HTMLElement | null>;
  readonly members: readonly StackMember[];
  /** The room has said who is in it. */
  readonly live: boolean;
  /** Nothing stands over the board that has to be seen through, such as a finish. */
  readonly clear: boolean;
  /** How the room opens: with a look round, or until its first press. Null for as it is. */
  readonly opens: "look" | "wait" | null;
  /** The squares somebody filled. Asked only of somebody whose place is pressed. */
  readonly squaresOf: (userId: string) => ReadonlySet<number>;
  /** The room is over, so its colours are settled and nobody types. */
  readonly over: boolean;
  /** The board is a finished picture, and another element than the one that was solved on. */
  readonly painted: boolean;
  /** Something else has the line under the board. */
  readonly lineTaken: boolean;
  /** Do on the board what a key does there. False for a key that does nothing. */
  readonly typed: (key: string, shift: boolean) => boolean;
  readonly focusBoard: () => void;
  /** Before stepping back: write down what is half typed. */
  readonly leave: () => void;
  readonly rest: Omit<Rest, "over">;
}

export interface StepBack {
  /** Null where there is no room to step back in: the faces then open their list. */
  readonly round: {
    readonly open: boolean;
    readonly toggle: (byKeyboard: boolean) => void;
    /** Your own place, with the free colours. Null in a room whose colours are settled. */
    readonly yours: (() => void) | null;
  } | null;
  readonly close: () => void;
  /** Nobody's place is pressed any more. The board stays where it is. */
  readonly unpick: () => void;
  /** Whether fingers are on the board to move it, so that a press on a square is not one. */
  readonly pinching: () => boolean;
  /** Somebody's squares to light on the board. */
  readonly lit: {
    readonly userId: string;
    readonly cells: ReadonlySet<number>;
  } | null;
  readonly layer: ReactNode;
}

const typesInto = (el: Element): boolean =>
  el.closest(
    "input, textarea, select, [contenteditable], [role=dialog], [role=menu], [data-slot=popover-content]",
  ) !== null;

export function useStepBack(input: StepBackInput): StepBack {
  const { frame, members, selfId, live, clear, over, rest } = input;
  const still = useReducedMotion();
  const now = useLatest(input);

  const { crew } = input;
  // Everybody who has been in the room since the page opened (everyone.ts).
  const were = useRef(new Set<string>());
  const { people: inRoom, toCome } = useMemo(
    () => everyone({ members, crew, selfId, over, were: were.current }),
    [members, crew, selfId, over],
  );
  useEffect(() => {
    for (const { userId } of members) were.current.add(userId);
  }, [members]);
  const count = inRoom.length;
  const waiting = toCome.length;
  const company = count > 1;

  const [open, setOpen] = useState(false);
  // Longer than `open`: until the board is back at its size.
  const [shown, setShown] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  // Undefined until it has been measured, and null where there is too little room.
  const [place, setPlace] = useState<Measured | null | undefined>(undefined);
  // `open` as of now, for what happens between two renders.
  const isOpen = useRef(false);
  const camera = useRef<Camera>(null);
  const [coloursOut, setColoursOut] = useState(false);
  camera.current ??= new Camera((atBoard, outNow) => {
    if (atBoard && !isOpen.current) setShown(false);
    if (!outNow) setColoursOut(false);
  });
  const looking = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusOn = useRef<"people" | null>(null);
  const pinching = useRef(false);
  // The room opened this way and nobody has done anything about it. Every key is the board's until then.
  const byItself = useRef(false);

  // The room there is. Read when a size changes and not otherwise.
  const again = useCallback(() => {
    const el = frame.current;
    setPlace(el === null ? null : measure(el, count, waiting));
  }, [frame, count, waiting]);
  useLayoutEffect(() => {
    if (count === 0 || !live) return;
    again();
    const el = frame.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(again);
    watch.observe(el);
    const board = el.querySelector("[data-place=board]");
    if (board !== null) watch.observe(board);
    return () => watch.disconnect();
    // `over` changes which board there is.
  }, [frame, again, count, live, over, input.painted]);

  // Whoever has a place, in the order they stand in.
  const outlines = place?.outlines ?? 0;
  const people = useMemo(
    () => inOrder(inRoom, toCome.slice(0, outlines), crew, selfId),
    [inRoom, toCome, outlines, crew, selfId],
  );
  const outlined = useMemo(
    () => new Set(toCome.map((one) => one.userId)),
    [toCome],
  );

  const can = count > 0 && live && clear && place != null;
  const canNow = useLatest(can);

  const stopLooking = useCallback(() => {
    if (looking.current !== null) clearTimeout(looking.current);
    looking.current = null;
  }, []);
  const close = useCallback(() => {
    if (!isOpen.current) return;
    stopLooking();
    setPicked(null);
    isOpen.current = false;
    setOpen(false);
    camera.current!.go(true, still);
  }, [stopLooking, still]);
  const step = useCallback(
    (who: string | null = null) => {
      stopLooking();
      byItself.current = false;
      if (!canNow.current) return;
      setPicked(who);
      if (isOpen.current) return;
      now.current.leave();
      again();
      isOpen.current = true;
      setShown(true);
      setOpen(true);
      camera.current!.go(false, still);
    },
    [again, canNow, now, stopLooking, still],
  );
  const pick = useCallback(
    (who: string | null) => {
      stopLooking();
      byItself.current = false;
      setPicked((was) => (was === who ? null : who));
    },
    [stopLooking],
  );

  const unpick = useCallback(() => setPicked(null), []);

  // A finish brings the board back at once, since it is a finish on that board.
  const drop = useCallback(() => {
    stopLooking();
    isOpen.current = false;
    setOpen(false);
    setShown(false);
    setPicked(null);
    setColoursOut(false);
    camera.current!.stop();
  }, [stopLooking]);
  useEffect(() => {
    if (!can && shown) drop();
  }, [can, shown, drop]);
  const wasOver = useRef(over);
  useLayoutEffect(() => {
    if (over === wasOver.current) return;
    wasOver.current = over;
    drop();
  }, [over, drop]);
  useEffect(() => {
    if (picked !== null && !people.some((p) => p.userId === picked))
      setPicked(null);
  }, [people, picked]);
  useEffect(
    () => () => {
      stopLooking();
      camera.current?.stop();
    },
    [stopLooking],
  );

  // How the room opens. Once, with whoever was there when it said who is here, and only to somebody.
  const opened = useRef(false);
  const { opens } = input;
  useEffect(() => {
    if (opened.current || !live || !clear) return;
    if (company && place === undefined) return;
    opened.current = true;
    const { gameId } = now.current.api;
    if (opens === null || !company || !can || hasLooked(gameId)) return;
    setLooked(gameId);
    step();
    byItself.current = true;
    if (opens === "look") looking.current = setTimeout(close, LOOK_MS);
  }, [live, clear, company, place, can, opens, now, step, close]);

  // A press on the small board goes through to its squares, and brings it back.
  const board = place?.board;
  useEffect(() => {
    if (!open || board === undefined) return;
    const pressed = (): void => {
      if (!pinching.current) close();
    };
    board.addEventListener("click", pressed);
    return () => board.removeEventListener("click", pressed);
  }, [open, board, close]);

  // The keys. They are heard before the board hears them, and only the ones that are this view's are kept.
  const wake = count > 0 && live;
  useEffect(() => {
    if (!wake) return;
    const down = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const at = e.target instanceof Element ? e.target : document.body;
      if (typesInto(at)) return;
      const take = (): void => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if (!isOpen.current) {
        if (e.key !== STEP_KEY || e.repeat || !canNow.current) return;
        take();
        step();
        return;
      }
      const inLayer = at.closest(".around") !== null;
      if (e.key === STEP_KEY || e.key === "=" || e.key === "Escape") {
        take();
        if (e.repeat) return;
        if (e.key === "Escape" && picked !== null) {
          pick(null);
          return;
        }
        close();
        now.current.focusBoard();
        return;
      }
      if (e.key === "Tab" && !(byItself.current && !inLayer)) {
        // From the board, on to the people. Among them it is the browser's. In a room that opened this way
        // by itself it is the next clue, as it always was.
        if (inLayer || e.shiftKey) return;
        take();
        frame.current?.querySelector<HTMLElement>(".around-press")?.focus();
        return;
      }
      if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return;
      if ((e.key === "Enter" || e.key === " ") && at.closest("button") !== null)
        return;
      if (now.current.over) {
        close();
        return;
      }
      // On the board itself the board's own handler does it, and closes this.
      if (at.closest("[data-place=board]") !== null) return;
      if (!now.current.typed(e.key, e.shiftKey)) return;
      take();
      now.current.focusBoard();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [wake, picked, canNow, step, pick, close, frame, now]);

  // A pinch over the board, on glass or on a trackpad.
  useEffect(() => {
    const el = frame.current;
    if (!wake || el === null) return;
    return listenForPinch(
      el,
      (target) =>
        target instanceof Element &&
        target.closest("[data-place=board], .around, .around-over") !== null,
      {
        // Larger is the page's own at the board. So is every pinch on a page that is magnified already.
        takes: (smaller) =>
          (window.visualViewport?.scale ?? 1) <= 1.01 &&
          (isOpen.current ? !smaller : smaller && canNow.current),
        start: () => {
          stopLooking();
          pinching.current = true;
          if (!isOpen.current) {
            now.current.leave();
            again();
            setShown(true);
          }
          camera.current!.hold();
        },
        move: (scale) => {
          const back = camera.current!.pinch(scale);
          if (back === isOpen.current) return;
          isOpen.current = back;
          setOpen(back);
          if (!back) setPicked(null);
        },
        end: () => {
          const back = camera.current!.release();
          isOpen.current = back;
          setOpen(back);
          if (!back) setPicked(null);
          camera.current!.go(!back, still);
          // The press that a lifted finger makes comes just after.
          setTimeout(() => (pinching.current = false), 80);
        },
      },
    );
  }, [wake, frame, again, canNow, now, stopLooking, still]);

  const self = people.find((p) => p.userId === selfId);
  const yours = open && picked !== null && picked === selfId && !over;
  const colour = useYourColour({
    ...input,
    on: shown && !over,
    pressed: yours,
    key: inRoom.map((p) => p.color).join(),
  });
  // They come once your place is pressed and somebody has said what is free, and go as it is let go of.
  const offers = yours && colour.free.length > 0;
  if (offers && !coloursOut) setColoursOut(true);
  useLayoutEffect(() => {
    if (coloursOut) camera.current!.colours(offers, still);
  }, [coloursOut, offers, still]);

  // Everybody's element, for the camera.
  const [layerEl, setLayerEl] = useState<HTMLElement | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const hold = useCallback((key: string, el: HTMLElement | null) => {
    if (el === null) els.current.delete(key);
    else els.current.set(key, el);
  }, []);
  const standAt = useCallback(
    (at: readonly Omit<Placed, "el">[]) => {
      if (layerEl === null || place == null) return;
      camera.current!.show({
        board: place.board,
        from: place.from,
        back: place.back,
        layer: layerEl,
        placed: at.flatMap((one) => {
          const el = els.current.get(one.key);
          return el === undefined ? [] : [{ ...one, el }];
        }),
      });
    },
    [layerEl, place],
  );

  const lineShown = open && picked !== null && !input.lineTaken;
  useEffect(() => {
    const tray = place?.trayEl;
    if (!lineShown || tray === undefined || tray === null) return;
    tray.dataset.aroundLine = "";
    return () => {
      delete tray.dataset.aroundLine;
    };
  }, [lineShown, place]);

  // The keyboard goes where it was sent.
  useEffect(() => {
    if (!open || layerEl === null || focusOn.current === null) return;
    focusOn.current = null;
    layerEl.querySelector<HTMLElement>(".around-press")?.focus();
  }, [open, layerEl]);

  const cells = useMemo(
    // Somebody who has not come has none to light.
    () =>
      picked === null || outlined.has(picked)
        ? null
        : now.current.squaresOf(picked),
    // Read again as letters come in: `members` is a new list each time the store says something.
    [picked, outlined, now, members],
  );
  const lit = useMemo(
    () =>
      picked === null || cells === null ? null : { userId: picked, cells },
    [picked, cells],
  );

  return {
    round: can
      ? {
          open,
          toggle: (byKeyboard) => {
            if (open) {
              close();
              return;
            }
            focusOn.current = byKeyboard ? "people" : null;
            step();
            if (!byKeyboard) now.current.focusBoard();
          },
          yours: over || self === undefined ? null : () => step(self.userId),
        }
      : null,
    close,
    unpick,
    pinching: () => pinching.current,
    lit,
    layer:
      shown && place != null ? (
        <RoundTheBoard
          open={open}
          people={people}
          toCome={outlined}
          selfId={selfId}
          place={place}
          picked={picked}
          coloursOut={coloursOut}
          squares={cells?.size ?? 0}
          colour={colour}
          line={lineShown}
          rest={{ ...rest, over }}
          onLayer={setLayerEl}
          onEl={hold}
          onStand={standAt}
          onPick={pick}
          onBack={() => {
            close();
            now.current.focusBoard();
          }}
        />
      ) : null,
  };
}
