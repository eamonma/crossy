// Synthetic rooms for the endgame surface: invented people, repo puzzles, seeded play, in the
// shapes the two routes send (GET /games/{id}/keystrokes and /picks). They feed the pacing
// tests and the review lab (`?demo=endgame`), and stand in for a backend there.
//
// Everything in this file is fixture, never product. The product's device derives nothing:
// which keystroke finished a word, which moments matter and which sentences apply all arrive
// from the server (design/post-game/ENDGAME.md). Here there is no server, so this file plays
// its part with a small simulator, a projection to the keystrokes shape and a handful of
// hand-rolled picks whose facts are counted from the simulated log. None of it is the picker,
// and none of its numbers are the picker's.
import { collapseIdle, matches, SITTING_GAP_MS } from "@crossy/engine";
import { computeLayout } from "../domain/layout";
import type { Clue, Puzzle } from "../domain/types";
import type {
  ClueRef,
  FinishedRow,
  Keystroke,
  KeystrokesResponse,
  WirePick,
  WireSentence,
} from "../endgame/wire";
import type { StackMember } from "../ui/primitives";
import { MOSAIC_LETTERS, MOSAIC_PUZZLE } from "./mosaicFixture";

/** A grid with its answers: the fixture's stand-in for the server's stored puzzle. */
interface Solved {
  puzzle: Puzzle;
  /** Cell to answer. A rebus square holds more than one character. */
  answers: ReadonlyMap<number, string>;
}

/** Build a grid from row strings: `#` is a block, anything else is that square's answer. */
function fromRows(
  rows: readonly string[],
  texts: Readonly<Record<string, string>> = {},
): Solved {
  const cols = (rows[0] ?? "").length;
  const blocks = new Set<number>();
  const answers = new Map<number, string>();
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      const cell = r * cols + c;
      if (ch === "#") blocks.add(cell);
      else answers.set(cell, ch);
    });
  });
  const layout = computeLayout(cols, rows.length, blocks);
  return withTexts(
    {
      puzzle: {
        cols,
        rows: rows.length,
        blocks,
        numbers: layout.numbers,
        circles: new Set(),
        wrong: new Set(),
        acrossClues: layout.acrossClues,
        downClues: layout.downClues,
      },
      answers,
    },
    texts,
  );
}

/** Lay clue prose over a grid, keyed like "18A"; clues not named keep what they had. */
function withTexts(
  solved: Solved,
  texts: Readonly<Record<string, string>>,
): Solved {
  const withText = (clue: Clue): Clue => {
    const text =
      texts[`${clue.number}${clue.direction === "across" ? "A" : "D"}`];
    return text === undefined ? clue : { ...clue, text };
  };
  return {
    ...solved,
    puzzle: {
      ...solved.puzzle,
      acrossClues: solved.puzzle.acrossClues.map(withText),
      downClues: solved.puzzle.downClues.map(withText),
    },
  };
}

/** The 5 by 5 starter (apps/api/src/starter), the one repo puzzle with real clue text. */
const STARTER_5 = fromRows(["#DASH", "FORCE", "ANGEL", "SOUND", "TREE#"], {
  "1A": "Sprint",
  "5A": "May the ___ be with you",
  "6A": "Winged figure",
  "7A": "Noise",
  "8A": "Oak or pine",
  "1D": "Blood ___",
  "2D": "Bicker",
  "3D": "Part of a play",
  "4D": "Grasped",
  "5D": "Speedy",
});

/** The ratified 15 by 15 mosaic board, with one square promoted to a rebus entry. */
const REBUS_CELL = 49;
const MOSAIC_15: Solved = {
  puzzle: MOSAIC_PUZZLE,
  answers: new Map(
    [...MOSAIC_LETTERS].map(([cell, letter]) => [
      cell,
      cell === REBUS_CELL ? `${letter}RB` : letter,
    ]),
  ),
};

/** The four room's board, with prose on a few clues: one long enough to wrap the desk's clue
 * band, the case the band has to hold without moving the board. Invented, no real game data. */
const MOSAIC_15_FOUR = withTexts(MOSAIC_15, {
  "1A": "Flat-topped rise in the desert",
  "5A": "Final frontier, per a 1966 opening narration",
  "18A":
    "Charles and Ray, whose 1956 lounge chair and ottoman began as a birthday present for the director Billy Wilder and has stayed in production, almost unchanged, ever since",
});

