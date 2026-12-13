// The picks route's body from a room's stored picks (design/post-game/ENDGAME.md sections 7.2
// and 8; vectors/endgame/picks/stored.json). A room's picks are chosen once and stored with the
// version of the rule that chose them and the window they were chosen with. This is the read:
// the stored version goes on the wire as it is, and each pick's sentences are derived from its
// facts with the stored window, so wording can improve without re-picking and a retune never
// changes a stored room.
//
// INV-6: the body is user ids, squares, clues, seconds and whole numbers. A pick's facts stay on
// the server; the wire carries what to say, already chosen.

import type { EndgamePick, PickKind, PickSlot } from "./pick";
import { sentences } from "./sentences";
import type { Sentence } from "./sentences";

/** What `game_picks` holds for a room: `picker_version`, and `picks` as `{ windowSeconds, picks }`. */
export interface StoredPicks {
  readonly pickerVersion: number;
  readonly windowSeconds: number;
  readonly picks: readonly EndgamePick[];
}

/**
 * One pick on the wire (section 7.2). `slot` and `kind` are information for drawing and
 * accessibility; a device must not choose words from them.
 */
export interface PickView {
  readonly slot: PickSlot;
  readonly kind: PickKind;
  readonly atSeconds: number;
  readonly playFromSeconds: number;
  readonly cells: readonly number[];
  readonly sentences: Sentence[];
}

/** The picks response, exactly. `pickerVersion` is the rule that chose `picks`. */
export interface PicksBody {
  readonly pickerVersion: number;
  readonly picks: PickView[];
}

/** The body of GET /games/{id}/picks for a room's stored picks. */
export function picksBody(stored: StoredPicks): PicksBody {
  return {
    pickerVersion: stored.pickerVersion,
    picks: stored.picks.map((pick): PickView => ({
      slot: pick.slot,
      kind: pick.kind,
      atSeconds: pick.atSeconds,
      playFromSeconds: pick.playFromSeconds,
      cells: pick.cells,
      sentences: sentences(pick, stored.windowSeconds),
    })),
  };
}
