// The follower's rows. The fold and the wire speak the shared index of the play's rows
// (vectors/endgame/log-rows.json, PROTOCOL.md §9a); the endgame's player speaks the rows the web
// tells, which fold the finish's word rows into it (told.ts). This builds both from the room the
// player plays and maps between them, so the follower can hand the player its own rows.
import type { LogRowKind } from "@crossy/protocol";
import { rowKeys } from "../../endgame/logRows";
import type { PlayerRoom } from "../../endgame/player";
import { sharedRows, toldIndex, toldRows } from "../../endgame/told";

export interface FollowerLog {
  /** The shared rows' fingerprint, `<n>-<hash>`: what the room's `fp` is compared to. */
  readonly fp: string;
  /** Each shared row's kind, in the shared index. */
  readonly rows: readonly LogRowKind[];
  /** Each told row's shared index. */
  readonly toShared: readonly number[];
  /** Each shared row's told row. */
  readonly toTold: readonly number[];
}

/** The rows of the room the player plays, as the follower needs them. Pure. */
export function followerLogOf(room: PlayerRoom): FollowerLog {
  const names = new Map(room.members.map((m) => [m.userId, m.name]));
  const nameOf = (id: string) => names.get(id) ?? null;
  const shared = sharedRows(
    room.log,
    room.finished,
    room.picks,
    room.words,
    nameOf,
  );
  const told = toldRows(
    room.log,
    room.finished,
    room.picks,
    room.words,
    nameOf,
  );
  const { toShared, toTold } = toldIndex(told, shared);
  return {
    fp: rowKeys(shared).fingerprint,
    rows: shared.map((row) => row.kind),
    toShared,
    toTold,
  };
}