// A synthetic 21 by 21, the 441-square worst case: eleven authored rows and their rotation,
// filled across from a small word bank. Its downs are noise.
const TOP_21 = [
  "....#.....#....#.....",
  "....#.....#....#.....",
  ".........#.....#.....",
  "...#....#......#.....",
  "###....#.....#.......",
  ".....#....#....###...",
  "....#.....#.....#....",
  "...#.....#....#......",
  "......#....#.....#...",
  "....#....#.......#...",
  "...#.....#.#.....#...",
];
const BANK: Readonly<Record<number, readonly string[]>> = {
  3: "SUN ORB ARC SKY RAY GAS ION DOT POD JET HUB ERA".split(" "),
  4: "MOON STAR MARS NOVA HALO RING DUSK DAWN BEAM CONE DOME TILE GRID FORM LINE TONE WAVE ZOOM DISC LAMP GLOW CORE AXIS APEX FLUX NEON ATOM LENS".split(
    " ",
  ),
  5: "ORBIT COMET VENUS PLUTO SOLAR LUNAR SPACE CHAIR EAMES CURVE SHELL MOULD GLASS STEEL PANEL PRISM LIGHT SHADE SHAPE COLOR TEMPO PULSE RADAR LASER ROBOT PROBE ALIEN QUARK".split(
    " ",
  ),
  6: "PLANET ROCKET SATURN PANTON MODULE COSMOS".split(" "),
  7: "JUPITER MERCURY CAPSULE ECLIPSE".split(" "),
  9: "SATELLITE SPACESHIP".split(" "),
};
const GRID_21: Solved = (() => {
  const pattern = [
    ...TOP_21,
    ...TOP_21.slice(0, 10)
      .reverse()
      .map((row) => [...row].reverse().join("")),
  ];
  const used: Record<number, number> = {};
  return fromRows(
    pattern.map((row) =>
      row.replace(/\.+/g, (run) => {
        const bank = BANK[run.length];
        if (bank === undefined) return "X".repeat(run.length);
        const n = used[run.length] ?? 0;
        used[run.length] = n + 1;
        return bank[n % bank.length] as string;
      }),
    ),
  );
})();

interface Player {
  name: string;
  /** Mean seconds of thinking before a word. */
  pace: number;
  /** Chance a word goes in with a wrong letter. */
  slip: number;
  /** Chance a wrong guess also types over letters already standing in the word. */
  stomp: number;
  /** Where on the grid this person tends to work, as fractions of height and width. */
  home: readonly [number, number];
  joinAfter?: number;
  /** Types a rebus square in full instead of its first letter. */
  rebus?: boolean;
}

interface Spec {
  seed: number;
  solved: Solved;
  players: readonly Player[];
  /** Everyone stops typing for `seconds` once the board is `atFill` full. */
  pauses?: readonly { atFill: number; seconds: number }[];
  eraseRate?: number;
  fixRate?: number;
}

/** One keystroke as the session logs it: `seq` order, wall-clock milliseconds. */
interface Raw {
  seq: number;
  cell: number;
  userId: string;
  value: string | null;
  at: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LETTERS = "ETAOINSRHLDCUMPG";
const userIdOf = (index: number): string => `fixture-user-${index + 1}`;

interface Key {
  cell: number;
  value: string | null;
  /** Milliseconds after the previous keystroke of this plan. */
  gap: number;
}

/**
 * A seeded room. Each person is an agent with a queue of planned keystrokes, and the loop
 * always applies the earliest keystroke in the room, so a plan made a minute ago can land on a
 * board that has since changed. That is where written-over squares and stale wrong letters
 * come from, as they do in a real room. Deterministic: no clock, no Math.random.
 */
function simulate(spec: Spec): Raw[] {
  const rng = mulberry32(spec.seed);
  const between = (lo: number, hi: number): number => lo + (hi - lo) * rng();
  const choose = <T>(list: readonly T[]): T =>
    list[Math.floor(rng() * list.length)] as T;
  const { puzzle, answers } = spec.solved;
  const answer = (cell: number): string => answers.get(cell) as string;
  const playable = [...answers.keys()].sort((a, b) => a - b);
  const slots = [...puzzle.acrossClues, ...puzzle.downClues].map(
    (c) => c.cells,
  );
  const slotsOf = new Map<number, (readonly number[])[]>();
  for (const slot of slots)
    for (const c of slot) slotsOf.set(c, [...(slotsOf.get(c) ?? []), slot]);

  const board = new Map<number, string>();
  const right = (cell: number): boolean => {
    const v = board.get(cell);
    return v !== undefined && matches(answer(cell), v);
  };
  const fill = (): number =>
    playable.filter((c) => right(c)).length / playable.length;

  const out: Raw[] = [];
  const write = (
    cell: number,
    who: number,
    value: string | null,
    at: number,
  ) => {
    out.push({ seq: out.length + 1, cell, userId: userIdOf(who), value, at });
    if (value === null) board.delete(cell);
    else board.set(cell, value);
  };

  const agents = spec.players.map((p) => ({
    next: (p.joinAfter ?? 0) * 1000 + between(600, 5000),
    plan: [] as Key[],
  }));
  const pauses = [...(spec.pauses ?? [])].sort((a, b) => a.atFill - b.atFill);

  const keyGap = (): number =>
    rng() < 0.08 ? between(900, 2400) : between(130, 520);
  const wrongLetter = (cell: number): string => {
    let l = choose([...LETTERS]);
    while (l === answer(cell).charAt(0)) l = choose([...LETTERS]);
    return l;
  };
  const typed = (cell: number, who: number): string =>
    spec.players[who]?.rebus === true ? answer(cell) : answer(cell).charAt(0);
  const near = (who: number, cell: number): number => {
    const [hr, hc] = spec.players[who]?.home ?? [0.5, 0.5];
    const r = Math.floor(cell / puzzle.cols) / puzzle.rows;
    const c = (cell % puzzle.cols) / puzzle.cols;
    return Math.exp(-(Math.abs(r - hr) + Math.abs(c - hc)) * 3.2);
  };
  const weighted = <T>(items: readonly T[], weight: (t: T) => number): T => {
    const ws = items.map(weight);
    let roll = rng() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < items.length; i++) {
      roll -= ws[i] as number;
      if (roll <= 0) return items[i] as T;
    }
    return items[items.length - 1] as T;
  };

