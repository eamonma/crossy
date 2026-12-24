// @vitest-environment happy-dom
// Snake in the waiting room: who has the keys, what a press does, and where the cursor starts when the
// puzzle is ready.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SlopWait } from "@crossy/protocol";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { Screen } from "../../crews/crews.test-util";
import { show } from "../../crews/crews.test-util";
import type { SlopApi } from "../api";
import type { Arrival } from "../arrival";
import { MASK, person, ROOM, signedInAs, waiting } from "../slop.test-util";
import { WaitingRoom } from "../WaitingRoom";
import { shapeOf } from "./SnakeBoard";
import { startOf } from "./snake";
import { Table } from "./table";

const UNIT = 36;
const READY = { state: "ready", mask: MASK, entries: 30 } as const;
let page: Screen | null = null;
let wait: SlopWait;
let still = false;
let starts: number[];
let came: Arrival[];
beforeEach(() => {
  wait = waiting({ state: "clues", mask: MASK, entries: 30 });
  still = false;
  starts = [];
  came = [];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") && still,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(async () => {
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
});

async function enter(): Promise<void> {
  const api = {
    room: () => Promise.resolve({ ok: true, value: { wait, tag: null } }),
    start: (_: string, cell: number) => {
      starts.push(cell);
      return Promise.resolve({ ok: true, value: true });
    },
  } as unknown as SlopApi;
  page = await show(
    <SidebarProvider>
      <WaitingRoom
        api={api}
        roomId={ROOM}
        you="mara"
        guest={false}
        identity={signedInAs("mara")}
        asked={null}
        onGame={(arrival) => came.push(arrival)}
        onGone={() => {}}
        onLeave={() => {}}
      />
    </SidebarProvider>,
  );
  await vi.waitFor(async () => {
    await page!.settle();
    expect(page!.host.querySelector("[data-testid=slop-pattern]")).toBeTruthy();
  });
}
const snake = () => page!.host.querySelector("[data-testid=slop-snake]");
/** The square his head is on or nearest to. */
const head = (): number => {
  const [x = 0, y = 0] = snake()!
    .querySelector("[data-part=head]")!
    .getAttribute("transform")!
    .match(/-?[\d.]+/g)!
    .map(Number);
  // Over an edge he is at both sides, and the first is the one going out.
  const [row, col] = [y, x].map((at) => (Math.round(at / UNIT - 0.5) + 9) % 9);
  return row! * 9 + col!;
};
const key = (code: string) =>
  act(async () => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { code, key: code, bubbles: true }),
    );
  });
const ready = () =>
  act(async () => {
    wait = { ...wait, gameId: "g1", ask: { ...wait.ask, ...READY } };
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 20));
  });

it("waits for a key; then where its head stops is where the cursor starts", async () => {
  await enter();
  expect(page!.text()).toContain("Steer the snake with the arrow keys.");
  expect(page!.text()).toContain("Writing 30 clues");
  expect(page!.text()).not.toContain("Pick a square to start on");
  const from = startOf(new Table(MASK, () => 0).level);
  await act(() => new Promise((done) => setTimeout(done, 300)));
  expect(head()).toBe(from);

  await key("ArrowDown");
  await vi.waitFor(() => expect(head()).not.toBe(from));
  expect(page!.text()).toContain("Longest snake: 3");
  expect(page!.text()).not.toContain("Steer the snake");
  await ready();
  expect(page!.text()).toContain("The puzzle is ready");
  const stopped = head();
  // It stands for about a second, and no key moves it.
  await key("ArrowLeft");
  expect(came).toEqual([]);
  await vi.waitFor(() => expect(came).toHaveLength(1), { timeout: 3_000 });
  expect(head()).toBe(stopped);
  expect(came[0]!.start).toBe(stopped);
  expect(MASK.join("")[stopped]).toBe(".");
  // Nobody else is sent anything of it.
  expect(starts).toEqual([]);
});

it("somebody who never plays can press a square as ever, and waits for nothing", async () => {
  await enter();
  const board = page!.host.querySelector<SVGSVGElement>(
    "[data-testid=slop-pattern] svg",
  )!;
  board.getBoundingClientRect = () => new DOMRect(0, 0, 90, 90);
  await act(async () => {
    board.dispatchEvent(
      new MouseEvent("click", { clientX: 25, clientY: 5, bubbles: true }),
    );
  });
  expect(starts).toEqual([2]);
  expect(head()).toBe(2);
  expect(page!.text()).toContain("Starting at");
  await ready();
  await vi.waitFor(() => expect(came).toHaveLength(1), { timeout: 500 });
});

it("a swipe beside the board steers, and its end presses no square", async () => {
  await enter();
  const from = head();
  const board = page!.host.querySelector("[data-testid=slop-pattern] svg")!;
  const point = (type: string, on: Element, x: number, y: number) =>
    act(async () => {
      on.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          clientX: x,
          clientY: y,
          bubbles: true,
        }),
      );
    });
  await point("pointerdown", board, 100, 100);
  await point("pointermove", board, 104, 160);
  await point("pointerup", board, 104, 160);
  await act(async () => {
    board.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(starts).toEqual([]);
  await vi.waitFor(() => expect(head()).toBe(from + 9));

  // On what is written beside the board a finger scrolls, and steers nothing.
  const slab = page!.host.querySelector(".slop-slab")!;
  await point("pointerdown", slab, 100, 100);
  await point("pointermove", slab, 200, 100);
  await point("pointerup", slab, 200, 100);
  await vi.waitFor(() => expect((head() - from) % 9).toBe(0));
});

it("put away, the board has the arrow keys and the squares are picked", async () => {
  wait = { ...wait, people: [person("mara", { start: 0 }), person("ivo")] };
  await enter();
  await key("ArrowDown");
  await page!.press("Pick a square instead");
  expect(snake()).toBeNull();
  expect(page!.text()).toContain("Pick a square to start on");
  await act(async () => {
    page!.host
      .querySelector("[data-testid=slop-pattern]")!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
  });
  expect(starts).toEqual([1]);
  await ready();
  await vi.waitFor(() => expect(came).toHaveLength(1));
  // The snake that was put away has no say.
  expect(came[0]!.start).toBe(0);
});

it("with less motion there is no snake", async () => {
  still = true;
  await enter();
  expect(snake()).toBeNull();
  expect(page!.text()).toContain("Pick a square to start on");
  expect(page!.find("Play snake")).toBeUndefined();
});

it("INV-6: nothing drawn is a letter or a number", async () => {
  await enter();
  await key("ArrowDown");
  expect(snake()!.textContent).toBe("");
  expect(snake()!.querySelector("text")).toBeNull();
  expect(snake()!.getAttribute("aria-hidden")).toBe("true");
});

it("goes out over one edge and comes in at the other", () => {
  const OPEN = Array.from({ length: 9 }, () => ".........");
  const table = new Table(OPEN, () => 0.99);
  const { head: at, body } = shapeOf({
    level: table.level,
    snake: { ...table.snake, cells: [0, 8, 7], dir: 1 },
    before: [8, 7, 6],
    part: 0.5,
    goes: true,
  });
  // Half off the right side.
  expect(at).toEqual([9 * UNIT, UNIT / 2]);
  expect(body.match(/M/g)).toHaveLength(1);
  const landed = shapeOf({
    level: table.level,
    snake: { ...table.snake, cells: [1, 0, 8], dir: 1 },
    before: [0, 8, 7],
    part: 1,
    goes: true,
  });
  expect(landed.body.match(/M/g)).toHaveLength(2);
});
