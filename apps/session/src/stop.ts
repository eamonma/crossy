// How long a stop may take, and what is said of it. A deploy tells the old process to stop and kills it some
// seconds later, 30 on our host (deploy/provision.sh), whatever it is in the middle of. So everything a stop
// waits for has an end, even a database that does not answer, and the rooms come first: what is left undone at
// the end is a push or a count, and never a letter.

/** The longest each part of a stop waits, one after another. */
export const STOP_WAITS_MS = {
  /** Every room saved and given back. */
  rooms: 18_000,
  /** The reactions and stays of those rooms, the sockets' goodbyes, and the process's own row. */
  rest: 3_000,
  /** The pushes that are under way, and beside them the analytics that were not sent yet. */
  sending: 5_000,
  /** The database's connections closed. */
  pool: 1_000,
} as const;

/**
 * How many rooms are saved at once. Each takes a connection, and the process that is taking over needs its own
 * from the same pooler.
 */
export const SAVES_AT_ONCE = 4;

/** What became of the rooms that were open as the server stopped. */
export interface StopReport {
  readonly saved: number;
  /** Refused, faulted, or not done in time. */
  readonly failed: number;
  /** Games another process could have at once. */
  readonly givenBack: number;
}

/** The last line of a stop: a log without it is of one that was cut short. Counts and a time, and no ids. */
export const stopLine = (
  { saved, failed, givenBack }: StopReport,
  ms: number,
): string =>
  `session stopped: saved=${saved} failed=${failed} givenBack=${givenBack} ms=${ms}`;

/** Do this for each of them, so many at a time, and begin no more once it is no longer `worthIt`. */
export async function severalAtOnce<T extends object>(
  items: readonly T[],
  atOnce: number,
  act: (item: T) => Promise<void>,
  worthIt: () => boolean = () => true,
): Promise<void> {
  const left = [...items];
  const one = async (): Promise<void> => {
    for (let next = left.shift(); next && worthIt(); next = left.shift())
      await act(next);
  };
  await Promise.all(Array.from({ length: atOnce }, one));
}
