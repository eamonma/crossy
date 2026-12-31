// A made-up crew and what it has solved, for the crew page's lab: the same every time.
import {
  layStones,
  nextPlace,
  paintingFor,
  paintingOf,
} from "@crossy/protocol";
import type {
  Crew,
  CrewLead,
  CrewStone,
  CrewTile,
  TilePlace,
} from "@crossy/protocol";

/** A crew id, for its places. */
export const LAB_CREW = "b8a1abcd-1a69-46c7-8da4-f9fc3c6da5d7";
export const YOU = "you";
const PEOPLE = [
  [YOU, "Mara Oyelaran", 2],
  ["ivo", "Ivo", 1],
  ["sena", "Sena Aydın", 0],
  ["tomas", "Tomas", 4],
  ["june", "June", 5],
  ["wren", "Wren Halloran-Whitcombe", 3],
  ["paz", "Paz", 6],
  ["olu", "Olu", 9],
  ["kit", "Kit", 10],
  ["bea", "Bea", 8],
  ["noor", "Noor", 7],
  ["ash", "Ash", 11],
] as const;
const TITLES = [
  "Small Hours",
  "Low Tide",
  "Second Breakfast",
  "Night Bus",
  "Left Luggage",
  "Paper Lanterns",
  "Tin Roof",
  "Spring Forward",
  "The Long Way Round, With Stops",
  "Salt",
  "Lost Property",
  "Half Past",
];

/** The same numbers for one seed, always. */
function lots(seed: number): () => number {
  let n = (seed * 48271) % 2147483647 || 1;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** A pattern the same turned half round, with no run of white under three across. */
function pattern(rows: number, cols: number, lot: () => number): string[] {
  const black = new Set<number>();
  const want = Math.round(rows * cols * (rows < 7 ? 0.1 : 0.165));
  const fits = (): boolean => {
    for (let r = 0; r < rows; r += 1) {
      let run = 0;
      for (let c = 0; c <= cols; c += 1)
        if (c < cols && !black.has(r * cols + c)) run += 1;
        else {
          if (run > 0 && run < 3) return false;
          run = 0;
        }
    }
    return true;
  };
  for (let tries = 0; tries < 900 && black.size < want; tries += 1) {
    const cell = Math.floor(lot() * rows * cols);
    const pair = rows * cols - 1 - cell;
    if (black.has(cell)) continue;
    black.add(cell).add(pair);
    if (!fits()) {
      black.delete(cell);
      black.delete(pair);
    }
  }
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) =>
      black.has(r * cols + c) ? "#" : ".",
    ).join(""),
  );
}

const SIZES = [
  [15, 15],
  [15, 15],
  [15, 15],
  [15, 16],
  [15, 15],
  [5, 5],
  [15, 15],
  [21, 21],
  [9, 9],
  [15, 15],
] as const;

/** A crew that solves minis, and once in a while something larger. */
const MINIS = [
  [5, 5],
  [5, 5],
  [7, 7],
  [5, 5],
  [5, 6],
  [9, 9],
  [5, 5],
  [15, 15],
  [5, 5],
  [7, 7],
] as const;

const sizeOf = (i: number, minis: boolean): readonly [number, number] =>
  minis
    ? MINIS[(i * 7) % MINIS.length]!
    : i === 0
      ? SIZES[0]
      : SIZES[(i * 7) % SIZES.length]!;

/** Where so many of them lie, as the server would say. */
export const labStones = (count: number, minis: boolean): CrewStone[] =>
  layStones(
    LAB_CREW,
    [],
    Array.from({ length: count }, (_, i) => {
      const [rows, cols] = sizeOf(i, minis);
      return { cols, rows };
    }),
  ).map((stone, i) => ({
    ...stone,
    number: i + 1,
    gameId: `lab-${i + 1}`,
  }));

/** The common kinds more often, as they are. One night in seven earns none. */
const KINDS = [
  ...["sprinter", "closer", "sprinter", "ice-breaker", "closer", "bloodhound"],
  ...["dominoes", "seesaw", "hinge", "house-sitter", "blitz", "jinx"],
  ...["proofreader", "slow-burn", "wave", "can-opener", "headliner", "veto"],
  ...["potluck", "hunt", "rush-hour", "safecracker", "cavalry", "all-hands"],
  ...["second-wind", "saboteur", "referee", "pillow-fight", "slow-cooker"],
];
/** Titles for the whole room. */
const ROOMS = new Set(["wave", "slow-burn", "all-hands", "blitz", "hunt"]);

