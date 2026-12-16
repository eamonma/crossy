// The remote's mount at the head of the finished room. LiveApp hands it to the endgame
// (Endgame's `head`), which renders it inside the player's context: it finds the player there,
// follows the room through the store's room feed, and draws Band while a TV is in the room. With
// no TV it draws nothing, and the follower sends nothing, so the endgame is exactly the person's
// own. It also offers Show on TV in the word view and, at rest on a moment, for the word the
// moment names (endgame/wordAction.ts, WordOnTv.tsx), to a member whose touch would send. While
// the room plays on a TV it turns the page quiet (quiet.ts, endgame/pageQuiet.ts).
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { PlaybackWord } from "@crossy/protocol";
import { useOfferQuiet } from "../../endgame/pageQuiet";
import { useMaybeEngine } from "../../endgame/playerContext";
import { useRoomBits } from "../../endgame/roomBits";
import { useOfferWordAction } from "../../endgame/wordAction";
import type { WordAction } from "../../endgame/wordAction";
import type { GameStore } from "../../store/gameStore";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { createFollower, roomFeedOf } from "../follower/follower";
import type { Follower, FollowerView } from "../follower/follower";
import { followerLogOf } from "../follower/followerLog";
import { Band } from "./Band";
import { quietWhile } from "./quiet";
import { WordOnTv } from "./WordOnTv";

export interface PartyRemoteProps {
  readonly store: GameStore;
  /** The member reading the room; null before the welcome names them. */
  readonly selfId: string | null;
}

const NONE = (): (() => void) => () => {};

function useFollowerView(follower: Follower | null): FollowerView | null {
  const subscribe = useCallback(
    (cb: () => void) => (follower === null ? NONE() : follower.subscribe(cb)),
    [follower],
  );
  return useSyncExternalStore(
    subscribe,
    () => follower?.view() ?? null,
    () => null,
  );
}

/** Show on TV for the word open in the word view, or for a moment's word, kept current with the
 * room. */
function WordOnTvMount({
  follower,
  word,
  named,
}: {
  follower: Follower;
  word: PlaybackWord;
  named: boolean;
}) {
  const view = useFollowerView(follower);
  if (view === null) return null;
  return (
    <WordOnTv
      word={word}
      named={named}
      mayShow={view.mayShow}
      shown={view.shown}
      onShow={follower.showWord}
      onClose={follower.closeWord}
    />
  );
}

export function PartyRemote({ store, selfId }: PartyRemoteProps) {
  const engine = useMaybeEngine();
  const reduced = useReducedMotion();
  const { people } = useRoomBits();
  const [follower, setFollower] = useState<Follower | null>(null);

  useEffect(() => {
    if (engine === null || selfId === null) return;
    const f = createFollower({
      role: "member",
      userId: selfId,
      log: followerLogOf(engine.room),
      player: engine.handle,
      feed: roomFeedOf(store),
      reduceMotion: reduced || engine.reduced,
    });
    setFollower(f);
    return () => {
      f.dispose();
      setFollower(null);
    };
  }, [engine, store, selfId, reduced]);

  const view = useFollowerView(follower);
  // While the room plays on a TV, the TV tells the moments big and this page goes quiet.
  const end = useMemo(
    () => (engine === null ? 0 : followerLogOf(engine.room).rows.length - 1),
    [engine],
  );
  useOfferQuiet(quietWhile(end, view));

  const action = useMemo<WordAction | null>(
    () =>
      follower === null
        ? null
        : (w, named = false) => (
            <WordOnTvMount
              follower={follower}
              word={{ dir: w.direction, num: w.number }}
              named={named}
            />
          ),
    [follower],
  );
  useOfferWordAction(action);

  const openWord = useCallback(
    (w: PlaybackWord) => engine?.openClue({ number: w.num, direction: w.dir }),
    [engine],
  );

  if (follower === null || view === null || view.screens === 0) return null;
  return (
    <Band
      view={view}
      nameOf={people.nameOf}
      colorOf={people.colorOf}
      onWatching={follower.setWatching}
      onBack={follower.back}
      onPlayFromHere={follower.playFromHere}
      selfId={selfId}
      onOpenWord={openWord}
    />
  );
}
