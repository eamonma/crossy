// @vitest-environment happy-dom
// A crew's laid puzzles while somebody looks at them: read again when they may have changed.
import { act, useState } from "react";
import { afterEach, expect, it } from "vitest";
import type { CrewTiles } from "@crossy/protocol";
import type { CrewsApi } from "../api";
import { show } from "../crews.test-util";
import type { Screen } from "../crews.test-util";
import { laid, withOld } from "./floor.test-util";
import { useLaid } from "./useLaid";

let screen: Screen | null = null;
afterEach(async () => {
  await screen?.close();
  screen = null;
});

it("asks for nothing while there is nothing, and for the first page alone where they are not drawn", async () => {
  const asked: (number | null)[] = [];
  const api = {
    tiles: (_: string, before: number | null) => {
      asked.push(before);
      const all = laid(6);
      return Promise.resolve({
        ok: true as const,
        value: { ...all, tiles: all.tiles.slice(0, 3), nextBefore: 4 },
      });
    },
  } as unknown as CrewsApi;
  function Floor() {
    const [epoch, setEpoch] = useState<string | null>(null);
    const { laid: now } = useLaid(api, "c1", epoch, false);
    return (
      <>
        <p>{now.tiles.map((tile) => tile.number).join()}</p>
        <button onClick={() => setEpoch("1")}>Solve</button>
      </>
    );
  }
  screen = await show(<Floor />);
  expect(asked).toEqual([]);
  await screen.press("Solve");
  expect(asked).toEqual([null]);
  expect(screen.host.querySelector("p")!.textContent).toBe("6,5,4");
});

it("a puzzle laid leaves what is drawn as it is, and one taken out has it drawn anew", async () => {
  let page: CrewTiles = { ...laid(3), nextBefore: null };
  const api = {
    tiles: () => Promise.resolve({ ok: true as const, value: page }),
  } as unknown as CrewsApi;
  function Floor() {
    const [epoch, setEpoch] = useState(0);
    const { laid: now, gone } = useLaid(api, "c1", String(epoch));
    return (
      <>
        <p>{`${now.tiles.map((tile) => tile.number).join()} gone ${gone}`}</p>
        <button onClick={() => setEpoch(epoch + 1)}>Again</button>
      </>
    );
  }
  screen = await show(<Floor />);
  const says = () => screen!.host.querySelector("p")!.textContent;
  expect(says()).toBe("3,2,1 gone 0");
  const four = laid(4);
  page = { ...four, nextBefore: null };
  await screen.press("Again");
  expect(says()).toBe("4,3,2,1 gone 0");
  // The second is taken out: the third and the fourth are counted one lower.
  const lower = <T extends { readonly number: number }>(one: T): T =>
    one.number > 2 ? { ...one, number: one.number - 1 } : one;
  page = {
    ...four,
    stones: four.stones!.filter((one) => one.number !== 2).map(lower),
    tiles: four.tiles.filter((one) => one.number !== 2).map(lower),
    nextBefore: null,
  };
  await screen.press("Again");
  await act(async () => undefined);
  expect(says()).toBe("3,2,1 gone 1");
});

it("an old puzzle added while the pages come has them read again from the first, so none is missed", async () => {
  const asked: (number | null)[] = [];
  /** What the server has: six puzzles, and an old one from the second page on. */
  const api = {
    tiles: (_: string, before: number | null) => {
      asked.push(before);
      const all = asked.length === 1 ? laid(6) : withOld(6, 1);
      const to = before === null ? all.tiles.length : before - 1;
      const from = Math.max(0, to - 3);
      return Promise.resolve({
        ok: true as const,
        value: {
          ...all,
          tiles: all.tiles.filter((t) => t.number > from && t.number <= to),
          nextBefore: from > 0 ? from + 1 : null,
        },
      });
    },
  } as unknown as CrewsApi;
  function Floor() {
    const { laid: now, gone } = useLaid(api, "c1", "");
    return <p>{`${now.tiles.map((t) => t.gameId).join()} gone ${gone}`}</p>;
  }
  screen = await show(<Floor />);
  await act(async () => undefined);
  expect(screen.host.querySelector("p")!.textContent).toBe(
    "g6,g5,g4,g3,g2,g1,old gone 1",
  );
  expect(asked).toEqual([null, 4, null, 5]);
});
