// The Studio's board with autofill's animation over it and its bar beneath, or on a phone under the
// tabs. It takes the board's own props, so the frame mounts it where it would mount the board.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useSource } from "../../grid/source";
import { StudioBoard } from "../board";
import type { StudioBoardProps } from "../contracts";
import { AutofillBar } from "./AutofillBar";
import { conductorOf } from "./conductor";
import type { Conductor } from "./conductor";
import { laterDialog } from "../later";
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
  // Only the first search and a replay are watched. Letters under a search are not in the way.
  const watched = playing && showing.show !== "live";
  useSkipping(watched, conductor, session);
  useQuietPanels(root, playing && showing.show === "replay");
  useRoomForBar(root);
  const bar = (
    <AutofillBar
      studio={studio}
      session={session}
      conductor={conductor}
      onShowFill={props.onShowFill}
      under={messageIn === undefined ? "grid" : "tabs"}
    />
  );

  return (
    <div
      ref={root}
      className="st-autofill-board ph-no-capture"
      data-form={form}
      // The drawing has every letter on it, the maker's own too, so the board's are not drawn twice.
      data-drawn={(playing && !drawn.drawing.whole) || undefined}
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
      {messageIn === undefined
        ? bar
        : messageIn !== null && createPortal(bar, messageIn)}
    </div>
  );
}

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

/** While a run is played again the panels beside the grid go quiet, since the answers are in them. */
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

/** Written straight to the page: neither the bar's height nor the grid's size is React's to know. */
function useRoomForBar(root: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = root.current;
    const grid = el?.querySelector<HTMLElement>(".st-autofill-grid");
    const bar = el?.querySelector<HTMLElement>(".st-autofill");
    if (el == null || grid == null || bar == null) return;
    const fit = () => {
      // On a computer a grid with a column to itself always keeps the room under it (motion.css).
      if (el.dataset["form"] === "desktop" && el.clientHeight >= 600) {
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
}
