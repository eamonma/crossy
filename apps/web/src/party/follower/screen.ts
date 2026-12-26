// The TV's replay player: the endgame's own player (endgame/player.ts) behind a narrow door the TV
// draws from. The TV never touches the endgame directly (party-tv-reads-the-endgame-stage-only):
// it gets a handle for the follower, the follower's rows, the play log for its stage board, and a
// frame and a snapshot of only what a screening shows. The rows, the pacing and the captions are
// the phones' own, so the TV and the phones in the room agree on every row (PROTOCOL.md §9a).
//
// The TV is watched from a sofa: its glides take twice a phone's (TV_GLIDE), through its handle
// and through the follower's timing (TV_TIMING). It reads the play with the seat's credential
// (`readScreenPlay`): a seat without the play-log entitlement is refused the keystrokes (§12b) and
// gets no replay, only the finished board.
import type { Puzzle } from "../../domain/types";
import type { Bearer } from "../../net/authedFetch";
import { EndgamePlayer, GLIDE } from "../../endgame/player";
import type { PlayerRoom, StoryParts } from "../../endgame/player";
import type { GridWord } from "../../endgame/logRows";
import type { HandleListener, PlayerHandle } from "../../endgame/playerHandle";
import { buildPlayLog } from "../../endgame/playLog";
import type { PlayLog } from "../../endgame/playLog";
import { fetchKeystrokes, fetchPicks } from "../../endgame/wire";
import type { KeystrokesResponse, WirePick } from "../../endgame/wire";
import type { WirePersonality } from "../../endgame/personalities/reader";
import type { WireTitle } from "../../endgame/titles/reader";
import { WEB_TIMING } from "./follower";
import type { FollowerTiming } from "./follower";
import { followerLogOf } from "./followerLog";
import type { FollowerLog } from "./followerLog";

/** The TV's glide to a row, in seconds: twice a phone's, readable across a room. */
export const TV_GLIDE = GLIDE * 2;

/** The follower's timing on the TV: the web's, with the TV's glide. */
export const TV_TIMING: FollowerTiming = {
  ...WEB_TIMING,
  glideMs: TV_GLIDE * 1000,
};

/** A player that goes nowhere, for a TV with no screening: its follower hears the room's shown
 * word, and every move it makes here does nothing. */
export const STILL_HANDLE: PlayerHandle = {
  seek() {},
  play() {},
  pause() {},
  row: 0,
  state: "paused",
  subscribe: () => () => {},
};

