// The TV through the real store: a welcome snapshot in, the screen's markup out. It holds the two
// things the old projector rail got wrong, end to end: a room of five or more with no live cursor
// names everyone, and a solved room never asks anyone to scan to join.
import { Copy } from "@crossy/copy/web";
import type { Board, Participant } from "@crossy/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { boardById } from "../../domain/boards";
import { GameStore } from "../../store/gameStore";
import { A_HAND, I_HAND } from "../../grid/hands.test-util";
import { handPath } from "../../grid/parts/handPath";
import { PartyTv } from "./PartyTv";
import { tvColor } from "./tvColor";

const board = boardById("mini");
const puzzle = board.puzzle;
const CELLS = puzzle.cols * puzzle.rows;

function person(userId: string, displayName: string): Participant {
  return {
    userId,
    displayName,
    avatarUrl: null,
    color: "#e5484d",
    role: "solver",
    connected: true,
  };
}

const TV = { ...person("tv", "Living room"), role: "host" as const };
const SIX = ["Ada", "Bo", "Cy", "Dee", "Eve", "Fay"].map((n) =>
  person(n.toLowerCase(), n),
);

function tv(
  over: Partial<Board>,
  props: Partial<Parameters<typeof PartyTv>[0]> = {},
): string {
  const store = new GameStore({ transport: { send() {} } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "tv", role: "host" },
    board: {
      seq: 1,
      status: "ongoing",
      firstFillAt: null,
      completedAt: null,
      abandonedAt: null,
      cells: empty(),
      checkedWrongCells: [],
      checkCount: 0,
      checkVote: null,
      participants: [TV, ...SIX],
      cursors: [],
      recentCommandIds: [],
      stats: null,
      ...over,
    },
  });
  return renderToStaticMarkup(
    <PartyTv
      store={store}
      puzzle={puzzle}
      code="K7MPX4QD"
      name="Friday"
      {...props}
    />,
  );
}

type Cells = Board["cells"][number][];
const empty = (): Cells =>
  Array.from({ length: CELLS }, () => ({ v: null, by: null }));

const filled = (by: string): Cells =>
  Array.from({ length: CELLS }, (_, i) =>
    puzzle.blocks.has(i) ? { v: null, by: null } : { v: "A", by },
  );

