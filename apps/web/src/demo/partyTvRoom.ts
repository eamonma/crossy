// A room mid-solve for the party TV lab (`?demo=party-tv`, PartyTvLab.tsx): the endgame lab's 15 by
// 15 (the "five" fixture) with clue prose laid over it and some long downs, six people, a long
// name, and two people on the longest clue. A small driver feeds the real GameStore the frames a
// session would send (cursors and letters), so the TV reacts to a live room. Fixture only: no
// networking, no real game data.
//
// Two variants for the open clues' squares: `marks` pencils some standing letters (D33) and has
// a room check flag a few wrong ones, with Mara typing in pencil; `wide` sets the room on the 21
// by 21 ("big") with its top row opened into one 21-letter answer, the widest a row can be.
import { HARD_NAMES } from "./hardNames";
import type { Board as WireBoard, Cell, Direction } from "@crossy/protocol";
import { GameStore } from "../store/gameStore";
import { computeLayout } from "../domain/layout";
import type { Clue, Puzzle } from "../domain/types";
import { endgameFixture } from "./endgameFixtures";
import { withProse } from "./endgameProse";

export const LAB_SELF = "tv-lab-seat";
export const LAB_CODE = "QX7RM2KD";
export const LAB_NAME = "Friday five";

/** Long downs, so the worst case is not only an across. */
const LONG_DOWNS: Record<number, string> = {
  2: "Where a 1960s Panton chair, molded from a single piece of plastic, might sit in a room full of orange shag",
  6: "See 35-Across",
  9: "Opening words of a toast at a party that has gone on a little too long",
};

/** The wide variant's top row, one answer across all 21 squares, and its clue. */
const WIDE_ANSWER = "MIDCENTURYMODERNHOUSE";
const WIDE_CLUE =
  "Glass walls, a flat roof, an Eames lounge chair by the window and a Panton chair in every colour";

export interface LabOptions {
  /** Pencil letters, a room check's wrong marks, and Mara typing in pencil. */
  readonly marks?: boolean;
  /** The 21 by 21, its top row one 21-letter answer. */
  readonly wide?: boolean;
  /** Rebus squares of every length on the ladder among the standing letters (REBUS.md R29). */
  readonly rebus?: boolean;
  /** Everyone's name from hardNames.ts. */
  readonly hardNames?: boolean;
  /** Nobody has typed yet. */
  readonly lobby?: boolean;
}

interface Person {
  readonly userId: string;
  readonly name: string;
  readonly color: string;
}

export interface LabRoom {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  /** Light the people who are at it: each moves within their word, as a phone would. */
  warm(): void;
  /** One step of the room: someone writes a letter or moves to a new word. */
  step(): void;
  /** Clues with an empty square. */
  openCount(): number;
  /** A reaction from the person whose first name starts `name`: on their own square, or with
   * `done` on a filled square both of whose words are full (no open clue holds it). */
  react(name: string, emoji: string, at?: "own" | "done"): void;
}

function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The room. `openTarget`: build the board with exactly that many clues left open (the lab's 60,
 * 25 and 8); without it, the fixture's first 45% of keystrokes, as they stood.
 */
