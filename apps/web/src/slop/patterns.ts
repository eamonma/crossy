// The patterns tried, as black squares that move (PROTOCOL.md section 12e). An answer comes every two
// seconds with the last few patterns in it, and this plays them one after another at the screen's own
// pace. Each black square keeps its identity: it slides to the nearest place the next pattern has.
import type { Mask, SlopAsk } from "@crossy/protocol";

/** One black square of the picture. `on` is false for one this pattern has no place for. */
export interface Block {
  readonly row: number;
  readonly col: number;
  readonly on: boolean;
}

/** Every black square of a pattern. */
function blocksOf(mask: Mask): { row: number; col: number }[] {
  return mask.flatMap((line, row) =>
    [...line].flatMap((square, col) => (square === "#" ? [{ row, col }] : [])),
  );
}

/** A square that is off waits a little longer to be used, so those on the board move first. */
const OFF_COSTS = 6;

/** The same squares, moved to where `mask` has them. The list only grows, and a place in it is a square. */
export function moved(blocks: readonly Block[], mask: Mask): Block[] {
  const places = blocksOf(mask);
  const next: (Block | null)[] = blocks.map(() => null);
  const pairs = blocks.flatMap((block, from) =>
    places.map((place, to) => ({
      from,
      to,
      far:
        (block.row - place.row) ** 2 +
        (block.col - place.col) ** 2 +
        (block.on ? 0 : OFF_COSTS),
    })),
  );
  pairs.sort((a, b) => a.far - b.far || a.from - b.from || a.to - b.to);
  const taken = new Set<number>();
  for (const { from, to } of pairs)
    if (next[from] === null && !taken.has(to)) {
      next[from] = { ...places[to]!, on: true };
      taken.add(to);
    }
  return [
    ...next.map((block, i) => block ?? { ...blocks[i]!, on: false }),
    ...places
      .filter((_, to) => !taken.has(to))
      .map((place) => ({ ...place, on: true })),
  ];
}

/** What is on the board now. */
export interface Played {
  readonly askId: string;
  /** Null until there is a pattern. */
  readonly mask: Mask | null;
  /** Which try it is, and null for the one settled. */
  readonly n: number | null;
  readonly settled: boolean;
  readonly blocks: readonly Block[];
  /** The last try put in the queue. */
  readonly heard: number;
  readonly queue: readonly { readonly n: number; readonly mask: Mask }[];
  /** The pattern of the puzzle, once there is one. */
  readonly last: Mask | null;
}

const blank = (askId: string): Played => ({
  askId,
  mask: null,
  n: null,
  settled: false,
  blocks: [],
  heard: 0,
  queue: [],
  last: null,
});

/** Once the pattern is settled nobody waits for more of the ones that were not. */
const LEFT_WHEN_SETTLED = 1;

/** Take in what an answer says. What shows does not change until the next `step`, but for a screen that
 * arrives with the pattern settled, which has nothing to watch. */
export function heard(was: Played | null, ask: SlopAsk): Played {
  const played = was?.askId === ask.askId ? was : blank(ask.askId);
  if (ask.mask !== null) {
    if (played.last !== null) return played;
    const all = { ...played, last: ask.mask };
    return played.heard === 0
      ? settle(all, ask.mask)
      : { ...all, queue: played.queue.slice(-LEFT_WHEN_SETTLED) };
  }
  const tries = ask.tries.filter(({ n }) => n > played.heard);
  if (tries.length === 0) return played;
  const next = {
    ...played,
    heard: tries.at(-1)!.n,
    queue: [...played.queue, ...tries],
  };
  return played.mask === null ? step(next) : next;
}

function settle(played: Played, mask: Mask): Played {
  return {
    ...played,
    mask,
    n: null,
    settled: true,
    queue: [],
    blocks: moved(played.blocks, mask),
  };
}

/** Whether there is a pattern still to show. */
export const hasNext = (played: Played): boolean =>
  played.queue.length > 0 || (played.last !== null && !played.settled);

/** Show the next pattern. */
export function step(played: Played): Played {
  const [next, ...queue] = played.queue;
  if (next === undefined)
    return played.last === null || played.settled
      ? played
      : settle(played, played.last);
  return {
    ...played,
    ...next,
    queue,
    blocks: moved(played.blocks, next.mask),
  };
}
