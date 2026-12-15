// The board's command menu rows: Go to clue searches every clue by reference or words and
// jumps through the clue list's own handler; Go to a person offers exactly the teammates the
// roster's Go to can reach (canJump), never self.
import { describe, expect, it, vi } from "vitest";
import { boardCommands } from "./boardCommands";
import type { BoardCommandInput } from "./boardCommands";
import type { Clue } from "../domain/types";
import type { SolverEntry } from "./roster";
import type { Command, CommandPage } from "../commands/types";

const across: Clue[] = [
  { number: 1, direction: "across", cells: [0, 1], text: "Opposite of west" },
  { number: 14, direction: "across", cells: [2, 3], text: "River in Paris" },
];
const down: Clue[] = [
  { number: 14, direction: "down", cells: [2, 7], text: "Bread unit" },
];

function solver(userId: string, extra: Partial<SolverEntry> = {}): SolverEntry {
  return {
    userId,
    name: userId,
    initial: userId.slice(0, 1),
    avatarUrl: null,
    color: "#000",
    self: false,
    clue: null,
    at: { cell: 2, direction: "across" },
    ...extra,
  };
}

function input(overrides: Partial<BoardCommandInput> = {}): BoardCommandInput {
  return {
    heading: "Sunday",
    across,
    down,
    solvers: [solver("me", { self: true, at: null }), solver("ada")],
    boardShown: true,
    onClue: () => {},
    onPerson: () => {},
    ...overrides,
  };
}

function page(commands: Command[], id: string): CommandPage {
  const found = commands.find((c) => c.id === id);
  if (found?.page === undefined) throw new Error(`no page on ${id}`);
  return found.page;
}

describe("Go to clue", () => {
  it("lists every clue and finds 14a, 14 across and words through its own search", () => {
    const clues = page(boardCommands(input()), "board.goToClue");
    expect(clues.items.map((i) => i.id)).toEqual([
      "across-1",
      "across-14",
      "down-14",
    ]);
    const hits = (search: string): string[] =>
      clues.items
        .filter((i) => clues.filter!(i.id, search) > 0)
        .map((i) => i.id);
    expect(hits("14a")).toEqual(["across-14"]);
    expect(hits("14 across")).toEqual(["across-14"]);
    expect(hits("14")).toEqual(["across-14", "down-14"]);
    expect(hits("bread")).toEqual(["down-14"]);
  });

  it("jumps through the clue list's handler", () => {
    const onClue = vi.fn();
    const clues = page(boardCommands(input({ onClue })), "board.goToClue");
    clues.items[1]!.run();
    expect(onClue).toHaveBeenCalledWith(across[1]);
  });

  it("is gone while the board is not on screen", () => {
    const go = boardCommands(input({ boardShown: false })).find(
      (c) => c.id === "board.goToClue",
    );
    expect(go?.when).toBe(false);
  });
});

describe("Go to a person", () => {
  it("offers teammates with a live cursor, never self", () => {
    const people = page(
      boardCommands(
        input({
          solvers: [
            solver("me", { self: true, at: null }),
            solver("ada"),
            solver("bo", { at: null }),
          ],
        }),
      ),
      "board.goToPerson",
    );
    expect(people.items.map((i) => i.id)).toEqual(["ada"]);
  });

  it("is gone when nobody can be reached", () => {
    const go = boardCommands(
      input({ solvers: [solver("me", { self: true, at: null })] }),
    ).find((c) => c.id === "board.goToPerson");
    expect(go?.when).toBe(false);
  });

  it("goes through the roster's Go to handler", () => {
    const onPerson = vi.fn();
    const people = page(boardCommands(input({ onPerson })), "board.goToPerson");
    people.items[0]!.run();
    expect(onPerson).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "ada" }),
    );
  });
});