  /** What the agent does next: a think time and the keystrokes that follow it. */
  const decide = (who: number): { think: number; keys: Key[] } | null => {
    const p = spec.players[who] as Player;
    const open = slots.filter((s) => s.some((c) => !board.has(c)));
    const gridFull = open.length === 0;
    const wrong = playable.filter((c) => board.has(c) && !right(c));
    const noticing = gridFull || open.length < 4 ? 1 : (spec.fixRate ?? 0.3);

    if (wrong.length > 0 && rng() < noticing) {
      const cell = weighted(wrong, (c) => near(who, c));
      const slot = choose(slotsOf.get(cell) ?? [[cell]]);
      if (!gridFull && rng() < (spec.eraseRate ?? 0.15) && slot.length >= 3) {
        // Erase the word back to front, then write it again.
        const keys: Key[] = slot
          .filter((c) => board.has(c))
          .reverse()
          .map((c) => ({ cell: c, value: null, gap: between(90, 170) }));
        slot.forEach((c, n) =>
          keys.push({
            cell: c,
            value: typed(c, who),
            gap: n === 0 ? between(1400, 4200) : keyGap(),
          }),
        );
        return { think: between(4, 14) * 1000, keys };
      }
      return {
        think: (gridFull ? between(2, 9) : between(5, 30)) * 1000,
        keys: [{ cell, value: typed(cell, who), gap: 0 }],
      };
    }
    if (gridFull) return null;

    const slot = weighted(open, (s) => {
      const have = s.filter((c) => board.has(c)).length / s.length;
      return (
        near(who, s[Math.floor(s.length / 2)] as number) * (0.35 + have * 2)
      );
    });
    const have = slot.filter((c) => board.has(c)).length / slot.length;
    const think = p.pace * (0.25 + rng() * 1.9) * (1.25 - have * 0.8) * 1000;
    const empty = slot.filter((c) => !board.has(c));
    const slips = rng() < p.slip * (1.15 - have * 0.6);
    const wrongAt = new Set<number>();
    if (slips && empty.length > 0) {
      wrongAt.add(choose(empty));
      if (empty.length > 3 && rng() < 0.35) wrongAt.add(choose(empty));
    }
    const keys: Key[] = [];
    for (const c of slot) {
      const standing = board.has(c);
      // A wrong guess can run straight over letters already standing in the word.
      const over = slips && standing && rng() < p.stomp;
      if (standing && !over) continue;
      keys.push({
        cell: c,
        value: wrongAt.has(c) || over ? wrongLetter(c) : typed(c, who),
        gap: keys.length === 0 ? 0 : keyGap(),
      });
    }
    return keys.length === 0 ? null : { think, keys };
  };

  let now = 0;
  for (let guard = 0; guard < 80000; guard++) {
    if (playable.every((c) => right(c))) break;
    const pause = pauses[0];
    if (pause !== undefined && fill() >= pause.atFill) {
      pauses.shift();
      for (const a of agents) {
        a.plan = [];
        a.next = now + pause.seconds * 1000 + between(0, 9000);
      }
      // One person breaks the silence on the mark; the rest follow.
      (choose(agents) as (typeof agents)[number]).next =
        now + pause.seconds * 1000;
      continue;
    }
    let who = 0;
    agents.forEach((a, i) => {
      if (a.next < (agents[who] as (typeof agents)[number]).next) who = i;
    });
    const agent = agents[who] as (typeof agents)[number];
    now = agent.next;
    if (agent.plan.length === 0) {
      const d = decide(who);
      if (d === null) agent.next = now + between(2500, 9000);
      else {
        agent.plan = d.keys;
        agent.next = now + d.think;
      }
      continue;
    }
    const key = agent.plan.shift() as Key;
    const standing = board.get(key.cell);
    // The cursor skips a square someone else has just filled with the same letter, half the time.
    const same = standing !== undefined && standing === key.value;
    if (
      !(same && rng() < 0.5) &&
      !(key.value === null && standing === undefined)
    )
      write(key.cell, who, key.value, Math.round(now));
    const upcoming = agent.plan[0];
    agent.next = upcoming ? now + upcoming.gap : now + between(300, 1500);
  }
  return out;
}

const clueRef = (clue: Clue): ClueRef => ({
  number: clue.number,
  direction: clue.direction,
});

/**
 * The keystrokes route's projection, restated for fixtures: the solve clock from the engine's
 * idle collapse, `correct` from the engine's comparator, `first` for a square's first correct
 * entry, and one row for the first keystroke at which a word stood complete. The server's
 * `playLog` is the law for all of this (vectors/endgame/play-log.json); the device has no
 * such code.
 */
