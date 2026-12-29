// What the next change of the titles' rules does to a room finished before it (design/post-game/ENDGAME.md
// section 5.9): nothing. The build under test is that next one, so TITLES_VERSION is one more than it is.
// Over a real Postgres, through the two routes that read a room's titles.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PICKER_VERSION, TITLES_VERSION, titlesBody } from "@crossy/endgame";
import type { Title } from "@crossy/endgame";
import type { CrewTiles } from "@crossy/protocol";
import { BOOT_TIMEOUT_MS, startHarness } from "../crews/testing";
import type { Harness } from "../crews/testing";
import type { PicksView } from "./picks";

const next = vi.hoisted(() => ({ version: 0 }));
vi.mock("@crossy/endgame", async (original) => {
  const endgame = await original<typeof import("@crossy/endgame")>();
  next.version = endgame.TITLES_VERSION + 1;
  return { ...endgame, TITLES_VERSION: next.version };
});

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h?.stop(), 60_000);

describe("titles kept under older rules", () => {
  it("are read as they were kept by a build with newer ones, at the finish and on the crew's floor", async () => {
    expect(TITLES_VERSION).toBe(next.version);
    const [maya, theo] = await h.people("Maya", "Theo");
    const { crewId } = await h.crew(maya!, theo!);
    const closer: Title = {
      kind: "closer",
      userIds: [maya!.id],
      atSeconds: 9,
      cells: [7, 8],
      facts: { clue: { number: 1, direction: "across" }, heldSeconds: 180 },
    };
    const room = async (version: number): Promise<string> => {
      const { gameId } = await h.start(maya!, crewId);
      await h.seat(gameId, theo!);
      for (const [i, who] of [maya!, theo!].entries())
        await h.admin.query(
          `insert into cell_events (game_id, seq, cell, user_id, value, at)
           values ($1, $2, $3, $4, 'ZQX', $5)`,
          [gameId, i + 1, i, who.id, new Date(h.clock.now + i * 1000)],
        );
      h.wait(60_000);
      await h.solve(gameId);
      await h.admin.query(
        "insert into game_picks (game_id, picker_version, picks) values ($1, $2, $3)",
        [
          gameId,
          PICKER_VERSION,
          {
            windowSeconds: 10,
            picks: [],
            titlesVersion: version,
            titles: { solo: false, reveal: [closer] },
          },
        ],
      );
      return gameId;
    };
    const kept = await room(TITLES_VERSION - 1);
    // One a build newer still stored, whose shape this one cannot know.
    const newer = await room(TITLES_VERSION + 1);

    const titlesOf = async (gameId: string) =>
      (await h.ok<PicksView>(maya!, "GET", `/games/${gameId}/picks`)).titles;
    expect(await titlesOf(kept)).toEqual(
      titlesBody({ solo: false, reveal: [closer] }),
    );
    expect(await titlesOf(newer)).toBeUndefined();

    const { tiles } = await h.ok<CrewTiles>(
      maya!,
      "GET",
      `/crews/${crewId}/tiles`,
    );
    const leadOf = (gameId: string) =>
      tiles.find((tile) => tile.gameId === gameId)!.lead;
    expect(leadOf(kept)).toMatchObject({ kind: "closer", cell: 8 });
    expect(leadOf(newer)).toBeNull();

    // Reading it changed nothing that was kept of its titles.
    const [row] = await h.rows(
      "select picks ->> 'titlesVersion' as version from game_picks where game_id = $1",
      [kept],
    );
    expect(row).toEqual({ version: String(TITLES_VERSION - 1) });
  });
});