describe("PartyTv", () => {
  it("names all six people in the strip with no live cursor, mid-solve", () => {
    const cells = empty();
    const open = [...Array(CELLS).keys()].find((i) => !puzzle.blocks.has(i))!;
    cells[open] = { v: "A", by: "ada" };
    const html = tv({ cells, firstFillAt: "2026-12-15T20:00:00Z" });
    expect(html).toContain('data-phase="solving"');
    for (const p of SIX) expect(html).toContain(`>${p.displayName}</span>`);
    expect(html).not.toContain("Living room</span>");
  });

  it("shows the QR and its words in the lobby", () => {
    const html = tv({});
    expect(html).toContain('data-phase="lobby"');
    expect(html).toContain(Copy.party.qr.title);
    expect(html).toContain("K7MP X4QD");
  });

  it("greets the lobby with Front row, never the Scene plate", () => {
    const html = tv({});
    expect(html).toContain('class="tv-front-row"');
    expect(html).toMatch(/front-row-lobby-400[^ ]*\.webp 400w/);
    expect(html).not.toContain("/scene/");
  });

  it("carries one Crosstopher per screen: mid-solve the flat mark, not Front row", () => {
    const cells = empty();
    const open = [...Array(CELLS).keys()].find((i) => !puzzle.blocks.has(i))!;
    cells[open] = { v: "A", by: "ada" };
    const html = tv({ cells, firstFillAt: "2026-12-15T20:00:00Z" });
    expect(html).toContain('class="tv-mark"');
    expect(html).not.toContain("tv-front-row");
  });

  it("says that a full board is wrong beside it, with nothing to press, and gives the words' place to a vote", () => {
    const wrong = {
      cells: filled("ada"),
      firstFillAt: "2026-12-15T20:00:00Z",
      screenOptions: { openClues: true, joinCode: false },
    };
    const html = tv(wrong);
    expect(html).toContain(Copy.check.full.notRight);
    expect(html).toContain('data-mode="roll"');
    expect(html).not.toContain(Copy.check.action);
    const voting = tv({
      ...wrong,
      checkVote: {
        openedSeq: 1,
        by: "ada",
        electorate: ["ada", "bo"],
        approvals: ["ada"],
        rejections: [],
        needed: 2,
        expiresAt: "2099-01-01T00:00:00Z",
      },
    });
    expect(voting).not.toContain(Copy.check.full.notRight);
    expect(voting).toContain("Ada");
  });

  it("never says scan to join once the room is solved", () => {
    const html = tv({
      status: "completed",
      cells: filled("ada"),
      firstFillAt: "2026-12-15T20:00:00Z",
      completedAt: "2026-12-15T20:09:00Z",
      stats: {
        solveTimeSeconds: 540,
        totalEvents: 20,
        participantCount: 6,
        checkCount: 0,
      },
    });
    expect(html).toContain('data-phase="rest"');
    expect(html).not.toContain(Copy.party.qr.title);
    expect(html).not.toContain(Copy.party.qr.hint);
    expect(html).toContain(Copy.completion.solved({ company: "solo" }));
    expect(html).toContain("9:00");
  });

  it("a solved room offers its finished puzzle's share link, as the share popover does, never the invite", () => {
    const done = {
      status: "completed" as const,
      cells: filled("ada"),
      firstFillAt: "2026-12-15T20:00:00Z",
      completedAt: "2026-12-15T20:09:00Z",
      stats: {
        solveTimeSeconds: 540,
        totalEvents: 20,
        participantCount: 6,
        checkCount: 0,
      },
    };
    const html = tv(done, {
      solvedShareLink: () => Promise.resolve("https://crossy.test/s/abc"),
    });
    expect(html).toContain('data-phase="rest"');
    expect(html).toContain(Copy.party.qr.solved.title);
    expect(html).toContain(Copy.party.qr.solved.hint);
    expect(html).toContain(Copy.room.share.solved.qr);
    expect(html).not.toContain(Copy.party.qr.title);
    expect(html).not.toContain("K7MP X4QD");
    // A paired TV cannot mint one (§12b: a seat never reaches a share link): it offers none.
    const seat = tv(done);
    expect(seat).not.toContain(Copy.party.qr.solved.title);
    expect(seat).not.toContain(Copy.party.qr.title);
  });

  const midSolve = (): Partial<Board> => {
    const cells = empty();
    const open = [...Array(CELLS).keys()].find((i) => !puzzle.blocks.has(i))!;
    cells[open] = { v: "A", by: "ada" };
    return { cells, firstFillAt: "2026-12-15T20:00:00Z" };
  };

  it("mid-solve is Roll call: a row for each person present beside the board", () => {
    const html = tv(midSolve());
    expect(html).toContain('data-mode="roll"');
    expect(html).toContain('class="tv-roll"');
    expect(html).not.toContain('class="tv-strip"');
  });

  it("§9b: with the room's open clues on, the TV hands the screen to the clues with an empty square", () => {
    const html = tv({
      ...midSolve(),
      screenOptions: { openClues: true, joinCode: false },
    });
    expect(html).toContain('data-mode="open"');
    const open = [...puzzle.acrossClues, ...puzzle.downClues].length;
    expect(html).toContain(Copy.party.openClues.count({ count: open }));
  });

  it("§9b, INV-6: the open clues are a clue view, each clue's squares holding the room's fill, pencil and check marks as they stand", () => {
    const cells = empty();
    const [a, b, c] = [...Array(CELLS).keys()].filter(
      (i) => !puzzle.blocks.has(i),
    );
    cells[a!] = { v: "Q", by: "ada" };
    cells[b!] = { v: "R", by: "bo", p: true };
    cells[c!] = { v: "Z", by: "cy" };
    const html = tv({
      cells,
      firstFillAt: "2026-12-15T20:00:00Z",
      checkedWrongCells: [c!],
      screenOptions: { openClues: true, joinCode: false },
    });
    const squares = html.match(/class="tv-sq"/g) ?? [];
    const open = [...puzzle.acrossClues, ...puzzle.downClues];
    expect(squares.length).toBe(
      open.reduce((n, clue) => n + clue.cells.length, 0),
    );
    // Each letter in the squares of both its words, as it stands on the board.
    expect(html.match(/<span>Q<\/span>/g)?.length).toBe(2);
    expect(html).toMatch(/data-pencil="true"[^>]*><span>R<\/span>/);
    expect(html).toMatch(/data-wrong="true"[^>]*><span>Z<\/span>/);
  });

  it("D33: the TV's board draws a pencil letter in graphite, as the clue view's squares do", () => {
    const cells = empty();
    const [a, b] = [...Array(CELLS).keys()].filter(
      (i) => !puzzle.blocks.has(i),
    );
    cells[a!] = { v: "Q", by: "ada" };
    cells[b!] = { v: "R", by: "bo", p: true };
    const html = tv({ cells, firstFillAt: "2026-12-15T20:00:00Z" });
    expect(html).toContain('data-mode="roll"');
    const board = html.slice(html.indexOf('class="tv-solve-board"'));
    // One token for both: the board's graphite is the squares' graphite.
    // Each line of a square rides a tspan (design/solve/REBUS.md R20).
    expect(board).toMatch(
      /fill="var\(--letter-pencil\)"[^>]*>(?:<tspan[^>]*>)?R(?:<\/tspan>)?<\/text>/,
    );
    expect(board).toMatch(
      /fill="var\(--letter\)"[^>]*>(?:<tspan[^>]*>)?Q(?:<\/tspan>)?<\/text>/,
    );
  });

  it("D54: a letter written by hand is drawn as it was written, in its writer's colour, on the board and in the clues' squares", () => {
    const cells = empty();
    const [a, b] = [...Array(CELLS).keys()].filter(
      (i) => !puzzle.blocks.has(i),
    );
    cells[a!] = { v: "A", by: "ada", h: A_HAND };
    cells[b!] = { v: "I", by: "bo", p: true, h: I_HAND };
    const at = { cells, firstFillAt: "2026-12-15T20:00:00Z" };
    const [theirs, guess] = [A_HAND, I_HAND].map((text) => handPath(text)!);
    const roll = tv(at);
    const from = roll.indexOf('class="tv-solve-board"');
    const board = roll.slice(from, roll.indexOf("</svg>", from));
    const fill = (html: string, path: string) =>
      [...html.matchAll(/<path[^>]*>/g)]
        .map(([tag]) => tag)
        .filter((tag) => tag.includes(`d="${path}"`))
        .map((tag) => /fill="([^"]*)"/.exec(tag)![1]);
    expect(fill(board, theirs!)).toEqual([tvColor("#e5484d")]);
    expect(fill(board, guess!)).toEqual(["var(--letter-pencil)"]);
    // In the squares of both its words.
    const page = tv({
      ...at,
      screenOptions: { openClues: true, joinCode: false },
    });
    const open = page.slice(page.indexOf('class="tv-open-clues"'));
    expect(fill(open, theirs!)).toEqual(Array(2).fill(tvColor("#e5484d")));
    expect(fill(open, guess!)).toEqual(Array(2).fill("currentColor"));
    expect(open).not.toMatch(/<span>[AI]<\/span>/);
  });

  it("D54: on the finished board a hand is ink, over its writer's colour", () => {
    const cells = filled("ada").map((cell) =>
      cell.v === null ? cell : { ...cell, h: A_HAND },
    );
    const html = tv({ status: "completed", cells });
    const hands = html.match(/data-hand="[^>]*/g) ?? [];
    expect(hands).toHaveLength(cells.filter((cell) => cell.v !== null).length);
    for (const hand of hands) expect(hand).toContain('fill="var(--letter)"');
  });

  it("§9b: with the join code on, the roll seats the QR with the room's code from the board", () => {
    const html = tv({
      ...midSolve(),
      screenOptions: {
        openClues: false,
        joinCode: true,
        inviteCode: "QX7RM2KD",
      },
    });
    expect(html).toContain("tv-roll-seat");
    expect(html).toContain(Copy.party.qr.title);
    expect(html).toContain("QX7R M2KD");
    // Off, no seat and no code.
    const off = tv(midSolve());
    expect(off).not.toContain("tv-roll-seat");
    expect(off).not.toContain(Copy.party.qr.title);
  });

  it("§9b: the lobby keeps its own corner QR, and a finished room shows no join code whatever it is told", () => {
    const lobby = tv({
      screenOptions: {
        openClues: true,
        joinCode: true,
        inviteCode: "QX7RM2KD",
      },
    });
    expect(lobby).toContain('data-phase="lobby"');
    expect(lobby).not.toContain("tv-roll-seat");
    expect(lobby).not.toContain("tv-open-layer");
    const done = tv({
      status: "completed",
      cells: filled("ada"),
      firstFillAt: "2026-12-15T20:00:00Z",
      completedAt: "2026-12-15T20:09:00Z",
      stats: {
        solveTimeSeconds: 540,
        totalEvents: 20,
        participantCount: 6,
        checkCount: 0,
      },
      screenOptions: {
        openClues: true,
        joinCode: true,
        inviteCode: "QX7RM2KD",
      },
    });
    expect(done).not.toContain(Copy.party.qr.title);
    expect(done).not.toContain("QX7R M2KD");
  });

  it("§12b: a paired TV's controls take the room off it, never Leave party mode, in one row and no corner words", () => {
    const paired = tv({}, { onLeaveTv: () => Promise.resolve(true) });
    expect(paired).toContain(Copy.party.disconnect.button);
    expect(paired).not.toContain(Copy.party.leave);
    const member = tv({}, { onExit: () => {} });
    expect(member).toContain(Copy.party.leave);
    expect(member).not.toContain(Copy.party.disconnect.button);
    for (const html of [paired, member]) {
      expect(html).toContain(`aria-label="${Copy.party.controls.name}"`);
      expect(html).toContain(Copy.party.controls.hint);
      expect(html).not.toContain("tv-leave");
      expect(html).not.toContain("tv-sound");
    }
  });
});