function project(raw: readonly Raw[], solved: Solved): KeystrokesResponse {
  const active = collapseIdle(raw);
  const t0 = active[0]?.at ?? 0;
  const words = [...solved.puzzle.acrossClues, ...solved.puzzle.downClues];
  const wordsAt = new Map<number, Clue[]>();
  for (const word of words)
    for (const c of word.cells)
      wordsAt.set(c, [...(wordsAt.get(c) ?? []), word]);

  const standsRight = new Set<number>();
  const owned = new Set<number>();
  const finished = new Set<Clue>();
  const events: Keystroke[] = [];
  const rows: FinishedRow[] = [];
  let clock = 0;
  raw.forEach((e, i) => {
    clock = Math.max(clock, ((active[i]?.at ?? t0) - t0) / 1000);
    const expected = solved.answers.get(e.cell);
    const correct =
      e.value !== null && expected !== undefined && matches(expected, e.value);
    const first = correct && !owned.has(e.cell);
    if (first) owned.add(e.cell);
    if (correct) standsRight.add(e.cell);
    else standsRight.delete(e.cell);
    events.push({
      cell: e.cell,
      userId: e.userId,
      value: e.value,
      atSeconds: clock,
      correct,
      first,
    });
    const done = (wordsAt.get(e.cell) ?? []).filter(
      (w) => !finished.has(w) && w.cells.every((c) => standsRight.has(c)),
    );
    if (done.length > 0) {
      for (const w of done) finished.add(w);
      rows.push({ event: i, clues: done.map(clueRef) });
    }
  });
  return { durationSeconds: clock, events, rows };
}

// ---- Picks, by hand ---------------------------------------------------------------------

type Middle =
  "silence" | "wrong-letter" | "written-over" | "run" | "check" | "break";

const user = (userId: string) => ({ user: userId });
const clueValue = (clue: ClueRef) => ({ clue });

/**
 * A few picks counted from a simulated log, in the wire's shape. They exist so the surface has
 * sentences of every value type to draw; they are not the picker (ENDGAME.md section 5), apply
 * none of its thresholds, and prove nothing about it.
 */
