// When a room's finish is heard on the website (design/post-game/ENDGAME.md section 5.11): once, by whoever saw the
// last letter land with the switch on, from the moment the finish starts to draw. Never with a TV in the room,
// which plays the piece for everybody, and never over an ending that had a sound of its own.
import { useCallback, useEffect, useRef } from "react";
import type { Grid } from "@crossy/finish-sound";
import { useFinishSoundOn } from "./choice";
import { playPiece, readySpeaker, restSpeaker, wakeSpeaker } from "./speaker";
import type { Playing } from "./speaker";

export interface FinishHeard {
  readonly puzzle: Grid;
  /** The puzzle is being solved, here and now. */
  readonly solving: boolean;
  /** This page saw the last letter land. False for a room opened or found finished, and for one given up. */
  readonly landed: boolean;
  readonly tvInRoom: boolean;
  /** What the puzzle ended with was heard here (art/ending/show.ts). */
  readonly endingHeard: boolean;
}

/** Returns what the finish calls as it starts to draw. Only the first call counts. */
export function useFinishSound(heard: FinishHeard): () => void {
  const on = useFinishSoundOn();
  const now = useRef({ ...heard, on });
  now.current = { ...heard, on };
  const begun = useRef(false);
  /** Nobody was looking when the last letter landed. */
  const missed = useRef(false);
  const playing = useRef<Playing | null>(null);
  const here = useRef(true);

  const { solving, landed } = heard;
  // The same for every puzzle, and however much of it is filled in (INV-6).
  useEffect(() => {
    if (!on || !solving) return;
    let isReady = false;
    const onPress = (): void => {
      if (isReady) return;
      void readySpeaker().then((allowed) => (isReady ||= allowed));
    };
    const presses = ["pointerup", "keydown"] as const;
    for (const press of presses)
      window.addEventListener(press, onPress, { capture: true, passive: true });
    return () => {
      for (const press of presses)
        window.removeEventListener(press, onPress, { capture: true });
    };
  }, [on, solving]);

  useEffect(() => {
    if (!landed) return;
    if (document.hidden) missed.current = true;
    else if (now.current.on && !now.current.tvInRoom) wakeSpeaker();
  }, [landed]);

  const quiet = useCallback(() => {
    playing.current?.stop();
    playing.current = null;
  }, []);
  useEffect(() => {
    if (!on) quiet();
  }, [on, quiet]);
  useEffect(() => {
    here.current = true;
    const onSeen = (): void => {
      if (document.hidden) quiet();
    };
    document.addEventListener("visibilitychange", onSeen);
    return () => {
      here.current = false;
      document.removeEventListener("visibilitychange", onSeen);
      quiet();
      restSpeaker();
    };
  }, [quiet]);

  return useCallback(() => {
    const { puzzle, on, landed, tvInRoom, endingHeard } = now.current;
    if (begun.current || !landed) return;
    begun.current = true;
    if (!on || tvInRoom || endingHeard || missed.current || document.hidden)
      return restSpeaker();
    void playPiece(puzzle).then((piece) => {
      if (piece === null) return;
      if (!here.current || !now.current.on || document.hidden) piece.stop();
      else playing.current = piece;
    });
  }, []);
}
