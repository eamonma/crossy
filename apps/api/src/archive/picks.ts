// The Archive read model behind GET /games/{id}/picks: the moments a completed game's endgame
// stops on, each with the sentences to say (design/post-game/ENDGAME.md sections 5.2, 6, 7.2
// and 8; PROTOCOL.md section 12). The sibling of keystrokes.ts and the same split: every
// decision is pure and lives in @crossy/endgame, pinned by vectors/endgame, and this module is
// the IO half. It reads the game's rows (play-log-inputs.ts), asks the package for the picks
// and for each pick's sentences, and lays them out as the wire has them.
//
// This is the first cut. The picks are the opening and the finish, which no rule chose: they
// are facts of the log, computed on read, picker version 0. Wave 18.4 adds the middle slots,
// and with them the `game_picks` table that stores a room's picks once. Until then nothing is
// stored, and a rule that has not chosen anything has nothing to keep stable.
//
// INV-6 (ENDGAME.md section 7.4): picks hold no letter. The play log this is computed from does
// hold every typed letter, and it is dropped here. `PicksView` is user ids, squares, clues,
// seconds and whole numbers: it has no field a letter could ride in, so a leak would be a type
// error, not a missed strip. The stored pick's facts do not travel either. The wire carries what
// to say, already chosen, so a device has nothing to choose words from.
//
// This module does not import keystrokes.ts, and must not. Share code may read picks (section
// 7.4) and can never reach the keystrokes read model, by any chain of imports (the
// `share-never-reads-keystrokes` boundary rule). Both read models take their rows from
// play-log-inputs.ts instead, and each keeps its own result.
import {
  openingAndFinish,
  PICKER_NUMBERS,
  PICKER_VERSION,
  playLog,
  sentences,
} from "@crossy/endgame";
import type { PickKind, PickSlot, Sentence } from "@crossy/endgame";
import type { Db } from "../db/client";
import { playLogInputs } from "./play-log-inputs";

/**
 * One pick on the wire (ENDGAME.md section 7.2). `atSeconds` is where its row sits on the solve
 * clock and `playFromSeconds` where its lead-in starts. `cells` are the squares to light, the
 * first being the one to look at. `sentences` are its words, in order, each a catalog key and
 * typed values. `slot` and `kind` are information for drawing and accessibility; a device must
 * not choose words from them.
 */
export interface PickView {
  readonly slot: PickSlot;
  readonly kind: PickKind;
  readonly atSeconds: number;
  readonly playFromSeconds: number;
  readonly cells: readonly number[];
  readonly sentences: Sentence[];
}

/** The picks response, exactly. `pickerVersion` is the rule that chose `picks`; 0 chose none. */
export interface PicksView {
  readonly pickerVersion: number;
  readonly picks: PickView[];
}

/**
 * The write-once cache, the shape of keystrokes.ts's. A completed game's log never changes
 * (INV-4), and version 0's picks are facts of that log, so neither do they. Keyed by gameId,
 * never invalidated, held in this process's memory; a deploy with a new picker starts empty.
 * It sits behind the route's gate, never in front of it.
 */
const picksCache = new Map<string, PicksView>();

/**
 * Compute a game's picks, on read. Returns `null` when the game does not exist.
 *
 * A pure read under the API's existing grants (play-log-inputs.ts). It reads one game's whole
 * event log, so it must stay off any list path.
 *
 * Gating is the caller's, not this function's, exactly as for `gameAnalysis`.
 */
export async function gamePicks(
  db: Db,
  gameId: string,
): Promise<PicksView | null> {
  const cached = picksCache.get(gameId);
  if (cached !== undefined) return cached;

  const inputs = await playLogInputs(db, gameId);
  if (inputs === null) return null;

  // The log is computed here and not taken from the keystrokes read model (see the header).
  // It is an intermediate: the picks are read from it and it goes no further.
  const log = playLog(inputs.events, inputs.solution, inputs.words);
  const view: PicksView = {
    pickerVersion: PICKER_VERSION,
    picks: openingAndFinish(log, inputs.words, PICKER_NUMBERS).map(
      (pick): PickView => ({
        slot: pick.slot,
        kind: pick.kind,
        atSeconds: pick.atSeconds,
        playFromSeconds: pick.playFromSeconds,
        cells: pick.cells,
        // Derived on read, never stored: wording can improve without re-picking.
        sentences: sentences(pick),
      }),
    ),
  };

  // Write-once (INV-4): this entry is never stale and never needs invalidation.
  picksCache.set(gameId, view);
  return view;
}
