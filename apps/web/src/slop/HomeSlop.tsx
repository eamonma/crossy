// Slop on home: nothing, unless this browser has been in a waiting room and the account has Slop. Then the
// card for the newest one that is still being made, and its code with it.
import { Suspense, lazy, useState } from "react";
import type { Identity } from "../identity";
import type { Bearer } from "../net/authedFetch";
import { useFeature } from "../hooks/useFeature";
import { forget, latelyIn } from "./lately";

const MakingCard = lazy(() => import("./MakingCard"));

export function HomeSlop({
  identity,
  apiBase,
  bearer,
  onRoom,
  onGame,
  onReady,
}: {
  identity: Identity;
  apiBase: string;
  bearer: Bearer;
  /** Back to a waiting room, by its link's token. */
  onRoom: (token: string) => void;
  onGame: (gameId: string) => void;
  /** There is a new room to list. */
  onReady: () => void;
}) {
  const on = useFeature(identity, "slop");
  const you = identity.getSession()?.userId ?? null;
  const [, looked] = useState(0);
  const room = on && you !== null ? latelyIn(you)[0] : undefined;
  if (you === null || room === undefined) return null;
  return (
    <Suspense fallback={null}>
      <MakingCard
        key={room.roomId}
        room={room}
        you={you}
        apiBase={apiBase}
        bearer={bearer}
        onOpen={onRoom}
        onPlay={onGame}
        onReady={onReady}
        onDone={() => {
          forget(you, room.roomId);
          looked((n) => n + 1);
        }}
      />
    </Suspense>
  );
}
