// A room's flare as one viewer sees it (design/solve/FLARE.md F7, F10, F12, F14, F15, F16). Pure:
// the notice, the room and the clock arrive as data, and every function returns the next state.
// The marks, the line and the way back all read one `FlareShown`; nothing here moves a cursor
// (F13), so going is the caller's to do with the target this hands it.
import type { Direction } from "@crossy/engine";
import type { FlareNotice } from "@crossy/protocol";
import type { Clue, Puzzle } from "../domain/types";
import { flareWord, playable } from "./target";

/** How long the marks and the line hold from the flare's arrival (F10). */
export const FLARE_MARKS_MS = 5000;
/** How long they take to leave (F10). */
export const FLARE_FADE_MS = 300;
/** How long the way back stays after going (F12). */
export const FLARE_BACK_MS = 4000;

/** One person calling the room to the word: their square, their name (null when unknown, F15), their
 * picture. */
export interface FlareCaller {
  readonly userId: string;
  readonly name: string | null;
  /** The wire colour, whose roster slot the view paints; null for someone the roster does not
   * hold, whom the view paints in a neutral (F15). */
  readonly color: string | null;
  /** Their picture, opaque; null for none (PROTOCOL.md section 4). */
  readonly avatarUrl: string | null;
  readonly cell: number;
}

export interface FlareShown {
  /** Changes when a different word takes the screen (F14), never on a join. */
  readonly key: number;
  /** The called word: its squares, number, direction and text. */
  readonly clue: Clue;
  /** Everyone calling the room to this word, oldest first, the newest last (F14). */
  readonly callers: readonly FlareCaller[];
  /** When the marks begin to leave, unless the way back runs longer (F10, F12). */
  readonly until: number;
  /**
   * After going: where the viewer's cursor was, the word it was on (for "Back to 3 Down"), and how
   * long the way back stays (F12).
   */
  readonly went: {
    readonly from: { readonly cell: number; readonly direction: Direction };
    readonly word?: Pick<Clue, "number" | "direction">;
    readonly until: number;
  } | null;
}

/** What the model reads about the room, as data. */
export interface FlareRoom {
  readonly selfUserId: string | null;
  readonly puzzle: Pick<
    Puzzle,
    "cols" | "rows" | "blocks" | "acrossClues" | "downClues"
  >;
  /** The game is ongoing (F10: a flare clears when it leaves `ongoing`). */
  readonly ongoing: boolean;
  /** The board is on screen: no sheet, list or card over it, the page visible (F16). */
  readonly boardShown: boolean;
  /** A member's name, wire colour and picture, or null for someone the roster does not hold. */
  readonly person: (userId: string) => {
    readonly name: string | null;
    readonly color: string;
    readonly avatarUrl: string | null;
  } | null;
}

/**
 * How a notice changed what shows: `new` on an empty screen, `replaced` over another word,
 * `joined` by someone new in the word showing, `moved` when someone already in it calls again,
 * `ignored` when it shows nothing (F15, F16) and leaves what showed.
 */
export type FlareChange = "new" | "replaced" | "joined" | "moved" | "ignored";

export interface FlareReceived {
  readonly shown: FlareShown | null;
  readonly change: FlareChange;
}

export function receiveFlare(
  current: FlareShown | null,
  notice: FlareNotice,
  room: FlareRoom,
  now: number,
  /** How long a call holds: 5 s on a phone or computer (F10), longer on the room's TV (F19). */
  holdMs: number = FLARE_MARKS_MS,
): FlareReceived {
  const ignored = { shown: current, change: "ignored" as const };
  if (!room.ongoing || !room.boardShown) return ignored;
  if (notice.userId === room.selfUserId) return ignored;
  if (!playable(room.puzzle, notice.cell)) return ignored;
  const clue = flareWord(room.puzzle, notice.cell, notice.direction);
  if (clue === null) return ignored;

  const person = room.person(notice.userId);
  const caller: FlareCaller = {
    userId: notice.userId,
    name: person?.name ?? null,
    color: person?.color ?? null,
    avatarUrl: person?.avatarUrl ?? null,
    cell: notice.cell,
  };
  const until = now + holdMs;
  const live =
    current !== null && flarePhase(current, now) !== "gone" ? current : null;

  if (live !== null && sameWord(live.clue, clue)) {
    const had = live.callers.some((c) => c.userId === caller.userId);
    return {
      shown: {
        ...live,
        callers: [
          ...live.callers.filter((c) => c.userId !== caller.userId),
          caller,
        ],
        until,
      },
      change: had ? "moved" : "joined",
    };
  }
  return {
    shown: { key: now, clue, callers: [caller], until, went: null },
    change: live === null ? "new" : "replaced",
  };
}

function sameWord(a: Clue, b: Clue): boolean {
  return a.direction === b.direction && a.number === b.number;
}

/** When the marks and the line begin to leave: 5 s from the last call, or the end of the way back. */
export function flareEnd(shown: FlareShown): number {
  return Math.max(shown.until, shown.went?.until ?? 0);
}

/** Where the flare stands at `now`, for the marks and the line alike. */
export function flarePhase(
  shown: FlareShown,
  now: number,
  fadeMs = FLARE_FADE_MS,
): "on" | "fading" | "gone" {
  const end = flareEnd(shown);
  if (now < end) return "on";
  return now < end + fadeMs ? "fading" : "gone";
}

/** The line's go (F12): the viewer's cursor was at `from`; the way back stays about 4 s. */
export function goToFlare(
  shown: FlareShown,
  from: { readonly cell: number; readonly direction: Direction },
  now: number,
  word?: Pick<Clue, "number" | "direction"> | null,
): FlareShown {
  const until = now + FLARE_BACK_MS;
  return {
    ...shown,
    went:
      word === undefined || word === null
        ? { from, until }
        : {
            from,
            word: { number: word.number, direction: word.direction },
            until,
          },
  };
}

/** Where going lands: the newest caller's square, in the called word's direction (F12). */
export function flareGoal(shown: FlareShown): {
  cell: number;
  direction: Direction;
} {
  const newest = shown.callers[shown.callers.length - 1]!;
  return { cell: newest.cell, direction: shown.clue.direction };
}

/** Whether the viewer is already on the called word, where the line offers no go (F12). */
export function onCalledWord(
  shown: FlareShown,
  cursor: { readonly cell: number; readonly direction: Direction },
): boolean {
  return (
    cursor.direction === shown.clue.direction &&
    shown.clue.cells.includes(cursor.cell)
  );
}
