// PROTOTYPE (tv-layouts): throwaway, deleted when the owner picks. Imported by nothing in
// production; mounted only behind `?demo=tv-layouts` in a dev build.
//
// The room the layouts are judged on: the endgame lab's 15 by 15 (MOSAIC_15) with clue prose laid
// over it, six people, a long name, two people on the longest clue, and a solve in progress. A
// small driver feeds the real GameStore the frames a session would send (cursors and letters), so
// every layout reacts to a live room. Fixture only: no networking, no real game data.
import type { Board as WireBoard, Cell, Direction } from "@crossy/protocol";
import { GameStore } from "../../store/gameStore";
import type { Clue, Puzzle } from "../../domain/types";
import { endgameFixture } from "../../demo/endgameFixtures";
import { withProse } from "../../demo/endgameProse";

export const TV_SELF = "tv-proto";
export const ROOM_CODE = "QX7RM2KD";
export const ROOM_NAME = "Friday five";

/** Long downs, so the worst case is not only an across. */
const LONG_DOWNS: Record<number, string> = {
  2: "Where a 1960s Panton chair, molded from a single piece of plastic, might sit in a room full of orange shag",
  6: "See 35-Across",
  9: "Opening words of a toast at a party that has gone on a little too long",
};

export interface RoomPerson {
  readonly userId: string;
  readonly name: string;
  readonly color: string;
}

