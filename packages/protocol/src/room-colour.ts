// Your colour in a room, as it is asked for and changed (PROTOCOL.md section 12g; DESIGN.md D40). The rules
// for which slot is whose are room-colors.ts. INV-6: slots and nothing else.
import { attempt, check, fields } from "./reading";
import { isSlot } from "./room-colors";

/** The caller's own slot in a room, and the ones they may change to, ascending. */
export interface RoomColour {
  readonly slot: number;
  readonly free: readonly number[];
}

/** Why a colour did not change: somebody has it, or the puzzle is over and its colours stay. */
export type ColourErrorCode = "COLOUR_TAKEN" | "GAME_ENDED";

/** `RoomColour`, or null for a body that is none. Reads the body of a `COLOUR_TAKEN` too. */
export const readRoomColour = (body: unknown): RoomColour | null =>
  attempt(() => {
    const o = fields(body);
    return {
      slot: check(o.slot, isSlot),
      free: check(
        o.free,
        (v): v is number[] => Array.isArray(v) && v.every(isSlot),
      ),
    };
  });