describe("what everyone was like, under the names (PERSONALITIES.md)", () => {
  const solved = {
    cells: filled("ada"),
    status: "completed" as const,
    completedAt: "2026-12-15T20:09:00Z",
    firstFillAt: "2026-12-15T20:00:00Z",
  };
  const said = (userId: string, kind: string) => ({
    userId,
    name: { key: `${kind}.name`, args: {} },
    line: {
      key: `${kind}.line`,
      args: { count: { count: 41 }, amount: { numeral: 41 } },
    },
  });
  const people = [said("bo", "scribbler"), said("ada", "workhorse")];

  it("says one line, each under their name, with no number, in a room opened finished", () => {
    const html = tv(solved, { personalities: people });
    expect(html).toContain(
      `>Ada</span><span class="tv-was">${Copy.personality.workhorse.name}</span>`,
    );
    // Bo placed a square first that Ada typed over since: Bo is named all the same.
    expect(html).toContain(
      `>Bo</span><span class="tv-was">${Copy.personality.scribbler.name}</span>`,
    );
    expect(html.replace(/<[^>]+>/g, " ")).not.toContain("41");
  });

  it("a room with none, and one still being solved, has no such line", () => {
    expect(tv(solved)).not.toContain("tv-was");
    expect(tv({}, { personalities: people })).not.toContain("tv-was");
  });
});
