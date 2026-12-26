// The picks route's body from a room's stored picks (design/post-game/ENDGAME.md sections 7.2
// and 8; vectors/endgame/picks/stored.json). A room's picks are chosen once and stored with the
// version of the rule that chose them and the window they were chosen with. This is the read:
// the stored version goes on the wire as it is, and each pick's sentences are derived from its
// facts with the stored window, so wording can improve without re-picking and a retune never
// changes a stored room.
//
// INV-6: the body is user ids, squares, clues, seconds and whole numbers. A pick's facts stay on
// the server; the wire carries what to say, already chosen.

import type { EndgamePick, PickKind, PickSlot, PickTier } from "./pick";
import { sentences, shortLine } from "./sentences";
import type { Sentence } from "./sentences";
import { personalitiesBody } from "./personalities-body";
import type { PersonalityView } from "./personalities-body";
import type { Personality } from "./personality";
import type { Titles } from "./title";
import { titlesBody } from "./titles-body";
import type { TitlesView } from "./titles-body";

/** What `game_picks` holds for a room: `picker_version`, and `picks` as `{ windowSeconds, picks }`. */
export interface StoredPicks {
  readonly pickerVersion: number;
  readonly windowSeconds: number;
  readonly picks: readonly EndgamePick[];
  /**
   * The room's titles (section 5.9), stored beside its picks once. A row stored before titles
   * has none, and its body has no `titles`.
   */
  readonly titles?: Titles;
  /**
   * One for everyone who placed a square (PERSONALITIES.md), stored beside the picks once, in the
   * order of their first squares. Empty for a room that gives none; absent when none are kept.
   */
  readonly personalities?: readonly Personality[];
}

/**
 * One pick on the wire (section 7.2). `slot` and `kind` are information for drawing and
 * accessibility; a device must not choose words from them.
 *
 * `tier` and `short` arrived with version 3, additively (PROTOCOL.md section 14): a full moment
 * or a one-line beat, and the pick's one-line short form. A pick stored before version 3 is
 * full, and its short form is its first sentence. A device that predates them reads every pick
 * as a full one, by its sentences.
 */
export interface PickView {
  readonly slot: PickSlot;
  readonly kind: PickKind;
  readonly tier: PickTier;
  readonly atSeconds: number;
  readonly playFromSeconds: number;
  readonly cells: readonly number[];
  readonly sentences: Sentence[];
  readonly short: Sentence;
}

/** The picks response, exactly. `pickerVersion` is the rule that chose `picks`. */
export interface PicksBody {
  readonly pickerVersion: number;
  readonly picks: PickView[];
  /** Additive (PROTOCOL.md section 14): absent for a room stored before titles. */
  readonly titles?: TitlesView;
  /** Additive: everyone who placed a square, by their first; empty for a room that gives none. */
  readonly personalities?: PersonalityView[];
}

/** The body of GET /games/{id}/picks for a room's stored picks. */
export function picksBody(stored: StoredPicks): PicksBody {
  return {
    pickerVersion: stored.pickerVersion,
    picks: stored.picks.map((pick): PickView => ({
      slot: pick.slot,
      kind: pick.kind,
      tier: pick.tier ?? "full",
      atSeconds: pick.atSeconds,
      playFromSeconds: pick.playFromSeconds,
      cells: pick.cells,
      sentences: sentences(pick, stored.windowSeconds),
      short: shortLine(pick, stored.windowSeconds),
    })),
    ...(stored.titles === undefined
      ? {}
      : { titles: titlesBody(stored.titles) }),
    ...(stored.personalities === undefined
      ? {}
      : { personalities: personalitiesBody(stored.personalities) }),
  };
}
