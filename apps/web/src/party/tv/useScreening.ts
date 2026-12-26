// The TV's screening, once the room is solved (PROTOCOL.md §9a, §12b). It reads the play with the
// seat's credential; a seat without the play log gets none, and the TV rests on the finished board.
// With the play, it builds the TV's replay player and follows the room through the follower as a
// screen: always following, never driving, pacing the room with cues. Its glides are the TV's.
//
// A TV with no screening still shows a word a member puts up (useWordWatch): the shown-word rule
// holds for every device, rows or none (vectors/party/README.md), so a screen follower with no
// rows and a player that goes nowhere hears the word and nothing else.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Puzzle } from "../../domain/types";
import type { GameStore } from "../../store/gameStore";
import { createFollower, roomFeedOf } from "../follower/follower";
import type { Follower, FollowerView } from "../follower/follower";
import {
  createScreenPlayer,
  readScreenPlay,
  STILL_HANDLE,
  TV_TIMING,
} from "../follower/screen";
import type {
  ScreenMember,
  ScreenPlay,
  ScreenPlayer,
  ScreenSnapshot,
} from "../follower/screen";
import type { Fetch } from "./seatApi";
import type { WirePersonality } from "../../endgame/personalities/reader";
import type { WireTitle } from "../../endgame/titles/reader";

export interface TvScreening {
  readonly player: ScreenPlayer;
  readonly follower: Follower;
  /** The room's titles, in playing order (ENDGAME.md 5.9); none for a room without them. */
  readonly titles?: readonly WireTitle[];
  /** What everyone was like (PERSONALITIES.md); none for a room without them. */
  readonly personalities?: readonly WirePersonality[];
}

export interface ScreeningSource {
  readonly apiBase: string;
  readonly gameId: string;
  /** The seat's fetch (`Authorization: Seat`). */
  readonly fetch: Fetch;
}

/** The play, read once per room after it completes; null until then, or when it is not the
 * seat's to read. */
function useScreenPlay(
  source: ScreeningSource,
  completed: boolean,
): ScreenPlay | null {
  const [play, setPlay] = useState<ScreenPlay | null>(null);
  const { apiBase, gameId, fetch } = source;
  useEffect(() => {
    if (!completed) return;
    const signal = { aborted: false };
    void readScreenPlay(apiBase, gameId, fetch, signal).then((p) => {
      if (!signal.aborted) setPlay(p);
    });
    return () => {
      signal.aborted = true;
    };
  }, [apiBase, gameId, fetch, completed]);
  return completed ? play : null;
}

export function useScreening({
  source,
  store,
  puzzle,
  members,
  completed,
  reduced,
}: {
  source: ScreeningSource;
  store: GameStore;
  puzzle: Puzzle;
  /** Names and colours as the room had them when the play arrived. */
  members: () => readonly ScreenMember[];
  completed: boolean;
  reduced: boolean;
}): TvScreening | null {
  const play = useScreenPlay(source, completed);
  const [screening, setScreening] = useState<TvScreening | null>(null);
  const membersNow = useState(() => members)[0];

  useEffect(() => {
    if (play === null) return;
    const player = createScreenPlayer({
      play,
      puzzle,
      members: membersNow(),
      reduceMotion: reduced,
    });
    player.start();
    const follower = createFollower({
      role: "tv",
      userId: null,
      log: player.log,
      player: player.handle,
      feed: roomFeedOf(store),
      reduceMotion: reduced,
      timing: TV_TIMING,
    });
    setScreening({
      player,
      follower,
      titles: play.titles ?? [],
      personalities: play.personalities ?? [],
    });
    return () => {
      follower.dispose();
      player.stop();
      setScreening(null);
    };
  }, [play, puzzle, store, reduced, membersNow]);

  return screening;
}

const NONE = (): (() => void) => () => {};

/** A screen follower with no rows, for a TV with no screening: it hears the room's shown word,
 * sends nothing and moves nothing. Null while `store` is null. */
export function useWordWatch(
  store: GameStore | null,
  reduced: boolean,
): Follower | null {
  const [follower, setFollower] = useState<Follower | null>(null);
  useEffect(() => {
    if (store === null) return;
    const f = createFollower({
      role: "tv",
      userId: null,
      log: null,
      player: STILL_HANDLE,
      feed: roomFeedOf(store),
      reduceMotion: reduced,
      timing: TV_TIMING,
    });
    setFollower(f);
    return () => {
      f.dispose();
      setFollower(null);
    };
  }, [store, reduced]);
  return store === null ? null : follower;
}

/** The follower's view, or null with no screening. */
export function useFollowerView(
  follower: Follower | null,
): FollowerView | null {
  return useSyncExternalStore(
    follower === null ? NONE : follower.subscribe,
    () => follower?.view() ?? null,
    () => null,
  );
}

/** The replay player's snapshot, or null with no screening. */
export function useScreenSnapshot(
  player: ScreenPlayer | null,
): ScreenSnapshot | null {
  return useSyncExternalStore(
    player === null ? NONE : player.subscribe,
    () => player?.snapshot() ?? null,
    () => null,
  );
}
