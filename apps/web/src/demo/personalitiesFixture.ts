// What everyone was like in the lab's synthetic rooms (`?demo=endgame&titles=1`), in the shape the picks
// route sends (PROTOCOL.md section 12). Fixture, never product: the web app holds no rules, so these are
// what the real ones (packages/endgame) gave these simulated logs, written down. A room whose log
// changes needs them worked out again.
import type { WirePersonality } from "../endgame/personalities/reader";
import type { EndgameFixture } from "./endgameFixtures";

type Args = Readonly<Record<string, unknown>>;
/** A roster place, the kind's key and its line's, and the line's values. */
type Row = readonly [number, string, string, Args];

const counted = (n: number): Args => ({
  count: { count: n },
  amount: { numeral: n },
});
const part = (some: number, all: number): Args => ({
  part: { number: some },
  count: { count: all },
});

const ROOMS: Readonly<Record<string, readonly Row[]>> = {
  four: [
    [0, "meddler", "line", counted(22)],
    [2, "metronome", "line", counted(3)],
    [1, "homebody", "line", part(36, 55)],
    [3, "lateBloomer", "line", part(13, 24)],
  ],
  five: [
    [2, "workhorse", "line", counted(52)],
    [3, "openingAct", "line", counted(12)],
    [0, "openingAct", "line", counted(12)],
    [1, "homebody", "line", part(25, 37)],
    [4, "meddler", "line", counted(14)],
  ],
  sittings: [
    [0, "metronome", "line", counted(5)],
    [1, "metronome", "line", counted(7)],
  ],
  seven: [
    [0, "openingAct", "line", counted(10)],
    [2, "earlyBird", "line", part(19, 35)],
    [3, "meddler", "line", counted(12)],
    [1, "meddler", "line", counted(10)],
    [4, "workhorse", "line", counted(38)],
    [5, "homebody", "line", part(14, 16)],
    [6, "meddler", "line", counted(10)],
    [7, "allRounder", "line", counted(6)],
  ],
  long: [
    [3, "openingAct", "line", counted(11)],
    [0, "homebody", "line", part(23, 35)],
    [2, "homebody", "line", part(21, 33)],
    [1, "homebody", "line", part(17, 28)],
    [4, "openingAct", "line", counted(13)],
    [5, "meddler", "line", counted(16)],
  ],
  big: [
    [0, "homebody", "line", part(29, 46)],
    [4, "homebody", "line", part(24, 35)],
    [3, "workhorse", "line", counted(74)],
    [1, "scribbler", "line", counted(178)],
    [2, "scribbler", "line", counted(181)],
    [5, "lateBloomer", "line", part(26, 49)],
    [6, "homebody", "line", part(17, 27)],
    [7, "wanderer", "line", part(17, 21)],
  ],
  two: [
    [0, "metronome", "line", counted(8)],
    [1, "topBilling", "line", counted(3)],
  ],
  twelve: [
    [0, "workhorse", "line", counted(29)],
    [2, "openingAct", "line", counted(16)],
    [1, "earlyBird", "line", part(7, 13)],
    [9, "workhorse", "line", counted(29)],
    [3, "homebody", "line", part(14, 18)],
    [6, "steadyHand", "line", counted(13)],
    [7, "steadyHand", "line", counted(16)],
    [5, "homebody", "line", part(6, 10)],
    [4, "meddler", "line", counted(5)],
    [10, "homebody", "line", part(9, 14)],
    [8, "meddler", "line", counted(3)],
    [
      11,
      "cameo",
      "line",
      { ...counted(1), clue: { clue: { number: 54, direction: "across" } } },
    ],
  ],
};

export function fixturePersonalities(f: EndgameFixture): WirePersonality[] {
  return (ROOMS[f.key] ?? []).map(([seat, kind, line, args]) => ({
    userId: f.members[seat]!.userId,
    name: { key: `${kind}.name`, args: {} },
    line: { key: `${kind}.${line}`, args },
  }));
}
