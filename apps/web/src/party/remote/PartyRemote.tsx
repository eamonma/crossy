// The remote's mount at the head of the finished room. LiveApp hands it to the endgame
// (Endgame's `head`), which renders it inside the player's context: it finds the player there,
// follows the room through the store's room feed, and draws Band while a TV is in the room. With
// no TV it draws nothing, and the follower sends nothing, so the endgame is exactly the person's
// own.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useMaybeEngine } from "../../endgame/playerContext";
import { useRoomBits } from "../../endgame/roomBits";
import type { GameStore } from "../../store/gameStore";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { createFollower, roomFeedOf } from "../follower/follower";
import type { Follower, FollowerView } from "../follower/follower";
import { followerLogOf } from "../follower/followerLog";
import { Band } from "./Band";

export interface PartyRemoteProps {
  readonly store: GameStore;
  /** The member reading the room; null before the welcome names them. */
  readonly selfId: string | null;
}

const NONE = (): (() => void) => () => {};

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

  const subscribe = useCallback(
    (cb: () => void) => (follower === null ? NONE() : follower.subscribe(cb)),
    [follower],
  );
  const view: FollowerView | null = useSyncExternalStore(
    subscribe,
    () => follower?.view() ?? null,
    () => null,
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
    />
  );
}