function handPicks(
  raw: readonly Raw[],
  log: KeystrokesResponse,
  solved: Solved,
  want: readonly Middle[],
): WirePick[] {
  const { events } = log;
  const across = solved.puzzle.acrossClues;
  const down = solved.puzzle.downClues;
  /** A square's word: the across word through it, or the down word if none crosses it. */
  const wordOf = (cell: number): ClueRef | null => {
    const w =
      across.find((c) => c.cells.includes(cell)) ??
      down.find((c) => c.cells.includes(cell));
    return w === undefined ? null : clueRef(w);
  };
  const picks: WirePick[] = [];
  const add = (
    slot: string,
    kind: string,
    at: number,
    playFrom: number,
    cells: number[],
    sentences: WireSentence[],
  ): void => {
    picks.push({
      slot,
      kind,
      atSeconds: at,
      playFromSeconds: playFrom,
      cells,
      sentences,
    });
  };
  const placedWithin = (from: number, seconds: number): number =>
    events.filter(
      (e, i) =>
        i > from &&
        e.first &&
        e.atSeconds <= (events[from] as Keystroke).atSeconds + seconds,
    ).length;

  // The opening: the first keystroke, one sentence lighting its square (owner ruling 2026-12-13).
  // No first-word sentence: the first word is an ordinary row.
  const firstKey = events[0];
  const firstWord = firstKey ? wordOf(firstKey.cell) : null;
  if (firstKey && firstWord)
    add(
      "opening",
      "first-square",
      firstKey.atSeconds,
      firstKey.atSeconds - 2.5,
      [firstKey.cell],
      [
        {
          key: "opening.square",
          args: { user: user(firstKey.userId), clue: clueValue(firstWord) },
        },
      ],
    );

  if (want.includes("silence")) {
    let best = -1;
    for (let i = 1; i < events.length; i++) {
      const gap =
        (events[i] as Keystroke).atSeconds -
        (events[i - 1] as Keystroke).atSeconds;
      const lead =
        best < 0
          ? 0
          : (events[best] as Keystroke).atSeconds -
            (events[best - 1] as Keystroke).atSeconds;
      if (gap > lead) best = i;
    }
    const breaker = events[best];
    const word = breaker ? wordOf(breaker.cell) : null;
    if (breaker && word) {
      const gap = breaker.atSeconds - (events[best - 1] as Keystroke).atSeconds;
      const followed = placedWithin(best, 60);
      add(
        "stall",
        "silence",
        breaker.atSeconds,
        breaker.atSeconds,
        [breaker.cell],
        [
          { key: "silence.gap", args: { span: { duration: gap } } },
          followed >= 3
            ? {
                key:
                  breaker.value === null
                    ? "silence.erasedFollowed"
                    : "silence.nextFollowed",
                args: {
                  user: user(breaker.userId),
                  clue: clueValue(word),
                  count: { count: followed },
                  window: { duration: 60 },
                },
              }
            : {
                key: breaker.value === null ? "silence.erased" : "silence.next",
                args: { user: user(breaker.userId), clue: clueValue(word) },
              },
        ],
      );
    }
  }

  if (want.includes("wrong-letter")) {
    // The wrong letter that stood longest before a keystroke replaced or erased it.
    const standing = new Map<number, number>();
    let best: { from: number; at: number } | null = null;
    events.forEach((e, i) => {
      const before = standing.get(e.cell);
      if (before !== undefined) {
        const stood = e.atSeconds - (events[before] as Keystroke).atSeconds;
        const lead =
          best === null
            ? 0
            : (events[best.at] as Keystroke).atSeconds -
              (events[best.from] as Keystroke).atSeconds;
        if (stood > lead) best = { from: before, at: i };
      }
      if (e.value !== null && !e.correct) standing.set(e.cell, i);
      else standing.delete(e.cell);
    });
    const found = best as { from: number; at: number } | null;
    if (found !== null) {
      const typedAt = events[found.from] as Keystroke;
      const fixed = events[found.at] as Keystroke;
      const word = wordOf(fixed.cell);
      const own = typedAt.userId === fixed.userId;
      const erased = fixed.value === null;
      if (word)
        add(
          "holdout",
          "wrong-letter",
          fixed.atSeconds,
          fixed.atSeconds - 2.5,
          [fixed.cell],
          [
            {
              key: "wrongLetter.stood",
              args: {
                clue: clueValue(word),
                span: { duration: fixed.atSeconds - typedAt.atSeconds },
              },
            },
            // Never who typed it: the nameless form when the typist fixed their own letter.
            own
              ? {
                  key: erased
                    ? "wrongLetter.erasedPlain"
                    : "wrongLetter.replacedPlain",
                  args: {},
                }
              : {
                  key: erased ? "wrongLetter.erased" : "wrongLetter.replaced",
                  args: { user: user(fixed.userId) },
                },
          ],
        );
    }
  }

  if (want.includes("written-over")) {
    // The first go of two or more keystrokes that broke squares another person had placed.
    interface Go {
      by: string;
      from: number;
      at: number;
      cells: number[];
    }
    const owner = new Map<number, string>();
    const right = new Set<number>();
    const goes: Go[] = [];
    events.forEach((e, i) => {
      const breaks =
        right.has(e.cell) && !e.correct && owner.get(e.cell) !== e.userId;
      if (breaks) {
        const go = goes[goes.length - 1];
        if (
          go !== undefined &&
          go.by === e.userId &&
          e.atSeconds - (events[go.at] as Keystroke).atSeconds <= 20
        ) {
          go.at = i;
          if (!go.cells.includes(e.cell)) go.cells.push(e.cell);
        } else goes.push({ by: e.userId, from: i, at: i, cells: [e.cell] });
      }
      if (e.first) owner.set(e.cell, e.userId);
      if (e.correct) right.add(e.cell);
      else right.delete(e.cell);
    });
    // The go that wrote over the most squares; the earliest of equals.
    const found = goes
      .filter((go) => go.at > go.from)
      .sort((a, b) => b.cells.length - a.cells.length || a.from - b.from)[0];
    if (found !== undefined) {
      const last = events[found.at] as Keystroke;
      const owners = new Set(
        found.cells.flatMap((c) => {
          const o = owner.get(c);
          return o === undefined ? [] : [o];
        }),
      );
      // Until every square in the go stands correct again.
      const again = new Set<number>();
      let restored = last.atSeconds;
      for (let i = found.at + 1; i < events.length; i++) {
        const e = events[i] as Keystroke;
        if (!found.cells.includes(e.cell)) continue;
        if (e.correct) again.add(e.cell);
        else again.delete(e.cell);
        if (again.size === found.cells.length) {
          restored = e.atSeconds;
          break;
        }
      }
      const span = restored - last.atSeconds;
      const count = { count: found.cells.length };
      const only = owners.size === 1 ? [...owners][0] : undefined;
      add(
        "clash",
        "written-over",
        last.atSeconds,
        (events[found.from] as Keystroke).atSeconds - 1,
        [...found.cells],
        [
          only === undefined
            ? {
                key: "writtenOver.squares",
                args: { user: user(found.by), count },
              }
            : {
                key: "writtenOver.squaresOf",
                args: { user: user(found.by), count, owner: user(only) },
              },
          {
            key: span >= 20 ? "writtenOver.wrongFor" : "writtenOver.rightAgain",
            args: { count, span: { duration: span } },
          },
        ],
      );
    }
  }

  if (want.includes("run")) {
    // The 30 seconds in which one person placed the most squares.
    const placements = events.flatMap((e, i) => (e.first ? [i] : []));
    let best: number[] = [];
    placements.forEach((start, k) => {
      const head = events[start] as Keystroke;
      const run = placements
        .slice(k)
        .filter(
          (i) =>
            (events[i] as Keystroke).userId === head.userId &&
            (events[i] as Keystroke).atSeconds <= head.atSeconds + 30,
        );
      if (run.length > best.length) best = run;
    });
    const head = events[best[0] ?? -1];
    const tail = events[best[best.length - 1] ?? -1];
    if (head && tail && best.length >= 3) {
      const inRun = new Set(best);
      const words = log.rows
        .filter((r) => inRun.has(r.event))
        .reduce((n, r) => n + r.clues.length, 0);
      const sentences: WireSentence[] = [
        {
          key: "run.placed",
          args: {
            user: user(head.userId),
            count: { count: best.length },
            span: { duration: tail.atSeconds - head.atSeconds },
          },
        },
      ];
      if (words > 0)
        sentences.push({
          key: "run.finished",
          args: { count: { count: words } },
        });
      add(
        "run",
        "run",
        tail.atSeconds,
        head.atSeconds - 1,
        best.map((i) => (events[i] as Keystroke).cell),
        sentences,
      );
    }
  }

  if (want.includes("check")) {
    // A check called once nine squares in ten are in place: fabricated, since the simulator
    // holds no vote. Its marked squares are the wrong letters standing at that keystroke.
    const total = solved.answers.size;
    const standing = new Map<number, boolean>();
    let placed = 0;
    let at = -1;
    events.forEach((e, i) => {
      if (at >= 0) return;
      const was = standing.get(e.cell) === true;
      if (was !== e.correct) placed += e.correct ? 1 : -1;
      if (e.value === null) standing.delete(e.cell);
      else standing.set(e.cell, e.correct);
      if (placed >= total * 0.9) at = i;
    });
    const called = events[at];
    if (called) {
      const marked = [...standing].filter(([, ok]) => !ok).map(([c]) => c);
      const left = new Set(marked);
      let cleared = called.atSeconds;
      for (let i = at + 1; i < events.length && left.size > 0; i++) {
        const e = events[i] as Keystroke;
        if (e.correct && left.delete(e.cell)) cleared = e.atSeconds;
      }
      const people = new Set(events.map((e) => e.userId)).size;
      const sentences: WireSentence[] =
        people >= 2
          ? [
              {
                key: "check.called",
                args: {
                  user: user(called.userId),
                  time: { time: called.atSeconds },
                },
              },
              {
                key: "check.tally",
                args: {
                  approvals: { number: Math.max(2, people - 1) },
                  electorate: { number: people },
                },
              },
            ]
          : [
              {
                key: "check.plain",
                args: { time: { time: called.atSeconds } },
              },
            ];
      if (marked.length > 0)
        sentences.push({
          key: "check.marked",
          args: {
            count: { count: marked.length },
            span: { duration: cleared - called.atSeconds },
          },
        });
      add(
        "decision",
        "check",
        called.atSeconds,
        called.atSeconds - 2.5,
        marked,
        sentences,
      );
    }
  }

  if (want.includes("break")) {
    // A sitting seam: a wall-clock gap the solve clock collapses to nothing.
    for (let i = 1; i < raw.length; i++) {
      const gap = (raw[i] as Raw).at - (raw[i - 1] as Raw).at;
      if (gap < SITTING_GAP_MS) continue;
      const back = events[i] as Keystroke;
      const followed = placedWithin(i, 60);
      add(
        "break",
        "break",
        back.atSeconds,
        back.atSeconds - 2.5,
        [back.cell],
        [
          {
            key: "sittingBreak.stopped",
            args: { span: { duration: gap / 1000 } },
          },
          followed >= 3
            ? {
                key: "sittingBreak.firstFollowed",
                args: {
                  user: user(back.userId),
                  sitting: { number: 2 },
                  count: { count: followed },
                  window: { duration: 60 },
                },
              }
            : {
                key: "sittingBreak.first",
                args: { user: user(back.userId), sitting: { number: 2 } },
              },
        ],
      );
      break;
    }
  }

  // The finish: the last keystroke, with the words it finished.
  const lastIndex = events.length - 1;
  const last = events[lastIndex];
  const lastWord = last ? wordOf(last.cell) : null;
  if (last && lastWord) {
    const done = log.rows.find((r) => r.event === lastIndex)?.clues ?? [];
    const who = user(last.userId);
    const time = { time: last.atSeconds };
    const [one, two] = done;
    add(
      "finish",
      "last-square",
      last.atSeconds,
      last.atSeconds - 2.5,
      [last.cell],
      [
        one && two
          ? {
              key: "finish.two",
              args: {
                user: who,
                time,
                first: clueValue(one),
                second: clueValue(two),
              },
            }
          : one
            ? {
                key: "finish.one",
                args: { user: who, time, clue: clueValue(one) },
              }
            : {
                key: "finish.plain",
                args: { user: who, clue: clueValue(lastWord), time },
              },
      ],
    );
  }

  // Time order, then the lead-in's clamp over the final list: never before the pick before it,
  // never before 0, never after its own moment.
  picks.sort((a, b) => a.atSeconds - b.atSeconds);
  let floor = 0;
  return picks.map((p) => {
    const playFromSeconds = Math.min(
      p.atSeconds,
      Math.max(floor, p.playFromSeconds, 0),
    );
    floor = p.atSeconds;
    return { ...p, playFromSeconds };
  });
}

