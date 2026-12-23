// Who has a room open now, asked of the session (DESIGN.md section 6, D37). The answer is kept for five
// seconds, so twelve open apps are not twelve questions, and never waited for longer than 300 ms. No
// answer is null, which is not nobody: a client then says nothing about who is there.

/** Longer than this and the answer is null. */
export const PRESENCE_WAIT_MS = 300;
/** How long an answer is kept, null included: an outage does not hold up every request in turn. */
export const PRESENCE_KEPT_MS = 5_000;
/** The most rooms the session takes in one request. */
const ROOMS_A_REQUEST = 50;
/** Above this many kept answers, a new one first drops the old ones to bound memory. */
const SWEEP_THRESHOLD = 10_000;

/** The user ids with a room open, or null when it cannot be known. */
export type Here = ReadonlySet<string> | null;

/** The port the crews module reads. */
export interface RoomPresence {
  /** An answer for every game asked about. Never rejects. */
  here(gameIds: readonly string[]): Promise<ReadonlyMap<string, Here>>;
}

/** With no session to ask, nothing is known. */
export const unknownPresence: RoomPresence = {
  here: (gameIds) =>
    Promise.resolve(new Map(gameIds.map((id) => [id, null] as const))),
};

export interface HttpPresenceConfig {
  /** Session service base URL on the provider's private network. */
  readonly baseUrl: string;
  readonly bearer: string;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
}

export function createHttpRoomPresence(
  config: HttpPresenceConfig,
): RoomPresence {
  const doFetch = config.fetchImpl ?? fetch;
  const now = config.now ?? ((): number => Date.now());
  const url = `${config.baseUrl.replace(/\/$/, "")}/internal/games/presence`;
  // A question under way is kept like an answer, so two requests at once ask it once.
  const kept = new Map<string, { here: Promise<Here>; until: number }>();

  async function ask(gameIds: readonly string[]): Promise<Map<string, Here>> {
    try {
      const res = await doFetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.bearer}`,
        },
        body: JSON.stringify({ gameIds }),
        signal: AbortSignal.timeout(PRESENCE_WAIT_MS),
      });
      if (!res.ok) return new Map();
      return readHere(await res.json());
    } catch {
      return new Map();
    }
  }

  return {
    async here(gameIds) {
      const asked = [...new Set(gameIds)];
      const missing = asked.filter((id) => (kept.get(id)?.until ?? 0) <= now());
      if (kept.size > SWEEP_THRESHOLD) {
        for (const [id, answer] of kept)
          if (answer.until <= now()) kept.delete(id);
      }
      for (let i = 0; i < missing.length; i += ROOMS_A_REQUEST) {
        const some = missing.slice(i, i + ROOMS_A_REQUEST);
        const answers = ask(some);
        for (const id of some)
          kept.set(id, {
            here: answers.then((byGame) => byGame.get(id) ?? null),
            until: now() + PRESENCE_KEPT_MS,
          });
      }
      return new Map(
        await Promise.all(
          asked.map(async (id) => [id, await kept.get(id)!.here] as const),
        ),
      );
    },
  };
}

/** The session's `{here: {[gameId]: userId[]}}`. A room it did not read is left out, so unknown. */
function readHere(body: unknown): Map<string, Here> {
  const { here } = (body ?? {}) as { here?: unknown };
  return new Map(
    Object.entries(here ?? {}).flatMap(([gameId, users]) =>
      Array.isArray(users) && users.every((id) => typeof id === "string")
        ? [[gameId, new Set(users as string[])] as const]
        : [],
    ),
  );
}