/** The play as the TV reads it: the keystrokes, the picks and the room's titles. */
export interface ScreenPlay {
  readonly keystrokes: KeystrokesResponse;
  readonly picks: readonly WirePick[];
  /** In playing order; empty for a room with none. Absent in a play built before titles. */
  readonly titles?: readonly WireTitle[];
  /** What everyone was like (PERSONALITIES.md); absent in a play built before them. */
  readonly personalities?: readonly WirePersonality[];
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** No person's credential ever reaches the TV's reads; the fetch it is handed carries the seat's. */
const NO_BEARER: Bearer = {
  getToken: () => Promise.resolve(null),
  refresh: () => Promise.resolve(null),
};

/**
 * Read the play for a completed game with `fetchFn`, the seat's fetch (`Authorization: Seat`).
 * Null unless the keystrokes came back: refused (a seat without the play log), absent or failed,
 * the TV shows the finished board and no replay. Picks that did not come only drop the captions.
 */
export async function readScreenPlay(
  apiBase: string,
  gameId: string,
  fetchFn: Fetch,
  signal?: { readonly aborted: boolean },
): Promise<ScreenPlay | null> {
  const options =
    signal === undefined ? { fetch: fetchFn } : { fetch: fetchFn, signal };
  const [keystrokes, picks] = await Promise.all([
    fetchKeystrokes(apiBase, gameId, NO_BEARER, options),
    fetchPicks(apiBase, gameId, NO_BEARER, options),
  ]);
  if (keystrokes.status !== "ok") return null;
  return {
    keystrokes: keystrokes.data,
    picks: picks.status === "ok" ? picks.data.picks : [],
    titles: picks.status === "ok" ? picks.data.titles : [],
    personalities: picks.status === "ok" ? picks.data.personalities : [],
  };
}

/** A member as the replay names and colours them. */
export interface ScreenMember {
  readonly userId: string;
  readonly name: string;
  readonly color: string;
}

/** One frame of the screening's board. */
export interface ScreenFrame {
  /** The board's place in the play log, in keystrokes landed. */
  readonly pos: number;
  /** Forward play: a keystroke may flash. */
  readonly forward: boolean;
  /** Squares change with no fade (a jump). */
  readonly instant: boolean;
  /** The squares a caption names, outlined together; null for none. */
  readonly spot: readonly number[] | null;
  /** The board stands still on a wrong state (the TV's freeze, endgame/still.ts). */
  readonly still: boolean;
  /** The rest of the board is veiled: only while it stands still, or rests on a moment. */
  readonly veil: boolean;
}

/** What the screening says around the board. Changes identity only when a field changes. */
export interface ScreenSnapshot {
  readonly playing: boolean;
  /** At rest on the end row: the play is over and the room is seen out. */
  readonly atEnd: boolean;
  /** The words of the pick up now, or of the pick the player rests on; null for none. */
  readonly subtitle: string | null;
  /** Solve-clock seconds at the board. */
  readonly clockSeconds: number;
  /** Where the player is or is going, in the shared row index (PROTOCOL.md §9a). */
  readonly row: number;
}

export interface ScreenPlayer {
  /** The follower's door. Reports no touches: nobody touches a TV. */
  readonly handle: PlayerHandle;
  /** The follower's rows. */
  readonly log: FollowerLog;
  /** The play log, for the TV's stage board. */
  readonly board: PlayLog;
  start(): void;
  stop(): void;
  /** The board's place in the play log now, in keystrokes landed: where a shown word's squares
   * stand before the screening clears them. */
  pos(): number;
  onFrame(listener: (f: ScreenFrame) => void): () => void;
  subscribe(listener: () => void): () => void;
  snapshot(): ScreenSnapshot;
  /** A word's story as the phone's word view tells it (EndgamePlayer.partsOf): its keystrokes, its
   * goes as rows, its times and counts. The TV's page and its lifted word read only this. */
  storyOf(word: GridWord): StoryParts;
}

/** The endgame player's handle, with the TV's glide. The seek mirrors the player's own: play
 * runs on through a glide unless it lands on the end row. */
function screenHandle(player: EndgamePlayer): PlayerHandle {
  const base = player.handle;
  const last = player.rows.length - 1;
  return {
    seek(row, glide) {
      if (!glide || player.reduced) return base.seek(row, glide);
      const target = Math.max(0, Math.min(last, Math.round(row)));
      const resume = target < last && base.state === "playing";
      player.glideTo(target, TV_GLIDE, resume);
    },
    play: () => base.play(),
    pause: () => base.pause(),
    get row() {
      return base.row;
    },
    get state() {
      return base.state;
    },
    subscribe: (listener: HandleListener) => base.subscribe(listener),
  };
}

export function createScreenPlayer(opts: {
  play: ScreenPlay;
  puzzle: Puzzle;
  members: readonly ScreenMember[];
  reduceMotion: boolean;
}): ScreenPlayer {
  const { play, puzzle } = opts;
  const room: PlayerRoom = {
    puzzle,
    members: opts.members.map(({ userId, name, color }) => ({
      userId,
      name,
      color,
    })),
    log: buildPlayLog(play.keystrokes),
    finished: play.keystrokes.rows,
    picks: play.picks,
    words: [...puzzle.acrossClues, ...puzzle.downClues],
    initialClue: null,
  };
  // The TV is always on the night ground, and sends no reactions. Its board stands still on a
  // wrong state; a phone's never does.
  const player = new EndgamePlayer(room, true, () => {});
  player.reducedOverride = opts.reduceMotion;
  player.setTv();
  const handle = screenHandle(player);
  const log = followerLogOf(room);

  /** A told row's words, when it is a pick that has some. */
  const pickText = (row: number | null): string | null => {
    const r = row === null ? undefined : player.rows[row];
    if (r?.kind !== "pick") return null;
    const text = r.pick.text.trim();
    return text === "" ? null : text;
  };
  /** The caption up during play; at rest on a pick (a pause, or Reduce Motion, which only
   * rests), that pick's own words. */
  const subtitleOf = (
    s: ReturnType<EndgamePlayer["getSnapshot"]>,
  ): string | null => {
    if (s.captionIndex >= 0)
      return pickText(player.timelineCaption(s.captionIndex));
    return s.playing ? null : pickText(handle.row);
  };

  let seen: ReturnType<EndgamePlayer["getSnapshot"]> | null = null;
  let snap: ScreenSnapshot = {
    playing: false,
    atEnd: true,
    subtitle: null,
    clockSeconds: 0,
    row: log.rows.length - 1,
  };
  const snapshot = (): ScreenSnapshot => {
    const s = player.getSnapshot();
    if (s === seen) return snap;
    seen = s;
    const next: ScreenSnapshot = {
      playing: s.playing,
      atEnd: s.atRestOnFinish,
      subtitle: subtitleOf(s),
      clockSeconds: s.clockSec,
      row: log.toShared[handle.row] ?? log.rows.length - 1,
    };
    if (
      next.playing !== snap.playing ||
      next.atEnd !== snap.atEnd ||
      next.subtitle !== snap.subtitle ||
      next.clockSeconds !== snap.clockSeconds ||
      next.row !== snap.row
    )
      snap = next;
    return snap;
  };

  return {
    handle,
    log,
    board: room.log,
    start: () => player.start(),
    stop: () => player.stop(),
    pos: () => player.frame().pos,
    onFrame(listener) {
      return player.onFrame((f, p) => {
        const { cells, veil } = p.spotlight(f);
        listener({
          pos: f.pos,
          forward: f.forward,
          instant: f.instant,
          spot: cells,
          still: f.still,
          veil,
        });
      });
    },
    subscribe: (listener) => player.subscribe(listener),
    snapshot,
    storyOf: (word) => player.partsOf(word),
  };
}
