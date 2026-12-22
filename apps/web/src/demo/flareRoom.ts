// A live room late in a solve, for the flare lab (`?demo=flare`, FlareLab.tsx): the party TV lab's
// 15 by 15 (partyTvRoom.ts) with a handful of clues still open, six people on it, and you among
// them as Ivo, a solver. The real GameStore is fed the welcome a session would send; `call` feeds
// it a flare notice from someone in the room, as the session would relay one. Fixture only: no
// networking, no real game data.
import type { ClientMessage, Direction } from "@crossy/protocol";
import type { Board as WireBoard, Cell } from "@crossy/protocol";
import { GameStore } from "../store/gameStore";
import type { Puzzle } from "../domain/types";
import { labRoom } from "./partyTvRoom";

export interface FlareRoom {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly selfId: string;
  /** What this page sent, as the session would have received it. */
  readonly sent: readonly ClientMessage[];
  /** A flare from the first person whose name starts with `name`, at the word `tag` ("18A"),
   * on its `at`th square. */
  call(name: string, tag: string, at?: number): void;
  /** A sticker from that person on `cell`. */
  react(name: string, emoji: string, cell: number): void;
  /** A raw flare notice, for the odd case (a stranger, an unplayable square). */
  notice(userId: string, cell: number, direction: Direction): void;
}

/** The clues the salience stills stand on (design/solve/SALIENCE.md): 47 Across names three entries,
 * and 45 Across names the starred ones, about a quarter of the open squares. */
const THREE = [47, "18-, 37- and 64-Across, all told"] as const;
const STARRED = new Set([14, 22, 25, 31, 34, 44, 48, 49, 54, 67, 68]);

function withLinks(puzzle: Puzzle): Puzzle {
  return {
    ...puzzle,
    acrossClues: puzzle.acrossClues.map((clue) => {
      const text =
        clue.number === THREE[0]
          ? THREE[1]
          : STARRED.has(clue.number) && !clue.text?.startsWith("*")
            ? `*${clue.text ?? ""}`
            : null;
      if (text === null) return clue;
      const { runs, ...rest } = clue;
      void runs;
      return { ...rest, text };
    }),
  };
}

/** `links` lays the salience clues over the board and leaves four other people on it; `wide` is the
 * 21 by 21. */
export function flareRoom(open = 14, links = false, wide = false): FlareRoom {
  const lab = labRoom(7, open, [], { wide });
  const puzzle = links ? withLinks(lab.puzzle) : lab.puzzle;
  const away = links ? "u-bart" : null;
  const from = lab.store;
  const self = from.participants.find((p) => p.displayName === "Ivo")!;
  const cells: Cell[] = Array.from(
    { length: puzzle.cols * puzzle.rows },
    (_, cell) => ({ v: from.renderValue(cell), by: from.writerOf(cell) }),
  );
  const board: WireBoard = {
    seq: 1,
    status: "ongoing",
    firstFillAt: from.firstFillAt,
    completedAt: null,
    abandonedAt: null,
    cells,
    checkedWrongCells: [],
    checkCount: 0,
    participants: from.participants.filter((p) => p.userId !== away),
    cursors: [...from.cursors.values()].filter(
      (c) => c.userId !== self.userId && c.userId !== away,
    ),
    recentCommandIds: [],
    stats: null,
  };
  const sent: ClientMessage[] = [];
  const store = new GameStore({ transport: { send: (m) => sent.push(m) } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: self.userId, role: "solver" },
    board,
  });

  const notice = (userId: string, cell: number, direction: Direction) =>
    store.receive({ type: "flare", userId, cell, direction });

  return {
    store,
    puzzle,
    selfId: self.userId,
    sent,
    notice,
    call: (name, tag, at = 0) => callIn(store, puzzle, name, tag, at),
    react: (name, emoji, cell) => {
      const from = store.participants.find((p) =>
        p.displayName.startsWith(name),
      );
      if (from !== undefined)
        store.receive({ type: "reaction", userId: from.userId, emoji, cell });
    },
  };
}

/** A flare from the first member whose name starts with `name`, at the word `tag` ("18A") on its
 * `at`th square, fed to `store` as the session would relay it. The party TV lab uses it too. */
export function callIn(
  store: GameStore,
  puzzle: Puzzle,
  name: string,
  tag: string,
  at = 0,
): void {
  const person = store.participants.find((p) => p.displayName.startsWith(name));
  const m = /^(\d+)([AD])$/.exec(tag);
  if (person === undefined || m === null) return;
  const direction = m[2] === "A" ? "across" : "down";
  const list = direction === "across" ? puzzle.acrossClues : puzzle.downClues;
  const clue = list.find((c) => c.number === Number(m[1]));
  if (clue === undefined) return;
  const cell = clue.cells[Math.min(at, clue.cells.length - 1)]!;
  store.receive({ type: "flare", userId: person.userId, cell, direction });
}