export interface ProtoRoom {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly people: readonly RoomPerson[];
  /** When each person last moved or wrote (ms). */
  recency(): ReadonlyMap<string, number>;
  /** One step of the room: someone writes a letter or moves to a new word. */
  step(): void;
  /** Share of squares filled, 0 to 1. */
  filled(): number;
  /** Clues with an empty square. */
  openCount(): number;
  /** Steps until someone writes a letter: the room picks up again. */
  resume(): void;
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

/** `open`: build the board with exactly that many clues left open (round 2's slider); without
 * it, the round 1 board (the fixture's first 45% of keystrokes). */
export function protoRoom(seed = 7, openTarget?: number): ProtoRoom {
  const f = endgameFixture("five");
  const prose = withProse(f.puzzle);
  const puzzle: Puzzle = {
    ...prose,
    downClues: prose.downClues.map((c) => {
      const text = LONG_DOWNS[c.number];
      return text === undefined ? c : { ...c, text };
    }),
  };
  const answer = f.letters;
  const people: RoomPerson[] = [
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
    people.find((p) => p.name.startsWith(n)) as RoomPerson;

  // The board part way through: the first 45% of the fixture's own keystrokes, as they stood.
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
  const wanted = [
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
        by: owner.get(cell) ?? (people[i % people.length] as RoomPerson).userId,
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
  const starts: [RoomPerson, Clue][] = [
    [byName("Bartholomew"), at(0)],
    [byName("Sena"), at(0)],
    [byName("Mara"), at(1)],
    [byName("Ivo"), at(2)],
    [byName("Dario"), at(3)],
    [byName("Lux"), at(4)],
  ];
  if (openTarget === undefined)
    for (const [, c] of starts) open(c, Math.min(3, c.cells.length - 2));

  const now = Date.now();
  const cells: Cell[] = Array.from(
    { length: puzzle.cols * puzzle.rows },
    (_, cell) => {
      const l = letters.get(cell);
      return l === undefined ? { v: null, by: null } : { v: l.v, by: l.by };
    },
  );
  const firstEmpty = (c: Clue): number =>
    c.cells.find((cell) => !letters.has(cell)) ?? (c.cells[0] as number);

  const cursorOf = new Map<string, { cell: number; clue: Clue }>();
  for (const [p, c] of starts)
    cursorOf.set(p.userId, { cell: firstEmpty(c), clue: c });
  // Sena sits one square on from Bartholomew, in the same word.
  const sena = cursorOf.get(byName("Sena").userId)!;
  sena.cell = sena.clue.cells[sena.clue.cells.length - 1] as number;

  const board: WireBoard = {
    seq: 1,
    status: "ongoing",
    firstFillAt: new Date(now - (23 * 60 + 41) * 1000).toISOString(),
    completedAt: null,
    abandonedAt: null,
    cells,
    checkedWrongCells: [],
    checkCount: 0,
    participants: people.map((p, i) => ({
      userId: p.userId,
      displayName: p.name,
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
    self: { userId: TV_SELF, role: "solver" },
    board,
  });

  // Recency as the room stands: the order the starts are listed, newest first. Dario last moved
  // a minute and a half ago and Lux four minutes ago: both still hold a cursor, so today's rule
  // keeps them lit; the activity rule lets them rest.
  const recency = new Map<string, number>();
  starts.forEach(([p], i) => recency.set(p.userId, now - i * 4000));
  recency.set(byName("Dario").userId, now - 90_000);
  recency.set(byName("Lux").userId, now - 240_000);

  let seq = 1;
  let turn = 0;
  const isFull = (c: Clue) => c.cells.every((cell) => letters.has(cell));

  function moveTo(p: RoomPerson, c: Clue): void {
    const cell = firstEmpty(c);
    cursorOf.set(p.userId, { cell, clue: c });
    store.receive({
      type: "cursor",
      userId: p.userId,
      cell,
      direction: c.direction,
    });
  }

  function nextWord(from: Clue): Clue | null {
    const open = allClues.filter((c) => !isFull(c) && c !== from);
    if (open.length === 0) return null;
    // Prefer a crossing word, as people do.
    const crossing = open.filter((c) =>
      c.cells.some((x) => from.cells.includes(x)),
    );
    const pool = crossing.length > 0 && rand() < 0.7 ? crossing : open;
    return pool[Math.floor(rand() * pool.length)] as Clue;
  }

  return {
    store,
    puzzle,
    people,
    openCount: () => allClues.filter(isOpen).length,
    resume() {
      for (let i = 0; i < people.length * 3; i += 1) {
        const before = seq;
        this.step();
        if (seq !== before) return;
      }
    },
    recency: () => recency,
    filled: () =>
      letters.size / (puzzle.cols * puzzle.rows - puzzle.blocks.size),
    step() {
      // Turns go round the room, with a little chance so the order is not a metronome.
      turn = (turn + 1 + (rand() < 0.3 ? 1 : 0)) % people.length;
      const p = people[turn] as RoomPerson;
      const at = cursorOf.get(p.userId);
      if (at === undefined) return;
      // Lux has stepped away with the phone still open; Dario looks in now and then.
      if (p.name === "Lux") return;
      if (p.name === "Dario" && rand() > 0.12) return;
      recency.set(p.userId, Date.now());
      // Sena stays on Bartholomew's word while it is open: two people on one word, held.
      const bart = cursorOf.get(byName("Bartholomew").userId);
      if (
        p.name === "Sena" &&
        bart !== undefined &&
        !isFull(bart.clue) &&
        at.clue !== bart.clue
      ) {
        moveTo(p, bart.clue);
        return;
      }
      if (isFull(at.clue)) {
        const next = nextWord(at.clue);
        if (next !== null) moveTo(p, next);
        return;
      }
      const cell = firstEmpty(at.clue);
      const v = answer.get(cell) ?? "A";
      letters.set(cell, { v, by: p.userId });
      seq += 1;
      store.receive({
        type: "cellSet",
        seq,
        cell,
        value: v,
        by: p.userId,
        commandId: `proto-${seq}`,
        at: new Date().toISOString(),
      });
      const after = at.clue.cells.find((x) => !letters.has(x));
      store.receive({
        type: "cursor",
        userId: p.userId,
        cell: after ?? cell,
        direction: at.clue.direction,
      });
      cursorOf.set(p.userId, { cell: after ?? cell, clue: at.clue });
    },
  };
}
