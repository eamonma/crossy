// The party TV's sound, mounted: reads the room (moments.ts), plays Gilt (player.ts) and keeps the
// browser's rules. Sound starts only from a gesture: the first key or click anywhere on the screen
// opens the audio, and before it nothing plays and nothing says so. The same gesture brings the files of the
// finish's piece, all of them and whatever the puzzle, so nothing of how near it is can be told from them. A
// puzzle that ends with a show has its sounds here too (art/ending/sound). A hidden tab is silent. It consumes no
// key: the screen's row of controls (tv/Footlights.tsx) reads them.
import { useCallback, useEffect, useRef, useState } from "react";
import { useEndingShow } from "../../art/ending/EndingProvider";
import { useShowSound } from "../../art/ending/sound/useShowSound";
import type { Puzzle } from "../../domain/types";
import { bringPiece } from "../../finishSound/piece";
import type { PieceFiles } from "../../finishSound/piece";
import type { GameStore } from "../../store/gameStore";
import type { TvPhase } from "../tv/phase";
import { loadSounds } from "./build";
import { watchRoom } from "./moments";
import type { RoomWatch } from "./moments";
import { Player } from "./player";
import { readSoundPref, writeSoundPref } from "./soundPref";

interface Audio {
  ctx: AudioContext;
  player: Player | null;
  /** The finish's files, on their way or here. Null where they did not come: the next gesture asks again. */
  piece: Promise<PieceFiles> | null;
}

function bringFinish(a: Audio): void {
  if (a.piece !== null) return;
  a.piece = bringPiece(a.ctx);
  a.piece.then(
    (piece) => a.player?.bring(piece),
    () => (a.piece = null),
  );
}

/** Smoke-test hook, as LiveApp's `__crossy`: the end-to-end check listens to the player here. */
function expose(player: Player | null): void {
  (window as unknown as Record<string, unknown>)["__partySound"] =
    player ?? undefined;
}

export function usePartySound(
  store: GameStore,
  puzzle: Puzzle,
  phase: TvPhase,
  reduced: boolean,
): {
  on: boolean;
  toggle: () => void;
} {
  const [on, setOn] = useState(readSoundPref);
  const audio = useRef<Audio | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  useShowSound(on ? player : null);
  const live = useRef({ on, phase, reduced });
  live.current = { on, phase, reduced };

  // Open the audio, from a gesture only, and build the sounds once (in a worker; about a second).
  const start = useCallback(() => {
    let a = audio.current;
    if (a === null) {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      const made: Audio = { ctx, player: null, piece: null };
      audio.current = a = made;
      void loadSounds(ctx.sampleRate).then((sounds) => {
        if (audio.current !== made) return;
        made.player = new Player(ctx, sounds);
        made.player.setMuted(!live.current.on);
        void made.piece?.then(
          (piece) => made.player?.bring(piece),
          () => {},
        );
        expose(made.player);
        setPlayer(made.player);
        if (live.current.on && !document.hidden) made.player.greet();
      });
    }
    bringFinish(a);
    if (a.ctx.state !== "running") void a.ctx.resume().catch(() => {});
  }, []);

  useEffect(() => {
    const onGesture = (): void => {
      if (live.current.on) start();
    };
    const onVisible = (): void => {
      const a = audio.current;
      if (a === null) return;
      if (document.hidden) {
        a.player?.cut();
        void a.ctx.suspend().catch(() => {});
      } else if (live.current.on) void a.ctx.resume().catch(() => {});
    };
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [start]);

  // Close the audio with the TV.
  useEffect(
    () => () => {
      const a = audio.current;
      audio.current = null;
      expose(null);
      void a?.ctx.close().catch(() => {});
    },
    [],
  );

  const ending = useEndingShow();
  const watch = useRef<RoomWatch | null>(null);
  useEffect(() => {
    const w = watchRoom(
      store,
      puzzle,
      {
        now: () => performance.now(),
        phase: () => live.current.phase,
        reduced: () => live.current.reduced,
      },
      (m, delay) => {
        const a = audio.current;
        if (
          a?.player == null ||
          !live.current.on ||
          document.hidden ||
          a.ctx.state !== "running"
        )
          return;
        // What the puzzle ended with was heard here, and is the room's finish.
        if (m.k === "finish" && ending?.view().heard === true) return;
        a.player.moment(m, delay);
      },
    );
    watch.current = w;
    return () => {
      w.stop();
      watch.current = null;
    };
  }, [store, puzzle, ending]);

  const before = useRef(phase);
  useEffect(() => {
    const was = before.current;
    before.current = phase;
    watch.current?.phaseChanged(was, phase);
  }, [phase]);

  const toggle = useCallback(() => {
    const next = !live.current.on;
    live.current = { ...live.current, on: next };
    setOn(next);
    writeSoundPref(next);
    const player = audio.current?.player ?? null;
    if (next) {
      start();
      if (player !== null) {
        player.setMuted(false);
        player.greet();
      }
    } else player?.setMuted(true);
  }, [start]);

  return { on, toggle };
}