// ---- The rooms --------------------------------------------------------------------------

export interface EndgameFixture {
  readonly key: string;
  /** What this room is for, shown in the lab's select. */
  readonly note: string;
  readonly name: string;
  readonly puzzle: Puzzle;
  readonly members: readonly StackMember[];
  readonly keystrokes: KeystrokesResponse;
  readonly picks: readonly WirePick[];
  /** The finished board's letters, as the game view holds them. */
  readonly letters: ReadonlyMap<number, string>;
}

// Wire colours whose 24-bit value is the roster slot itself, so each person lands on a
// different identity colour (ui/identityRoster.ts buckets a wire colour modulo twelve).
const wireColor = (slot: number): string =>
  `#0000${slot.toString(16).padStart(2, "0")}`;
const SLOTS = [2, 1, 5, 3, 4, 8, 6, 9, 0, 7, 10, 11];

const P = (
  name: string,
  pace: number,
  slip: number,
  stomp: number,
  home: readonly [number, number],
  extra: Partial<Player> = {},
): Player => ({ name, pace, slip, stomp, home, ...extra });

function room(
  key: string,
  note: string,
  name: string,
  spec: Spec,
  want: readonly Middle[],
): EndgameFixture {
  const raw = simulate(spec);
  const keystrokes = project(raw, spec.solved);
  const letters = new Map<number, string>();
  for (const e of keystrokes.events) {
    if (e.value === null) letters.delete(e.cell);
    else letters.set(e.cell, e.value);
  }
  return {
    key,
    note,
    name,
    puzzle: spec.solved.puzzle,
    members: spec.players.map((p, i) => ({
      userId: userIdOf(i),
      name: p.name,
      initial: p.name.charAt(0),
      avatarUrl: null,
      color: wireColor(SLOTS[i % SLOTS.length] as number),
      connected: false,
      role: i === 0 ? "host" : "solver",
    })),
    keystrokes,
    picks: handPicks(raw, keystrokes, spec.solved, want),
    letters,
  };
}

