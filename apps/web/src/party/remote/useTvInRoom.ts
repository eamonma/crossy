// Whether a TV is showing the room: the room feed's screens (PROTOCOL.md §9a, §12b), from the
// snapshot's `board.screens` and each `screens` notice. The endgame reads it to let the TV stage
// the titles while this page stays quiet (endgame/titles/scene.ts).
import { useEffect, useState } from "react";
import type { RoomFeedFrame } from "../../store/gameStore";

/** The screens count after a frame: a snapshot's or a notice's; a playback notice leaves it. */
export function screensAfter(count: number, frame: RoomFeedFrame): number {
  if (frame.type === "snapshot") return frame.screens;
  if (frame.type === "screens") return frame.count;
  return count;
}

export function useTvInRoom(store: {
  subscribeRoomFeed(listener: (f: RoomFeedFrame) => void): () => void;
}): boolean {
  const [screens, setScreens] = useState(0);
  useEffect(
    () => store.subscribeRoomFeed((f) => setScreens((n) => screensAfter(n, f))),
    [store],
  );
  return screens > 0;
}
