// The Studio's board with autofill's animation over it and its bar beneath, or on a phone under the
// tabs. It takes the board's own props, so the frame mounts it where it would mount the board.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useSource } from "../../grid/source";
import { StudioBoard } from "../board";
import type { StudioBoardProps } from "../contracts";
import { AutofillBar } from "./AutofillBar";
import { conductorOf } from "./conductor";
import type { Conductor } from "./conductor";
import { laterDialog } from "../later";
import { Beside } from "./replay/Beside";
import { useReplayInput } from "./replay/useReplayInput";
import { fitAbove } from "./room";
import { StageCanvas } from "./StageCanvas";
import "./motion.css";

const HowAutofillWorks = laterDialog(() =>
  import("./HowAutofillWorks").then((file) => file.HowAutofillWorks),
);

/** Keys that only hold another key's place, or move the focus: they do not skip. */
const PASSES = new Set(["Shift", "Control", "Alt", "Meta", "Tab", "CapsLock"]);

export function AutofillBoard(
  props: Omit<StudioBoardProps, "searching" | "over">,
) {
  const { studio, services, form, messageIn } = props;
  const { autofill: session, preferences } = services;
  const conductor = useMemo(
    () => conductorOf({ studio, session, preferences }),
    [studio, session, preferences],
  );
  useEffect(() => conductor.open(), [conductor]);
  const showing = useSource(conductor.showing);
  const explaining = useSource(conductor.explaining);
  const root = useRef<HTMLDivElement>(null);
  const drawn = "drawing" in showing ? showing : null;
  const playing = drawn !== null && !drawn.leaving;
  // Only the first search is watched. Letters under a search are not in the way, and a replay has
  // keys of its own.
  useSkipping(playing && showing.show === "first", conductor, session);
  const replay = playing && showing.show === "replay" ? showing.replay : null;
  const end = useCallback(() => conductor.skip(), [conductor]);
  useReplayInput(root, replay, end);
  useQuietPanels(root, replay !== null);
  const roomUnder = useRoomForBar(root);
  const { beside } = props;
  // Where nothing is kept free under the grid, the controls go beside it: it never moves for them.
  const aside = !roomUnder && beside?.main != null;
  const bar = (
    <AutofillBar
      studio={studio}
      session={session}
      conductor={conductor}
      onShowFill={props.onShowFill}
      under={messageIn === undefined ? "grid" : "tabs"}
      replay={
        messageIn !== undefined
          ? "whole"
          : aside
            ? "nothing"
            : beside?.main == null
              ? "sentence"
              : "controls"
      }
    />
  );

  return (
    <div
      ref={root}
      className="st-autofill-board ph-no-capture"
      data-form={form}
      // The drawing has every letter on it, the maker's own too, so the board's are not drawn twice.
      data-drawn={(playing && !drawn.drawing.whole) || undefined}
      data-replaying={replay !== null || undefined}
    >
      <div className="st-autofill-grid">
        <StudioBoard
          {...props}
          over={
            drawn === null ? undefined : (
              <StageCanvas
                drawing={drawn.drawing}
                leaving={drawn.leaving}
                onGone={conductor.gone}
              />
            )
          }
        />
      </div>
      <HowAutofillWorks
        open={explaining}
        onOpenChange={conductor.explaining.set}
      />
      {replay !== null && beside !== undefined && (
        <Beside replay={replay} beside={beside} controls={aside} onEnd={end} />
      )}
      {messageIn === undefined
        ? bar
        : messageIn !== null && createPortal(bar, messageIn)}
    </div>
  );
}

/** Under a narrower grid than this, a replay's controls leave no line to drag. */
const CONTROLS_WIDTH = 480;

/** Any key or press ends what is being watched. */
function useSkipping(
  on: boolean,
  conductor: Conductor,
  session: StudioBoardProps["services"]["autofill"],
) {
  useEffect(() => {
    if (!on) return;
    const inBar = ({ target }: Event) =>
      target instanceof Element &&
      target.closest("[data-autofill-bar]") !== null;
    // A key that skips does nothing else: what it would have done was meant for the grid as it
    // looks now, which is not the grid it would land in. A shortcut still does what it does.
    const onKey = (e: KeyboardEvent) => {
      if (PASSES.has(e.key)) return;
      if (e.repeat) {
        // The key that started it, still held down.
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (inBar(e) && e.key !== "Escape") return;
      if (e.key === "Escape" && session.run.read().status === "working")
        session.stop();
      conductor.skip();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // Autofill's Stop in a panel is a press like any other: the end, now. A screen reader presses
    // with a click alone.
    const onPress = (e: Event) => {
      if (!inBar(e)) conductor.skip();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("click", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("click", onPress, true);
    };
  }, [on, conductor, session]);
}

/** While a run is played again the panels beside the grid go quiet: the answers are in them, and the
 * replay speaks in their place. */
function useQuietPanels(
  root: React.RefObject<HTMLDivElement | null>,
  quiet: boolean,
) {
  // Before the keyboard is given back to one of them.
  useLayoutEffect(() => {
    const work = root.current?.closest<HTMLElement>(".st-work");
    if (!quiet || work == null) return;
    work.dataset["replaying"] = "";
    return () => {
      delete work.dataset["replaying"];
    };
  }, [root, quiet]);
}

/** Written straight to the page: neither the bar's height nor the grid's size is React's to know.
 * Returns whether there is always room under the grid for a replay's controls. */
function useRoomForBar(root: React.RefObject<HTMLDivElement | null>): boolean {
  const [kept, setKept] = useState(false);
  useLayoutEffect(() => {
    const el = root.current;
    const grid = el?.querySelector<HTMLElement>(".st-autofill-grid");
    const bar = el?.querySelector<HTMLElement>(".st-autofill");
    if (el == null || grid == null || bar == null) return;
    const fit = () => {
      // A grid with a column to itself always keeps the room under it (motion.css).
      const always =
        getComputedStyle(grid).getPropertyValue("--room-kept") !== "";
      setKept(always && el.clientWidth >= CONTROLS_WIDTH);
      if (always) {
        grid.style.transform = "";
        return;
      }
      const board = grid.querySelector<HTMLElement>(".board-fit");
      if (board === null) return;
      const room = grid.clientHeight;
      // Offsets, which a transform does not change. A board that pans fills the box.
      const height = Math.min(board.offsetHeight, room);
      const top = Math.max(0, (room - height) / 2);
      const { move, scale } = fitAbove(room, { top, height }, bar.offsetHeight);
      grid.style.transformOrigin = `50% ${top}px`;
      grid.style.transform =
        move === 0 && scale === 1
          ? ""
          : `translateY(${move}px) scale(${scale})`;
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(fit);
    sizes.observe(el);
    sizes.observe(bar);
    return () => sizes.disconnect();
  }, [root]);
  return kept;
}