function labLead(
  i: number,
  lot: () => number,
  mask: readonly string[],
): CrewLead | null {
  if (i % 7 === 5) return null;
  const kind = KINDS[Math.floor(lot() ** 1.7 * KINDS.length)]!;
  const white = [...mask.join("")].flatMap((c, at) => (c === "." ? [at] : []));
  return {
    kind,
    by: ROOMS.has(kind) ? [] : kind === "seesaw" ? [0, 1] : [i % 2],
    cell: white[Math.floor(lot() * white.length)]!,
  };
}

export function labTiles(
  count: number,
  people: number,
  stones: readonly CrewStone[],
): CrewTile[] {
  const places: TilePlace[] = [];
  while (places.length < count) places.push(nextPlace(LAB_CREW, places));
  return places
    .map((at, i): CrewTile => {
      const lot = lots(i + 11);
      const { rows, cols, x, y } = stones[i]!;
      const mask = pattern(rows, cols, lot);
      const there = PEOPLE.slice(0, people).filter(
        (_, k) => k < 2 || lot() < 0.55,
      );
      // Somebody who has left since was there for some of them.
      const gone = i % 9 === 4;
      const who = [...there.map(([id]) => id), ...(gone ? ["gone"] : [])];
      // Word by word, across and down as they come: whoever has the word places what is left of it.
      const words: number[][] = [];
      for (const [lines, along, line, step] of [
        [rows, cols, cols, 1],
        [cols, rows, 1, cols],
      ] as const)
        for (let l = 0; l < lines; l += 1) {
          let word: number[] = [];
          for (let k = 0; k <= along; k += 1) {
            const cell = l * line + k * step;
            const white =
              k < along && mask[Math.floor(cell / cols)]![cell % cols] === ".";
            if (white) word.push(cell);
            else if (word.length > 0) {
              words.push(word);
              word = [];
            }
          }
        }
      const order = new Map(words.map((w) => [w, w[0]! + lot() * rows * 9]));
      words.sort((a, b) => order.get(a)! - order.get(b)!);
      const taken = new Set<number>();
      const placed = words.flatMap((word) => {
        const userId = who[Math.floor(lot() ** 1.4 * who.length)]!;
        return word.flatMap((cell) => {
          if (taken.has(cell)) return [];
          taken.add(cell);
          return [{ cell, userId }];
        });
      });
      const slots = Object.fromEntries([
        ...PEOPLE.map(([id, , slot]) => [id, slot]),
        ["gone", 7],
      ]) as Record<string, number>;
      const day =
        Date.parse("2026-12-20T21:00:00Z") - (count - i) * 172_800_000;
      return {
        gameId: `lab-${i + 1}`,
        title: i % 17 === 8 ? null : TITLES[i % TITLES.length]!,
        rows,
        cols,
        mask,
        number: i + 1,
        at,
        stone: { x, y },
        completedAt: new Date(day).toISOString(),
        seconds: Math.round(rows * cols * (4 + lot() * 12)),
        by: there.map(([id]) => id),
        others: gone ? 1 : 0,
        open: i % 5 !== 3,
        lead: labLead(i, lot, mask),
        ...paintingFor(
          paintingOf(rows * cols, placed, slots),
          PEOPLE.map(([id]) => id),
        ),
      };
    })
    .reverse();
}

export function labCrew(count: number, people: number, on: boolean): Crew {
  return {
    crewId: LAB_CREW,
    name: people > 5 ? null : "Sunday crew",
    madeBy: YOU,
    canRemove: YOU,
    people: PEOPLE.slice(0, people).map(([userId, name, slot], i) => ({
      userId,
      name,
      avatarUrl: null,
      slot,
      joinedAt:
        i === people - 1 && people > 3 ? null : "2026-08-30T19:00:00.000Z",
      asked: i === people - 1 && people > 3,
    })),
    you: { invitations: "on", asked: [] },
    on: on
      ? [
          {
            gameId: "lab-on",
            title: "Tuesday Mini",
            rows: 5,
            cols: 5,
            mask: ["..#..", ".....", "#...#", ".....", "..#.."],
            startedBy: "ivo",
            startedAt: "2026-12-26T20:00:00.000Z",
            here: ["ivo"],
            inRoom: false,
            slop: null,
          },
        ]
      : [],
    making: [],
    lastSolvedAt: count === 0 ? null : "2026-12-20T21:00:00.000Z",
  };
}

// The puzzles whose backs are the hard ones (`?demo=crew-floor&hard=1`, and `hard=long` where everybody's name is)

