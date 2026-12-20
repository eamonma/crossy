// Titles for the endgame lab's synthetic rooms (`?demo=endgame&titles=1`), in the shape the picks
// route sends (ENDGAME.md section 7.2, `titles`). Fixture, never product: the server chooses a
// room's titles and their words; here a handful are hand-rolled from the simulated log so the
// reveal has a feat, a moment for two, one for three, the room's own moments (the full house too,
// in a room of six or more) and the closer, in playing order, the rarest last. None of its choices are the titles rule's.
import type { WireTitle } from "../endgame/titles/reader";
import type { EndgameFixture } from "./endgameFixtures";

const clue = (number: number, direction: "across" | "down") => ({
  clue: { number, direction },
});

/** Each person's squares, in the order they first put them right. */
function owned(f: EndgameFixture): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const ev of f.keystrokes.events) {
    if (!ev.first) continue;
    const list = out.get(ev.userId) ?? [];
    list.push(ev.cell);
    out.set(ev.userId, list);
  }
  return out;
}

export function fixtureTitles(f: EndgameFixture): WireTitle[] {
  const ids = f.members.map((m) => m.userId);
  const mine = owned(f);
  const of = (i: number, n: number, from = 0): number[] =>
    (mine.get(ids[i] ?? "") ?? []).slice(from, from + n);
  const words = [...f.puzzle.acrossClues, ...f.puzzle.downClues].filter(
    (c) => c.cells.length >= 4,
  );
  const across = words.filter((c) => c.direction === "across");
  const down = words.filter((c) => c.direction === "down");
  const lastEvent = f.keystrokes.events.at(-1);
  const last = lastEvent?.cell ?? 0;
  const closing =
    across.find((c) => c.cells.includes(last)) ?? across[0] ?? words[0];
  const seesaw = across[Math.floor(across.length / 2)] ?? words[0];
  const potluck = down[Math.floor(down.length / 3)] ?? words[0];
  const at = (share: number) => f.keystrokes.durationSeconds * share;

  if (ids.length === 1)
    return [
      {
        kind: "sprinter",
        userIds: [ids[0]!],
        atSeconds: at(0.3),
        cells: of(0, 6, 4),
        name: { key: "sprinter.name", args: {} },
        line: {
          key: "sprinter.line",
          args: {
            count: { count: 9 },
            amount: { numeral: 9 },
            span: { duration: 14.2 },
          },
        },
      },
      {
        kind: "slow-burn",
        userIds: [],
        atSeconds: at(0.9),
        cells: [],
        name: { key: "slowBurn.name", args: {} },
        line: {
          key: "slowBurn.line",
          args: { span: { duration: f.keystrokes.durationSeconds } },
        },
      },
    ];

  return [
    {
      kind: "proofreader",
      userIds: [ids[0]!],
      atSeconds: at(0.2),
      cells: of(0, 5, 6),
      name: { key: "proofreader.name", args: {} },
      line: {
        key: "proofreader.line",
        args: { count: { count: 6 }, amount: { numeral: 6 } },
      },
    },
    {
      kind: "seesaw",
      userIds: [ids[1]!, ids[2]!],
      atSeconds: at(0.45),
      cells: [...(seesaw?.cells ?? [])],
      name: { key: "seesaw.name", args: {} },
      line: {
        key: "seesaw.line",
        args: {
          count: { count: 4 },
          amount: { numeral: 4 },
          ...(seesaw ? { clue: clue(seesaw.number, "across") } : {}),
        },
      },
    },
    {
      kind: "potluck",
      userIds: [ids[0]!, ids[3]!, ids[4] ?? ids[2]!],
      atSeconds: at(0.6),
      cells: [...(potluck?.cells ?? [])],
      name: { key: "potluck.name", args: {} },
      line: {
        key: "potluck.lineOneEach",
        args: potluck ? { clue: clue(potluck.number, "down") } : {},
      },
    },
    // Six or more of us: the full house, each person's first square in the order they got in.
    ...(mine.size >= 6
      ? [
          {
            kind: "full-house",
            userIds: [],
            atSeconds: f.keystrokes.durationSeconds,
            cells: [...mine.values()].map((cells) => cells[0]!),
            name: { key: "fullHouse.name", args: {} },
            line: {
              key: "fullHouse.line",
              args: {
                count: { count: mine.size },
                amount: { numeral: mine.size },
              },
            },
          },
        ]
      : []),
    {
      kind: "hunt",
      userIds: [],
      atSeconds: at(0.97),
      cells: of(3, 4, 10),
      name: { key: "hunt.name", args: {} },
      line: {
        key: "hunt.line",
        args: {
          count: { count: 4 },
          amount: { numeral: 4 },
          span: { duration: 118 },
        },
      },
    },
    {
      kind: "closer",
      userIds: [lastEvent?.userId ?? ids.at(-1)!],
      atSeconds: f.keystrokes.durationSeconds,
      cells: [last],
      name: { key: "closer.name", args: {} },
      line: {
        key: "closer.line",
        args: {
          ...(closing ? { clue: clue(closing.number, "across") } : {}),
          span: { duration: 121 },
        },
      },
    },
  ];
}
