// Reactions for the endgame lab (`?demo=endgame&reactions=1`, `&spam=1`): a room's recorded
// reactions on its replay's clock, as GET /games/{id}/keystrokes would send them (PROTOCOL.md
// section 12, D34), and a teammate's held finish spam as the reaction notices a session relays
// (section 9). Fixture, never product; no networking happens here.
import type { GameStore } from "../store/gameStore";
import type { WireReaction } from "../endgame/wire";
import { HOLD_FRAME_MS, holdCount } from "../reactions/spam";
import type { EndgameFixture } from "./endgameFixtures";

const EMOJI = ["🔥", "🤔", "🐐", "💀", "😭"] as const;

/** A recorded room: a reaction every few keystrokes through the solve, a burst on a hard word,
 * and a curtain call after the last square. Deterministic, so a review sees the same room. */
export function fixtureReactions(f: EndgameFixture): WireReaction[] {
  const { events, durationSeconds } = f.keystrokes;
  const people = f.members.map((m) => m.userId);
  const out: WireReaction[] = [];
  const last = events.length - 1;
  for (let k = 3; k < last; k += 7) {
    const at = events[k]!.atSeconds;
    const next = events[k + 1]!.atSeconds;
    out.push({
      afterEvent: k,
      atSeconds: at + (next - at) / 2,
      userId: people[k % people.length]!,
      emoji: EMOJI[k % EMOJI.length]!,
      cell: events[k]!.cell,
      count: k % 21 === 3 ? 6 : 1,
    });
  }
  // The curtain call: the room's applause on the finished board, one record a second each.
  const curtain: [number, number, number][] = [
    [0.3, 0, 13],
    [0.6, 1, 1],
    [1.2, 0, 76],
    [1.5, 2, 4],
    [2.2, 1, 20],
    [3.0, 3, 1],
    [3.4, 2, 31],
    [4.1, 0, 2],
  ];
  const finalCell = events[last]?.cell ?? 0;
  for (const [after, who, count] of curtain) {
    out.push({
      afterEvent: last,
      atSeconds: durationSeconds + after,
      userId: people[who % people.length]!,
      emoji: EMOJI[(who * 2) % EMOJI.length]!,
      cell: events[Math.max(0, last - who * 3)]?.cell ?? finalCell,
      count,
    });
  }
  return out;
}

/**
 * A teammate holding a reaction on the finished board for `ms`, as the room hears it: one
 * `reaction` frame every HOLD_FRAME_MS carrying the hold's ramp. Returns a stop.
 */
export function teammateSpam(
  store: GameStore,
  userId: string,
  cell: number,
  emoji: string,
  ms: number,
): () => void {
  let frame = 0;
  const id = window.setInterval(() => {
    if (frame * HOLD_FRAME_MS >= ms) {
      window.clearInterval(id);
      return;
    }
    const count = holdCount(frame);
    frame += 1;
    store.receive(
      count > 1
        ? { type: "reaction", userId, emoji, cell, count }
        : { type: "reaction", userId, emoji, cell },
    );
  }, HOLD_FRAME_MS);
  return () => window.clearInterval(id);
}
