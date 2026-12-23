import { expect, it, vi } from "vitest";
import { DOWN, RIGHT } from "./snake";
import { paceFor, Table } from "./table";

const OPEN = Array.from({ length: 9 }, () => ".........");
const WALLED = [...OPEN.slice(0, 8), "########."];
const table = (mask = OPEN) => new Table(mask, () => 0.999);

it("goes 5 squares a second on 9 by 9, and 6 on 15 by 15", () => {
  expect([paceFor(9), paceFor(15)]).toEqual([5, 6]);
  const game = table();
  game.steer(RIGHT);
  const [from] = game.snake.cells;
  // The first key is answered at once, and the rest is time.
  game.advance(1.001);
  expect((game.snake.cells[0]! - from! + 9) % 9).toBe(6);
});

it("nothing moves until the first key, however long that takes", () => {
  const game = table();
  const was = game.snake;
  game.advance(60);
  expect(game.snake).toBe(was);
  expect(game.goes).toBe(false);
  expect(game.freeze()).toBeNull();
});

it("a square can be pressed until the first move, and no black one", () => {
  const game = table(WALLED);
  expect(game.press(20)).toBe(true);
  expect(game.snake.cells[0]).toBe(20);
  expect(game.press(8 * 9)).toBe(false);
  game.steer(DOWN);
  game.advance(0.01);
  expect(game.press(3)).toBe(false);
  expect(game.snake.cells[0]).toBe(29);
});

it("stops when the puzzle is ready, on the square its head is on", () => {
  const game = table();
  game.steer(DOWN);
  game.advance(0.3);
  const start = game.freeze();
  expect(start).toBe(game.snake.cells[0]);
  game.steer(RIGHT);
  game.advance(5);
  expect(game.snake.cells[0]).toBe(start);
});

it("tells the page when something it shows has changed, and not on every square", () => {
  const game = table();
  const heard = vi.fn();
  game.subscribe(heard);
  game.steer(DOWN);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(game.getSnapshot().moved).toBe(true);
  game.advance(0.9);
  expect(heard).toHaveBeenCalledTimes(1);
});