export function labRoom(
  seed = 7,
  openTarget?: number,
  /** First names of awake people who stop after warming up: their glow fades a minute later. */
  stops: readonly string[] = [],
  opts: LabOptions = {},
): LabRoom {
  const wide = opts.wide === true;
  const f = endgameFixture(wide ? "big" : "five");
  const answer = new Map(f.letters);
  let base = f.puzzle;
  if (wide) {
    // Open the top row into one answer: its blocks go, the layout renumbers, the downs stay noise.
    const blocks = new Set([...base.blocks].filter((c) => c >= base.cols));
    const layout = computeLayout(base.cols, base.rows, blocks);
    base = { ...base, blocks, ...layout };
    [...WIDE_ANSWER].forEach((ch, i) => answer.set(i, ch));
  }
  const prose = withProse(base);
  const puzzle: Puzzle = {
    ...prose,
    acrossClues: prose.acrossClues.map((c) => {
      if (!wide || c.cells.length !== base.cols) return c;
      const { runs, ...rest } = c;
      void runs;
      return { ...rest, text: WIDE_CLUE };
    }),
    downClues: prose.downClues.map((c) => {
      const text = wide ? undefined : LONG_DOWNS[c.number];
      if (text === undefined) return c;
      const { runs, ...rest } = c;
      void runs;
      return { ...rest, text };
    }),
  };
  const people: Person[] = [
    ...f.members.slice(0, 3).map((m) => ({
      userId: m.userId,
      name: m.name,
      color: m.color,
    })),
    {
      userId: "u-bart",
      name: "Bartholomew Featherstonehaugh-Cholmondly",
      // A roster slot the five do not use, borrowed from the eight-person room.
      color: (endgameFixture("seven").members[6] as { color: string }).color,
    },
    ...f.members.slice(3).map((m) => ({
      userId: m.userId,
      name: m.name,
      color: m.color,
    })),
  ];
  const byName = (n: string) =>
    people.find((p) => p.name.startsWith(n)) as Person;

  const letters = new Map<number, { v: string; by: string }>();
  const events = f.keystrokes.events;
  for (const ev of events.slice(0, Math.floor(events.length * 0.45))) {
    if (ev.value === null) letters.delete(ev.cell);
    else letters.set(ev.cell, { v: ev.value, by: ev.userId });
  }

  const allClues = [...puzzle.acrossClues, ...puzzle.downClues];
  const clue = (n: number, d: Direction) =>
    (d === "across" ? puzzle.acrossClues : puzzle.downClues).find(
      (c) => c.number === n,
    ) as Clue;
  const open = (c: Clue, keep: number) => {
    for (const cell of c.cells.slice(keep)) letters.delete(cell);
  };
  const isOpen = (c: Clue) => c.cells.some((x) => !letters.has(x));
  const rand = mulberry(seed);

  // The longest clues first, so every count keeps the worst cases on screen.
  const wanted = wide
    ? [...allClues].sort((a, b) => b.cells.length - a.cells.length).slice(0, 5)
    : [
        clue(18, "across"),
        clue(2, "down"),
        clue(43, "across"),
        clue(9, "down"),
        clue(64, "across"),
      ];
  if (openTarget !== undefined) {
    // A full board, credited to the fixture's writers, then opened clue by clue to the count.
    const owner = new Map<number, string>();
    for (const ev of events) if (ev.first) owner.set(ev.cell, ev.userId);
    letters.clear();
    let i = 0;
    for (const [cell, v] of answer) {
      letters.set(cell, {
        v,
        by: owner.get(cell) ?? (people[i % people.length] as Person).userId,
      });
      i += 1;
    }
    const target = Math.max(1, Math.min(allClues.length, openTarget));
    const count = () => allClues.filter(isOpen).length;
    // Opening one square opens its across and its down: pick the square that opens fewest.
    const openOne = (c: Clue): boolean => {
      const need = target - count();
      let best: number | null = null;
      let bestDelta = 3;
      for (const cell of c.cells) {
        if (!letters.has(cell)) continue;
        const delta = allClues.filter(
          (k) => k.cells.includes(cell) && !isOpen(k),
        ).length;
        if (delta >= 1 && delta <= need && delta < bestDelta) {
          best = cell;
          bestDelta = delta;
        }
      }
      if (best === null) return false;
      letters.delete(best);
      return true;
    };
    for (const c of wanted) if (count() < target && !isOpen(c)) openOne(c);
    for (let guard = 0; count() < target && guard < 2000; guard += 1) {
      const pool = allClues.filter((c) => !isOpen(c));
      const c = pool[Math.floor(rand() * pool.length)];
      if (c !== undefined) openOne(c);
    }
    // An open clue usually has more than one square to go: clear the ones that open nothing new.
    for (const c of allClues.filter(isOpen))
      for (const cell of c.cells)
        if (
          letters.has(cell) &&
          rand() < 0.45 &&
          allClues.every((k) => !k.cells.includes(cell) || isOpen(k))
        )
          letters.delete(cell);
  }

  // Where everyone starts: two people on the longest clue (18 Across), the long name among them.
  const openList =
    openTarget === undefined
      ? wanted
      : [
          ...wanted.filter(isOpen),
          ...allClues.filter((c) => isOpen(c) && !wanted.includes(c)),
        ];
  const at = (i: number) => openList[i % openList.length] as Clue;
  const starts: [Person, Clue][] = [
    [byName("Bartholomew"), at(0)],
    [byName("Sena"), at(0)],
    [byName("Mara"), at(1)],
    [byName("Ivo"), at(2)],
    [byName("Dario"), at(3)],
    [byName("Lux"), at(4)],
  ];
  if (openTarget === undefined)
    for (const [, c] of starts) open(c, Math.min(3, c.cells.length - 2));

  // The marks: among the letters standing in open clues, some pencilled and a few a check flagged,
  // each of those turned to a wrong letter.
  const pencil = new Set<number>();
  const wrong = new Set<number>();
  if (opts.marks === true) {
    const standing = [
      ...new Set(allClues.filter(isOpen).flatMap((c) => c.cells)),
    ].filter((cell) => letters.has(cell));
    standing.forEach((cell, i) => {
      if (i % 4 === 1) pencil.add(cell);
      else if (i % 7 === 3) wrong.add(cell);
    });
    for (const cell of wrong) {
      const l = letters.get(cell) as { v: string; by: string };
      const v = String.fromCharCode(((l.v.charCodeAt(0) - 65 + 7) % 26) + 65);
      letters.set(cell, { v, by: l.by });
    }
  }

  // The rebus variant: standing letters in open clues turned to rebus squares, two to ten letters.
  if (opts.rebus === true) {
    const values = ["ON", "HEART", "BLACKBERRY", "STAR", "TEN"];
    const standing = [
      ...new Set(allClues.filter(isOpen).flatMap((c) => c.cells)),
    ].filter((cell) => letters.has(cell));
    standing.forEach((cell, i) => {
      if (i % 5 !== 2) return;
      const l = letters.get(cell) as { v: string; by: string };
      letters.set(cell, {
        v: values[((i / 5) % values.length) | 0]!,
        by: l.by,
      });
    });
  }

  if (opts.lobby === true) letters.clear();

  const now = Date.now();
  const cells: Cell[] = Array.from(
    { length: puzzle.cols * puzzle.rows },
    (_, cell) => {
      const l = letters.get(cell);
      if (l === undefined) return { v: null, by: null };
      return pencil.has(cell)
        ? { v: l.v, by: l.by, p: true }
        : { v: l.v, by: l.by };
    },
  );
  const firstEmpty = (c: Clue): number =>
    c.cells.find((cell) => !letters.has(cell)) ?? (c.cells[0] as number);

  const cursorOf = new Map<string, { cell: number; clue: Clue }>();
  for (const [p, c] of starts)
    cursorOf.set(p.userId, { cell: firstEmpty(c), clue: c });

  const board: WireBoard = {
    seq: 1,
    status: "ongoing",
    firstFillAt:
      opts.lobby === true
        ? null
        : new Date(now - (23 * 60 + 41) * 1000).toISOString(),
    completedAt: null,
    abandonedAt: null,
    cells,
    checkedWrongCells: [...wrong],
    checkCount: wrong.size > 0 ? 1 : 0,
    participants: people.map((p, i) => ({
      userId: p.userId,
      displayName:
        (opts.hardNames === true ? HARD_NAMES[i] : undefined) ?? p.name,
      avatarUrl: null,
      color: p.color,
      role: i === 0 ? ("host" as const) : ("solver" as const),
      connected: true,
    })),
    cursors: [...cursorOf].map(([userId, c]) => ({
      userId,
      cell: c.cell,
      direction: c.clue.direction,
    })),
    recentCommandIds: [],
    stats: null,
  };
  const store = new GameStore({ transport: { send() {} } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: LAB_SELF, role: "solver" },
    board,
  });

  let seq = 1;
  let turn = 0;
  const isFull = (c: Clue) => c.cells.every((cell) => letters.has(cell));

  function moveTo(p: Person, c: Clue, cell = firstEmpty(c)): void {
    cursorOf.set(p.userId, { cell, clue: c });
    store.receive({
      type: "cursor",
      userId: p.userId,
      cell,
      direction: c.direction,
    });
  }

  function nextWord(from: Clue): Clue | null {
    const pool0 = allClues.filter((c) => !isFull(c) && c !== from);
    if (pool0.length === 0) return null;
    // Prefer a crossing word, as people do.
    const crossing = pool0.filter((c) =>
      c.cells.some((x) => from.cells.includes(x)),
    );
    const pool = crossing.length > 0 && rand() < 0.7 ? crossing : pool0;
    return pool[Math.floor(rand() * pool.length)] as Clue;
  }

  const awake = ["Bartholomew", "Sena", "Mara", "Ivo"];
  const typing = awake.filter((n) => !stops.includes(n));
  let doneTurn = 0;

  return {
    store,
    puzzle,
    openCount: () => allClues.filter(isOpen).length,
    react(name, emoji, where = "own") {
      const p = byName(name);
      let cell = cursorOf.get(p.userId)?.cell;
      if (where === "done") {
        const done = [...letters.keys()]
          .filter((x) =>
            allClues.every((c) => !c.cells.includes(x) || isFull(c)),
          )
          .sort((a, b) => a - b);
        // Spread across the board, a different square each call.
        cell = done[Math.floor(done.length * ((0.3 + doneTurn * 0.17) % 1))];
        doneTurn += 1;
      }
      if (cell === undefined) return;
      store.receive({ type: "reaction", userId: p.userId, emoji, cell });
    },
    warm() {
      // Each awake person moves one square within their word: a moment of theirs, word unchanged.
      for (const name of awake) {
        const p = byName(name);
        const here = cursorOf.get(p.userId);
        if (here === undefined) continue;
        const other = here.clue.cells.find((cell) => cell !== here.cell);
        if (other !== undefined) moveTo(p, here.clue, other);
      }
    },
    step() {
      // Turns go round the awake people, with a little chance so the order is not a metronome.
      if (typing.length === 0) return;
      turn = (turn + 1 + (rand() < 0.3 ? 1 : 0)) % typing.length;
      const p = byName(typing[turn] as string);
      const here = cursorOf.get(p.userId);
      if (here === undefined) return;
      // Sena stays on Bartholomew's word while it is open: two people on one word, held.
      const bart = cursorOf.get(byName("Bartholomew").userId);
      if (
        p.name === "Sena" &&
        bart !== undefined &&
        !isFull(bart.clue) &&
        here.clue !== bart.clue
      ) {
        moveTo(p, bart.clue);
        return;
      }
      if (isFull(here.clue)) {
        const next = nextWord(here.clue);
        if (next !== null) moveTo(p, next);
        return;
      }
      const cell = firstEmpty(here.clue);
      const v = answer.get(cell) ?? "A";
      letters.set(cell, { v, by: p.userId });
      seq += 1;
      store.receive({
        type: "cellSet",
        seq,
        cell,
        value: v,
        by: p.userId,
        commandId: `lab-${seq}`,
        at: new Date().toISOString(),
        ...(opts.marks === true && p.name === "Mara"
          ? { pencil: true as const }
          : {}),
      });
      const after = here.clue.cells.find((x) => !letters.has(x));
      moveTo(p, here.clue, after ?? cell);
    },
  };
}
