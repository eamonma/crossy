import { levelFaults } from "@crossy/protocol";
import type { Got } from "@crossy/protocol";
import { beforeAll, describe, expect, it } from "vitest";
import { chooseClues, turnJobs } from "./choose";
import { maskOf } from "./grids";
import { planJobs } from "./jobs";
import { testBoard } from "./testBoard";
import type { Board, Choice } from "./work";

let board: Board;
beforeAll(async () => {
  board = await testBoard();
});
const offer = (
  id: string,
  rank: number,
  got: Got,
  more: Partial<Choice> = {},
): Choice => ({
  key: `${id}.${rank}`,
  id,
  text: `Words${id} number${rank}${id}`,
  rank,
  faults: [],
  doubts: 0,
  got,
  ...more,
});
const all = (gots: readonly Got[]): Choice[] =>
  board.entries.flatMap((e) => gots.map((got, rank) => offer(e.id, rank, got)));

const facts = () => ({ board, size: 9 as const, jobs: {}, seed: 1 });
const ofLevel = (
  picked: Readonly<Record<string, string>>,
  choices: readonly Choice[],
) => {
  const got = new Map(
    board.entries.map((e) => [
      e.id,
      choices.find((c) => c.key === picked[e.id])!.got!,
    ]),
  );
  return levelFaults({ mask: maskOf(board.rows), got, names: new Set() }, 9);
};

describe("choosing one clue for each entry", () => {
  for (const level of ["easy", "medium", "hard"] as const)
    it(`${level}: comes to that level whenever the choices can`, () => {
      const choices = all(["once", "letters", "hard"]);
      const { picked, faults } = chooseClues({ ...facts(), level, choices });
      expect(faults[level]).toEqual([]);
      expect(ofLevel(picked, choices)[level]).toEqual([]);
    });
  it("hard is reached and not only allowed: a board of clues that all come at once is not hard", () => {
    const choices = all(["once", "once"]);
    expect(
      chooseClues({ ...facts(), level: "hard", choices }).faults.hard,
    ).toContain("tooFewHard");
  });
  it("never takes a clue with something wrong with it, even to reach the level", () => {
    const choices = board.entries.flatMap((e) => [
      offer(e.id, 0, "once", { faults: ["wrong"] }),
      offer(e.id, 1, "letters"),
    ]);
    const { picked, faults } = chooseClues({
      ...facts(),
      level: "easy",
      choices,
    });
    for (const e of board.entries) expect(picked[e.id]).toBe(`${e.id}.1`);
    expect(faults.easy).toContain("tooFewAtOnce");
  });
  it("says which entries have no clue left", () => {
    const [first, ...rest] = board.entries;
    const choices = [
      offer(first!.id, 0, "once", { faults: ["mean"] }),
      ...rest.map((e) => offer(e.id, 0, "once")),
    ];
    const chosen = chooseClues({ ...facts(), level: "easy", choices });
    expect(chosen.without).toEqual([first!.id]);
  });
  it("takes the writer's first choice when nothing is against it", () => {
    const { picked } = chooseClues({
      ...facts(),
      level: "easy",
      choices: all(["once", "once"]),
    });
    for (const e of board.entries) expect(picked[e.id]).toBe(`${e.id}.0`);
  });
  it("a theme clue its writer liked best is kept, and an ordinary clue gives way to it", async () => {
    const theme = board.entries.find((e) => e.theme)!;
    const other = board.entries.find((e) => !e.theme)!;
    const choices = [
      offer(theme.id, 0, "once", { text: "The partner that never left" }),
      offer(theme.id, 1, "letters", { text: "Lonely one" }),
      offer(other.id, 0, "once", { text: "Mama's partner" }),
      offer(other.id, 1, "once", { text: "Father" }),
      ...board.entries
        .filter((e) => e !== theme && e !== other)
        .map((e) => offer(e.id, 0, "once")),
    ];
    const jobs = { [theme.id]: "JOKE", [other.id]: "WAY IN" } as const;
    const { picked } = chooseClues({
      ...facts(),
      jobs,
      level: "easy",
      choices,
    });
    expect(picked[theme.id]).toBe(`${theme.id}.0`);
    expect(picked[other.id]).toBe(`${other.id}.1`);
  });
  it("does not print the same main word in two clues when it can help it", () => {
    const [a, b, ...rest] = board.entries;
    const choices = [
      offer(a!.id, 0, "once", { text: "Farmer's delight" }),
      offer(b!.id, 0, "once", { text: "Farmer's friend" }),
      offer(b!.id, 1, "once", { text: "Something else" }),
      ...rest.map((e) => offer(e.id, 0, "once")),
    ];
    expect(
      chooseClues({ ...facts(), level: "easy", choices }).picked[b!.id],
    ).toBe(`${b!.id}.1`);
  });
});

describe("when no choice is of the level", () => {
  const turned = (level: "easy" | "medium" | "hard", gots: readonly Got[]) => {
    const jobs = planJobs(board, 9, level, 1);
    const choices = all(gots);
    const chosen = chooseClues({ ...facts(), jobs, level, choices });
    return {
      jobs,
      turn: turnJobs({ board, size: 9, level, jobs, choices, ...chosen }),
    };
  };
  it("too hard: the worst hard clues become ways in", () => {
    const { turn } = turned("easy", ["hard"]);
    expect(turn.size).toBeGreaterThan(20);
    expect([...turn.values()].every((job) => job === "WAY IN")).toBe(true);
  });
  it("too easy for Medium: ways in become stretches, and only as many as it takes", () => {
    const { turn } = turned("medium", ["once"]);
    expect([...turn.values()].every((job) => job === "STRETCH")).toBe(true);
    expect(turn.size).toBeGreaterThanOrEqual(11);
    expect(turn.size).toBeLessThan(22);
  });
  it("too easy for Hard: what is written again grows round the clues that did come out hard", () => {
    // Two that cross came out hard, and neither was planned to be.
    const a = board.entries.find((e) => e.letters === "TONI")!;
    const b = board.entries.find((e) => e.id === a.crosses[1])!;
    const choices = board.entries.map((e) =>
      offer(e.id, 0, e === a || e === b ? "hard" : "once"),
    );
    const jobs = planJobs(board, 9, "hard", 1);
    const chosen = chooseClues({ ...facts(), jobs, level: "hard", choices });
    const turn = turnJobs({
      board,
      size: 9,
      level: "hard",
      jobs,
      choices,
      ...chosen,
    });
    const near = [...turn.keys()].filter((id) =>
      [...a.crosses, ...b.crosses].includes(id),
    );
    expect(near.length).toBeGreaterThanOrEqual(2);
    expect(turn.has(a.id)).toBe(false);
    expect([...turn.values()]).toContain("TOUGH");
  });
  it("too easy for Hard: the entries planned to be tough are asked for again", () => {
    const { jobs, turn } = turned("hard", ["once"]);
    const tough = Object.keys(jobs).filter((id) => jobs[id] === "TOUGH");
    const again = tough.filter((id) => turn.get(id) === "TOUGH");
    expect(again.length).toBeGreaterThanOrEqual(4);
    expect([...turn.values()].every((job) => job === "TOUGH")).toBe(true);
  });
});
