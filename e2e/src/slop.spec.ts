// One whole run of Slop (PROTOCOL.md section 12e; design/slop/ARCHITECTURE.md): the API and the maker, each
// a process of its own as its own role, with nothing between them but Postgres. The model is a stand-in;
// the words, the builder and the grid are real. Somebody asks, friends gather, and everyone is seated.

import { expect, test } from "@playwright/test";
import { SmokeHarness } from "./harness";

const harness = new SmokeHarness();
test.beforeAll(async () => {
  test.setTimeout(120_000);
  await harness.start({ features: ["slop", "slopmaking"], maker: true });
});
test.afterAll(() => harness.stop());

interface Wait {
  readonly waitingRoomId: string;
  readonly link: string;
  readonly ask: {
    readonly state: string;
    readonly words: string | null;
    readonly title: string | null;
    readonly mask: readonly string[] | null;
  };
  readonly gameId: string | null;
}
interface Game {
  readonly puzzleTitle: string;
  readonly puzzleAuthor: string;
  readonly puzzle: { readonly rows: number; readonly cols: number };
  readonly members: readonly {
    readonly userId: string;
    readonly role: string;
  }[];
}
interface Person {
  readonly userId: string;
  readonly token: string;
}

async function call<T>(
  { token }: Person,
  path: string,
  method = "GET",
  body?: object,
): Promise<T> {
  const res = await fetch(`${harness.apiUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`${method} ${path} answered ${res.status}`);
  return (await res.json()) as T;
}

test("somebody asks, friends wait with them, and everyone is seated in the finished puzzle", async () => {
  const mara = await harness.account("Mara");
  const ivo = await harness.account("Ivo");
  const guest = await harness.guest();

  const asked = await call<Wait>(mara, "/slop/rooms", "POST", {
    words: "a quiet farm",
    size: 9,
    level: "easy",
  });
  const token = asked.link.split("/").at(-1)!;
  for (const friend of [ivo, guest])
    expect(await call(friend, `/slop/link/${token}/join`, "POST")).toEqual({
      waitingRoomId: asked.waitingRoomId,
    });

  const seen: Wait[] = [];
  await expect
    .poll(
      async () => {
        const wait = await call<Wait>(
          ivo,
          `/slop/rooms/${asked.waitingRoomId}`,
        );
        seen.push(wait);
        return wait.gameId;
      },
      { timeout: 60_000, intervals: [100] },
    )
    .not.toBeNull();
  const { gameId, ask } = seen.at(-1)!;
  expect(ask).toMatchObject({ state: "ready", words: "a quiet farm" });
  expect(ask.mask!.join("")).toMatch(/^[.#]{81}$/);
  // The grid takes four seconds, so a friend who looks this often has seen the title before the pattern.
  expect(seen.some(({ ask }) => ask.title !== null && ask.mask === null)).toBe(
    true,
  );

  for (const person of [mara, ivo, guest]) {
    const game = await call<Game>(person, `/games/${gameId}`);
    expect(game.puzzle).toMatchObject({ rows: 9, cols: 9 });
    expect(game.puzzleTitle).toBe(ask.title);
    expect(game.puzzleAuthor).toBe("Slop, for Mara");
    expect(
      Object.fromEntries(game.members.map((m) => [m.userId, m.role])),
    ).toEqual({
      [mara.userId]: "host",
      [ivo.userId]: "solver",
      [guest.userId]: "spectator",
    });
  }
  // She can ask again: nothing of hers is still running.
  const { games } = await call<{ games: readonly { gameId: string }[] }>(
    mara,
    "/games",
  );
  expect(games.map((game) => game.gameId)).toContain(gameId);
  await call(mara, "/slop/rooms", "POST", {
    words: "shrimp law",
    size: 9,
    level: "easy",
  });
});