let cache: EndgameFixture[] | null = null;

export function endgameFixtures(): readonly EndgameFixture[] {
  if (cache !== null) return cache;
  cache = [
    room(
      "four",
      "Four people, one sitting, a 9 minute silence, a rebus square",
      "Thursday four",
      {
        seed: 4104,
        solved: MOSAIC_15_FOUR,
        players: [
          P("Mara", 44, 0.22, 0.3, [0.2, 0.2], { rebus: true }),
          P("Ivo", 58, 0.34, 0.6, [0.25, 0.8]),
          P("Sena", 50, 0.16, 0.2, [0.8, 0.25]),
          P("Dario", 66, 0.28, 0.4, [0.8, 0.8], { joinAfter: 95 }),
        ],
        pauses: [{ atFill: 0.58, seconds: 544 }],
        eraseRate: 0.3,
        fixRate: 0.22,
      },
      ["silence", "run"],
    ),
    room(
      "five",
      "Five people, one sitting: the titles reveal's daily",
      "Friday five",
      {
        seed: 5505,
        solved: MOSAIC_15_FOUR,
        players: [
          P("Mara", 48, 0.22, 0.3, [0.2, 0.2]),
          P("Ivo", 58, 0.3, 0.5, [0.25, 0.8]),
          P("Sena", 52, 0.16, 0.2, [0.8, 0.25]),
          P("Dario", 64, 0.26, 0.4, [0.8, 0.8]),
          P("Lux", 60, 0.2, 0.3, [0.5, 0.5], { joinAfter: 120 }),
        ],
        pauses: [{ atFill: 0.62, seconds: 180 }],
        eraseRate: 0.25,
        fixRate: 0.2,
      },
      ["silence", "run"],
    ),
    room(
      "solo",
      "One person, the 5 by 5 starter with real clues",
      "Warm-up",
      {
        seed: 51,
        solved: STARTER_5,
        players: [P("Noor", 11, 0.3, 0, [0.5, 0.5])],
        fixRate: 0.5,
        eraseRate: 0.5,
      },
      [],
    ),
    room(
      "sittings",
      "Two people over two sittings, a day apart",
      "Sunday with Tomasz",
      {
        seed: 2202,
        solved: MOSAIC_15,
        players: [
          P("Tomasz", 62, 0.2, 0.3, [0.3, 0.3]),
          P("Aiko", 54, 0.12, 0.2, [0.7, 0.7], { rebus: true }),
        ],
        pauses: [
          { atFill: 0.31, seconds: 190 },
          { atFill: 0.52, seconds: 74400 },
          { atFill: 0.8, seconds: 260 },
        ],
        fixRate: 0.12,
        eraseRate: 0.2,
      },
      ["break", "run"],
    ),
    room(
      "seven",
      "Eight people, a 40 character name, seven picks of mixed kinds",
      "Friendsgiving table",
      {
        seed: 8808,
        solved: MOSAIC_15,
        players: [
          P(
            "Bartholomew Featherstonehaugh-Cholmondly",
            70,
            0.4,
            0.9,
            [0.5, 0.5],
          ),
          P("Jules", 52, 0.5, 0.95, [0.2, 0.5]),
          P("Mara", 60, 0.2, 0.6, [0.15, 0.15]),
          P("Ivo", 75, 0.28, 0.8, [0.2, 0.85]),
          P("Sena", 66, 0.16, 0.5, [0.85, 0.2]),
          P("Dario", 90, 0.3, 0.8, [0.85, 0.85], { joinAfter: 140 }),
          P("Lux", 80, 0.24, 0.7, [0.5, 0.15], { joinAfter: 300 }),
          P("Wen", 95, 0.2, 0.6, [0.5, 0.85], { joinAfter: 420 }),
        ],
        pauses: [{ atFill: 0.66, seconds: 150 }],
        fixRate: 0.4,
        eraseRate: 0.25,
      },
      ["silence", "wrong-letter", "written-over", "run", "check"],
    ),
    room(
      "long",
      "Six people, each with a long name: names that never fit one line",
      "Long names",
      {
        seed: 6606,
        solved: MOSAIC_15_FOUR,
        players: [
          P("Bartholomew Featherstonehaugh", 50, 0.22, 0.3, [0.2, 0.2]),
          P("Wilhelmina Cholmondeley", 58, 0.3, 0.5, [0.25, 0.8]),
          P("Maximiliana Wolfeschlegel", 52, 0.16, 0.2, [0.8, 0.25]),
          P("Ignatius Throckmorton-Vane", 64, 0.26, 0.4, [0.8, 0.8]),
          P("Persephone Marchbanks", 60, 0.2, 0.3, [0.5, 0.5]),
          P("Montgomery Abercrombie", 62, 0.24, 0.3, [0.5, 0.2], {
            joinAfter: 90,
          }),
        ],
        pauses: [{ atFill: 0.6, seconds: 160 }],
        eraseRate: 0.25,
        fixRate: 0.2,
      },
      ["silence", "run"],
    ),
    room(
      "big",
      "Eight people on a synthetic 21 by 21: 441 squares, the performance worst case",
      "The big one",
      {
        seed: 2121,
        solved: GRID_21,
        players: [
          P("Jules", 60, 0.85, 0.9, [0.2, 0.2]),
          P("Mara", 66, 0.7, 0.8, [0.2, 0.8]),
          P("Ivo", 80, 0.8, 0.9, [0.5, 0.5]),
          P("Sena", 70, 0.6, 0.7, [0.8, 0.2]),
          P("Dario", 90, 0.85, 0.9, [0.8, 0.8]),
          P("Lux", 85, 0.75, 0.8, [0.5, 0.15], { joinAfter: 120 }),
          P("Wen", 95, 0.75, 0.8, [0.5, 0.85], { joinAfter: 240 }),
          P("Aiko", 75, 0.7, 0.8, [0.35, 0.6], { joinAfter: 500 }),
        ],
        pauses: [{ atFill: 0.5, seconds: 320 }],
        fixRate: 0.6,
        eraseRate: 0.75,
      },
      ["written-over", "run"],
    ),
    room(
      "two",
      "Two people, one sitting: what each was like, with one other to read",
      "Sunday for two",
      {
        seed: 2262,
        solved: MOSAIC_15_FOUR,
        players: [
          P("Mara", 30, 0.2, 0.3, [0.5, 0.4]),
          P("Ivo", 34, 0.34, 0.5, [0.85, 0.85], { joinAfter: 260 }),
        ],
        pauses: [{ atFill: 0.55, seconds: 140 }],
        eraseRate: 0.3,
        fixRate: 0.2,
      },
      ["silence", "run"],
    ),
    room(
      "twelve",
      "Twelve people, as many as a room has colours for, one of them for a moment",
      "The whole office",
      {
        seed: 1212,
        solved: MOSAIC_15,
        players: [
          P("Mara", 80, 0.2, 0.3, [0.2, 0.2]),
          P("Ivo", 90, 0.3, 0.5, [0.25, 0.8]),
          P("Sena", 95, 0.16, 0.2, [0.8, 0.25]),
          P("Dario", 100, 0.26, 0.4, [0.8, 0.8]),
          P("Lux", 110, 0.2, 0.3, [0.5, 0.5]),
          P("Wen", 105, 0.2, 0.3, [0.5, 0.15], { joinAfter: 40 }),
          P("Aiko", 120, 0.1, 0.2, [0.15, 0.5], { joinAfter: 60 }),
          P("Bartholomew Featherstone", 98, 0.3, 0.6, [0.85, 0.5]),
          P("Noor", 115, 0.2, 0.3, [0.5, 0.85], { joinAfter: 90 }),
          P("Tomasz", 90, 0.24, 0.3, [0.35, 0.35], { joinAfter: 120 }),
          P("Jules", 100, 0.5, 0.8, [0.65, 0.65], { joinAfter: 150 }),
          P("Theo", 130, 0.2, 0.2, [0.7, 0.4], { joinAfter: 380 }),
        ],
        pauses: [{ atFill: 0.7, seconds: 90 }],
        eraseRate: 0.25,
        fixRate: 0.25,
      },
      ["silence", "run"],
    ),
  ];
  return cache;
}

export function endgameFixture(key: string): EndgameFixture {
  const all = endgameFixtures();
  return all.find((f) => f.key === key) ?? (all[0] as EndgameFixture);
}
