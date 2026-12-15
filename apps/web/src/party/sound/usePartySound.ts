// The party TV's sound, mounted: reads the room (moments.ts), plays Gilt (player.ts) and keeps the
// browser's rules. Sound starts only from a gesture: the first key or click anywhere on the screen
// opens the audio, and before it nothing plays and nothing says so. A hidden tab is silent. An
// arrow key with nothing focused lands on the sound control, so a TV remote can reach it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Puzzle } from "../../domain/types";
import type { GameStore } from "../../store/gameStore";
import type { TvPhase } from "../tv/phase";
import { loadSounds } from "./build";
import { watchRoom } from "./moments";
import type { RoomWatch } from "./moments";
import { Player } from "./player";
import { readSoundPref, writeSoundPref } from "./SoundControl";

const ARROWS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

interface Audio {
  ctx: AudioContext;
  player: Player | null;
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
  control: RefObject<HTMLButtonElement | null>;
} {
  const [on, setOn] = useState(readSoundPref);
  const control = useRef<HTMLButtonElement | null>(null);
  const audio = useRef<Audio | null>(null);
  const live = useRef({ on, phase, reduced });
  live.current = { on, phase, reduced };

  // Open the audio, from a gesture only, and build the sounds once (in a worker; about a second).
  const start = useCallback(() => {
    let a = audio.current;
    if (a === null) {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      const made: Audio = { ctx, player: null };
      audio.current = a = made;
      void loadSounds(ctx.sampleRate).then((sounds) => {
        if (audio.current !== made) return;
        made.player = new Player(ctx, sounds);
        made.player.setMuted(!live.current.on);
        expose(made.player);
        if (live.current.on && !document.hidden) made.player.greet();
      });
    }
    if (a.ctx.state !== "running") void a.ctx.resume().catch(() => {});
  }, []);

  useEffect(() => {
    const onGesture = (): void => {
      if (live.current.on) start();
    };
    const onKey = (e: KeyboardEvent): void => {
      onGesture();
      const focused = document.activeElement;
      if (
        ARROWS.has(e.key) &&
        (focused === null || focused === document.body)
      ) {
        e.preventDefault();
        control.current?.focus();
      }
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
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onKey, true);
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
        a.player.moment(m, delay);
      },
    );
    watch.current = w;
    return () => {
      w.stop();
      watch.current = null;
    };
  }, [store, puzzle]);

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

  return { on, toggle, control };
}
