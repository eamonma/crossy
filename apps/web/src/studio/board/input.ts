// The open puzzle's input: its tools, its keys, and what each intent does to the store. It lives
// beside the store and not in the board's component, because the board is not the only thing that
// types: on a phone the letter keys are a panel of their own, and a toolbar can start a rebus.
import { areaOf } from "@crossy/engine";
import type { Direction, Structure } from "@crossy/engine";
import { runKeys } from "../../grid/keys";
import type { KeyInput } from "../../grid/keys";
import { createSource } from "../../grid/source";
import type { Source } from "../../grid/source";
import { DEFAULT_NAV_PREFS } from "../../input/prefs";
import type { NavPrefs } from "../../input/prefs";
import { rebusKeep } from "../../input/rebus";
import type { RebusEntry } from "../../input/rebus";
import { rebusLeave } from "../../input/rebusKeys";
import type { SessionState, StudioStore } from "../contracts";
import type { Stroke, StudioIntent } from "./intents";
import { studioKeys, writes } from "./keys";
import { studioTools } from "./tools";
import type { StudioTools } from "./tools";

/** A rebus being composed. */
export interface OpenRebus {
  readonly entry: RebusEntry;
  /** Goes up with each letter refused for being too many. */
  readonly refused: number;
}

export interface BoardInput {
  readonly tools: StudioTools;
  /** What a key asks for, or null when it is not the grid's. Reads and changes nothing. */
  read(
    e: KeyInput & { readonly repeat?: boolean },
    prefs?: NavPrefs,
  ): readonly StudioIntent[] | null;
  /** Do it. Opening a menu is the board's to do, so that intent is not for here. */
  send(intent: StudioIntent): void;
  readonly rebus: Source<OpenRebus | null>;
  /** Black squares being drawn, before the pointer lifts. */
  readonly stroke: Source<Stroke | null>;
  /** The Rebus command: start one on the cursor's square, or write the open one and step on. */
  pressRebus(prefs?: NavPrefs): void;
  /** A press on the rebus itself: add to the letters it opened with instead of replacing them. */
  keepRebus(): void;
}

const inputs = new WeakMap<StudioStore, BoardInput>();

/** The one input of an open puzzle. */
export function boardInput(studio: StudioStore): BoardInput {
  const known = inputs.get(studio);
  if (known !== undefined) return known;
  const made = createBoardInput(studio);
  inputs.set(studio, made);
  return made;
}

const otherWay = (direction: Direction): Direction =>
  direction === "across" ? "down" : "across";

/** The way to face on a square: as asked, unless only the other way has an entry. */
function facing(
  structure: Structure,
  square: number,
  wanted: Direction,
): Direction {
  const other = otherWay(wanted);
  const turned =
    structure.entryAt(square, wanted) === undefined &&
    structure.entryAt(square, other) !== undefined;
  return turned ? other : wanted;
}

function createBoardInput(studio: StudioStore): BoardInput {
  const { session } = studio;
  const rebus = createSource<OpenRebus | null>(null);
  const stroke = createSource<Stroke | null>(null);
  const slices = () => studio.read().view.slices;
  const tools = studioTools(() => ({
    slices: slices(),
    session: session.read(),
  }));

  /** Write an open rebus and close it: every way out of one but Escape (REBUS.md R13). */
  const leaveRebus = () => {
    const open = rebus.read();
    if (open === null) return;
    rebus.set(null);
    writes(rebusLeave(open.entry, false)).forEach(send);
  };

  /** The maker has done something in the grid. Until then the cursor stands where the puzzle put it,
   * so a first press on that square only arrives there. After, a press on the cursor turns it. */
  let begun = false;
  const place = (square: number) => {
    const { pattern, structure } = slices();
    if (pattern.voids?.has(square) === true) return;
    const { cursor, direction, area } = session.read();
    const turns = begun && square === cursor && area === null;
    const wanted = turns ? otherWay(direction) : direction;
    session.set({
      cursor: square,
      direction: facing(structure, square, wanted),
      area: null,
    });
  };

  const send = (intent: StudioIntent): void => {
    if (intent.type === "placeCursor") {
      leaveRebus();
      place(intent.square);
      begun = true;
      return;
    }
    begun = true;
    switch (intent.type) {
      case "move": {
        leaveRebus();
        const change: Partial<SessionState> = { cursor: intent.to, area: null };
        return session.set(
          intent.direction === undefined
            ? change
            : { ...change, direction: intent.direction },
        );
      }
      case "selectArea": {
        leaveRebus();
        const { anchor, focus } = intent;
        const squares = areaOf(slices().shape, anchor, focus);
        return session.set({
          cursor: anchor,
          area: { anchor, focus, squares },
        });
      }
      case "beginArea": {
        leaveRebus();
        const { cursor } = session.read();
        const area = { anchor: cursor, focus: cursor, squares: [cursor] };
        return session.set({ area, selecting: true, tool: "select" });
      }
      case "clearArea":
        return session.set({ area: null });
      case "stopTrying":
        return session.set({ trying: null });
      case "draw":
        leaveRebus();
        return stroke.set(intent.stroke);
      case "rebus": {
        const refused =
          (rebus.read()?.refused ?? 0) + (intent.refused === true ? 1 : 0);
        return rebus.set(
          intent.entry === null ? null : { entry: intent.entry, refused },
        );
      }
      case "run":
        // The word was tried in the grid as it stood.
        session.set({ trying: null });
        return studio.run(intent.command);
      case "undo":
      case "redo":
        rebus.set(null);
        return studio[intent.type]();
      case "openMenu":
        return leaveRebus();
    }
  };

  const read: BoardInput["read"] = (e, prefs = DEFAULT_NAV_PREFS) =>
    runKeys(
      studioKeys,
      {
        slices: slices(),
        session: session.read(),
        rebus: rebus.read()?.entry ?? null,
        editable: studio.read().editable,
        prefs,
        repeat: e.repeat === true,
      },
      e,
    );

  return {
    tools,
    read,
    send,
    rebus,
    stroke,
    pressRebus(prefs) {
      const { cursor } = session.read();
      const key = rebus.read() === null ? "Insert" : "Enter";
      const plain = {
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      };
      if (slices().pattern.voids?.has(cursor) !== true)
        read({ key, ...plain }, prefs)?.forEach(send);
    },
    keepRebus() {
      const open = rebus.read();
      if (open !== null) rebus.set({ ...open, entry: rebusKeep(open.entry) });
    },
  };
}