const LONG_NAMES = [
  ...["Maximiliana Oyelaran-Whitlock", "the quick brown fox"],
  ...[
    "Søren Kjærgaard-Østergård",
    "Sena Aydın",
    "Bartholomew Featherstonehaugh",
  ],
  ...["Agnieszka Wiśniewska", "Ivo", "さくら", "Theodora Papadimitriou"],
  ...["Konstantina Papadopoulou", "Wolfgang Amadeus Hollenstein", "June Park"],
];
interface Hard {
  readonly id: string;
  readonly title: string | null;
  readonly size: readonly [number, number];
  readonly people: number;
  readonly seconds: number | null;
  readonly others?: number;
  /** How many squares nobody is known to have placed. */
  readonly unknown?: number;
}
const HARD: readonly Hard[] = [
  {
    id: "four",
    title: "Second Breakfast",
    size: [15, 15],
    people: 4,
    seconds: 2460,
  },
  {
    id: "one",
    title: "Quiet Carriage",
    size: [15, 15],
    people: 1,
    seconds: 3780,
  },
  {
    id: "nine",
    title: "A Short History of Nearly Every Sandwich",
    size: [15, 15],
    people: 9,
    seconds: 8040,
  },
  { id: "mini", title: "Espresso", size: [5, 5], people: 2, seconds: 130 },
  {
    id: "sunday",
    title: "Off the Rails",
    size: [21, 21],
    people: 6,
    seconds: 6720,
  },
  { id: "untitled", title: null, size: [16, 15], people: 3, seconds: null },
  {
    id: "other",
    title: "Left Luggage",
    size: [15, 15],
    people: 3,
    seconds: 3060,
    others: 1,
  },
  {
    id: "unknown",
    title: "Half Past",
    size: [15, 15],
    people: 3,
    seconds: 1500,
    others: 3,
    unknown: 70,
  },
  {
    id: "nothing",
    title: "Before We Kept Count",
    size: [15, 15],
    people: 2,
    seconds: null,
    unknown: 999,
  },
  {
    id: "twelve",
    title: "House Full",
    size: [15, 15],
    people: 12,
    seconds: 2220,
  },
  {
    id: "eight",
    title: "The Long Way Round",
    size: [15, 15],
    people: 8,
    seconds: 2220,
  },
  {
    id: "narrow",
    title: "Tall Story",
    size: [21, 13],
    people: 4,
    seconds: 5100,
  },
];

export function hardCrew(long: boolean): Crew {
  const crew = labCrew(HARD.length, 12, false);
  return {
    ...crew,
    name: "Sunday crew",
    people: crew.people.map((person, i) => ({
      ...person,
      name: long ? LONG_NAMES[i]! : person.name,
      joinedAt: person.joinedAt ?? "2026-08-30T19:00:00.000Z",
      asked: false,
    })),
  };
}
export function hardTiles(): {
  readonly tiles: readonly CrewTile[];
  readonly stones: readonly CrewStone[];
} {
  const stones = layStones(
    LAB_CREW,
    [],
    HARD.map(({ size: [rows, cols] }) => ({ rows, cols })),
  ).map((stone, i) => ({ ...stone, number: i + 1, gameId: HARD[i]!.id }));
  const tiles = HARD.map(
    ({ id, title, size, people, seconds, others = 0, unknown = 0 }, i) => {
      const [rows, cols] = size;
      const lot = lots(i + 5);
      const mask = pattern(rows, cols, lot);
      const there = PEOPLE.slice(0, people).map(([userId]) => userId);
      const who = [
        ...there,
        ...Array.from({ length: others }, (_, k) => `gone-${k}`),
      ];
      const white = [...mask.join("")].flatMap((c, at) =>
        c === "." ? [at] : [],
      );
      // Everybody works at once, a few squares at a time.
      const placed: { cell: number; userId: string }[] = [];
      const cells = white.slice(0, Math.max(0, white.length - unknown));
      while (placed.length < cells.length) {
        const userId = who[Math.floor(lot() ** 1.3 * who.length)]!;
        for (let k = 1 + Math.floor(-Math.log(lot()) * 3); k > 0; k -= 1)
          if (placed.length < cells.length)
            placed.push({ cell: cells[placed.length]!, userId });
      }
      const slots = Object.fromEntries([
        ...PEOPLE.map(([userId, , slot]) => [userId, slot]),
        ["gone-0", 7],
      ]) as Record<string, number>;
      return {
        ...{ gameId: id, title, rows, cols, mask, seconds, others },
        number: i + 1,
        at: { x: i, y: 1 },
        stone: { x: stones[i]!.x, y: stones[i]!.y },
        completedAt: new Date(
          Date.UTC(2026, 11 - (i % 4), 22 - i, 19),
        ).toISOString(),
        by: there,
        open: true,
        lead: null,
        ...paintingFor(paintingOf(rows * cols, placed, slots), there),
      } satisfies CrewTile;
    },
  );
  return { tiles: tiles.reverse(), stones };
}
