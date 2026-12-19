// Prototype, throwaway: the rooms the titles-after directions are judged on. Fixture only; the
// server chooses a real room's titles. Four cases from the brief: five titles, one, a title
// shared by two, and the fixtures' longest name holding titles.
import type { WireTitle } from "../../endgame/titles/reader";
import { endgameFixture } from "../endgameFixtures";
import type { EndgameFixture } from "../endgameFixtures";
import { fixtureTitles } from "../titlesFixture";

export interface ProtoRoom {
  readonly key: string;
  readonly label: string;
  readonly fixture: EndgameFixture;
  readonly titles: readonly WireTitle[];
}

function shared(f: EndgameFixture): WireTitle[] {
  const ids = f.members.map((m) => m.userId);
  const word =
    f.puzzle.acrossClues.find((c) => c.cells.length >= 6) ??
    f.puzzle.acrossClues[0]!;
  return [
    {
      kind: "seesaw",
      userIds: [ids[0]!, ids[1]!],
      atSeconds: f.keystrokes.durationSeconds * 0.4,
      cells: [...word.cells],
      name: { key: "seesaw.name", args: {} },
      line: {
        key: "seesaw.line",
        args: {
          count: { count: 5 },
          amount: { numeral: 5 },
          clue: { clue: { number: word.number, direction: "across" } },
        },
      },
    },
  ];
}

let cache: ProtoRoom[] | null = null;

export function protoRooms(): readonly ProtoRoom[] {
  if (cache) return cache;
  const five = endgameFixture("five");
  const four = endgameFixture("four");
  const sittings = endgameFixture("sittings");
  const seven = endgameFixture("seven");
  cache = [
    {
      key: "five",
      label: "Five titles",
      fixture: five,
      titles: fixtureTitles(five),
    },
    {
      key: "one",
      label: "One title",
      fixture: four,
      titles: fixtureTitles(four).slice(-1),
    },
    {
      key: "shared",
      label: "Shared title",
      fixture: sittings,
      titles: shared(sittings),
    },
    {
      key: "longest",
      label: "Longest name",
      fixture: seven,
      titles: fixtureTitles(seven),
    },
  ];
  return cache;
}

export function protoRoom(key: string | null): ProtoRoom {
  const all = protoRooms();
  return all.find((r) => r.key === key) ?? all[0]!;
}
