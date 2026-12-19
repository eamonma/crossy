// The room's recorded reactions drawn in the replay (PROTOCOL.md sections 9 and 12; D34): the cue
// (replayReactions.ts) reads each frame of the player, and what it plays lands on the board as a
// live reaction would, through a model of its own. A sticker stands its live life divided by the
// replay's speed, and a recorded burst is one sticker with its count. Reduced motion draws none:
// the log's rows carry a quiet mark instead (reactionMarks.ts).
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { REACTION_DECAY_MS, ReactionModel } from "../reactions/reactionModel";
import type { ReactionEntry } from "../reactions/reactionModel";
import type { EndgamePlayer } from "./player";
import { ReplayCue } from "./replayReactions";

const SENDS_NOTHING = (): void => {};
const NO_SELF = (): null => null;
const NONE: readonly ReactionEntry[] = [];

export interface ReplayStickers {
  readonly entries: readonly ReactionEntry[];
  /** How long a sticker stands at the replay's speed now, for the layer's fade. */
  readonly lifeMs: number;
}

export function useReplayReactions(
  engine: EndgamePlayer | null,
  reduced: boolean,
): ReplayStickers {
  const reactions = engine?.room.reactions;
  const model = useMemo(
    () =>
      new ReactionModel({
        send: SENDS_NOTHING,
        selfUserId: NO_SELF,
        bursts: false,
      }),
    // A new play is a new replay: its stickers start empty.
    [engine],
  );
  useEffect(() => () => model.dispose(), [model]);

  useEffect(() => {
    if (engine === null || reduced || reactions === undefined) return;
    const cue = new ReplayCue(engine.log, reactions);
    if (cue.empty) return;
    return engine.onFrame((f, e) => {
      const played = cue.step(
        {
          pos: f.pos,
          playing: f.playing,
          boosted: e.getSnapshot().boosted,
          finish: f.finish,
          rate: e.rate,
        },
        performance.now(),
      );
      for (const r of played)
        model.receive(
          { userId: r.userId, emoji: r.emoji, cell: r.cell, count: r.count },
          REACTION_DECAY_MS / Math.max(e.rate, 0.25),
        );
    });
  }, [engine, reduced, reactions, model]);

  const version = useSyncExternalStore(
    model.subscribe,
    model.getVersion,
    model.getVersion,
  );
  const entries = useMemo(() => {
    void version;
    return reduced ? NONE : model.entries;
  }, [model, version, reduced]);
  const speed = engine?.rate ?? 1;
  return { entries, lifeMs: REACTION_DECAY_MS / Math.max(speed, 0.25) };
}
