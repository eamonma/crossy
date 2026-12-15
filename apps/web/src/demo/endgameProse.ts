// Clue prose for the endgame lab's synthetic rooms (`?demo=endgame&prose=1`), whose grids carry
// none: the worst cases a clue list has to carry. A clue long enough to wrap three lines in a
// column, cross-references, a starred set and its revealer, an italic run, two-letter answers with
// two-word clues, and the 21 by 21. Only `text` (and one clue's runs) is laid over the grid; the
// keystrokes and picks are untouched. Invented, no real game data.
import type { Clue, Puzzle } from "../domain/types";

const ACROSS_15 = new Map<number, string>([
  [1, "Flat-topped rise in the desert"],
  [5, "Final frontier, per a 1966 opening narration"],
  [10, "What the dial of an old clock radio does in the dark"],
  [14, "Air about a person"],
  [15, "Glint off a chrome tailfin"],
  [16, "Sign gas that burns red-orange"],
  [17, "Canyon reply"],
  [
    18,
    "Charles and Ray, whose 1956 lounge chair and ottoman began as a birthday present for the director Billy Wilder and has stayed in production, almost unchanged, ever since",
  ],
  [19, "Hang overhead, menacingly"],
  [20, "Charged particle"],
  [21, "Panton's pendant lamps, often"],
  [22, "Shade tree on Main Street"],
  [24, "Opposite of yes"],
  [25, "*Milky Way, for one"],
  [26, "Path around the sun"],
  [28, "18-Across, minus its last letter"],
  [31, "Night watcher with big eyes"],
  [32, "Stellar nursery"],
  [33, "Breathe it in"],
  [34, "*Point of light in the night"],
  [35, "With 49-Across, two things people wish on"],
  [36, "Awake"],
  [37, "It waxes and wanes"],
  [38, "Unbridled joy"],
  [39, "Greek M"],
  [41, "Of the 37-Across"],
  [43, "“Nessun dorma,” from Turandot"],
  [44, "Something precious"],
  [45, "Home to the answers of the starred clues"],
  [46, "Star at the center"],
  [47, "Moon, in Latin"],
  [48, "Move with no effort at all"],
  [49, "See 35-Across"],
  [51, "Sigh of relief"],
  [52, "Path of a thrown ball"],
  [54, "October birthstone"],
  [55, "Mare, on the 37-Across"],
  [58, "1-Across, again"],
  [60, "Heard, not seen"],
  [62, "10-Across, a second time"],
  [63, "Halo"],
  [64, "Desert tables"],
  [65, "Las Vegas light"],
  [66, "Repeat performance?"],
  [67, "Jury, or a board of experts"],
  [68, "Weaver's frame"],
]);

const POOL = [
  "Spot for a pot",
  "Bit of a bit",
  "Before, poetically",
  "Fizzy drink, in Ohio",
  "Like a well-kept secret",
  "Corner piece",
  "Unit of resistance",
  "Small amount",
  "Tide's partner",
  "Reverse, on a tape deck",
  "Pal of Pooh",
  "Barely beat",
  "Shirt size",
  "Part of a play",
  "Tiny bit of work",
  "Chess piece that moves in an L",
  "Golfer's peg",
  "Long, long time",
  "Ocean motion",
  "Took a seat",
  "Owned",
  "Crafty",
  "Picnic pest",
  "Lyric poem",
  "Sound of a sigh",
  "Moved like a cat",
  "Quick look",
  "Tip of a pen",
  "Not quite closed",
  "Pie ___ mode",
  "Light touch",
  "Low card",
  "Be in debt",
  "Hot spring",
  "Make a wish",
  "Nap spot",
];

/** Italic runs for the opera clue: the run texts concatenate back to `text`, as the server's do. */
function withRuns(clue: Clue): Clue {
  if (!clue.text?.includes("Turandot")) return clue;
  const text = clue.text;
  const at = text.indexOf("Turandot");
  return {
    ...clue,
    runs: [
      { t: text.slice(0, at) },
      { t: "Turandot", s: ["i"] },
      { t: text.slice(at + "Turandot".length) },
    ],
  };
}

/** The puzzle with clue prose over its grid. */
export function withProse(p: Puzzle): Puzzle {
  const big = p.cols > 15;
  return {
    ...p,
    acrossClues: p.acrossClues.map((c, i) =>
      withRuns({
        ...c,
        text: big
          ? i === 9
            ? (ACROSS_15.get(18) as string)
            : i === 14
              ? `With ${p.acrossClues[20]?.number ?? 1}-Across, a pair of Panton chairs`
              : (POOL[(i * 7) % POOL.length] as string)
          : (ACROSS_15.get(c.number) ?? "Space-age word"),
      }),
    ),
    downClues: p.downClues.map((c, i) => ({
      ...c,
      text: POOL[i % POOL.length] ?? "Short word",
    })),
  };
}
