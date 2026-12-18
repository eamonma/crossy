// Prototype only (`?demo=titles`, `?demo=reveal`). The realistic rooms the reveal plays on: the
// voice sheet's seeded simulations (invented people, a five-person daily, a two-person daily, a
// mini, a solo daily, a room where one person barely played and one placed nothing, and a room
// with a wipe put back). rooms.json is what the server would send for each: GET
// /games/{id}/picks's body, picks and titles, plus who wrote each standing square and the last
// square. The picks were written by a script outside the app (the web may not import
// @crossy/endgame), from the engine on this branch.
//
// The titles are version 2's (ENDGAME.md section 5.9), written by hand: the simulations' logs
// were not kept, so the engine could not choose them again. Each room's reveal is a plausible
// one, at most its cap, played rarest last: its kinds and facts come from the room's own picks
// where they have one (Mara's burst, Dario's wipe, Bo and Ana's turns along 37 Down, everyone in
// 55 Across), the rest are invented to the shipped bars, and each lifts the squares of its own
// moment. What the engine chooses is pinned by vectors/endgame/titles, not by these.
//
// The simulation types its own placeholder letters; titles and picks never carry a letter
// (INV-6), so the boards here show the repo puzzles' own answers: the 15 by 15 mosaic and the 5 by
// 5 starter. Nothing here is a real game, name or letter.
import { endgameFixture } from "../endgameFixtures";
import { MOSAIC_LETTERS, MOSAIC_PUZZLE } from "../mosaicFixture";
import type { Puzzle } from "../../domain/types";
import type { WirePick } from "../../endgame/wire";
import type { StackMember } from "../../ui/primitives";
import type { WireTitles } from "./titlesWire";
import raw from "./rooms.json?raw";

interface RawRoom {
  readonly key: string;
  readonly label: string;
  readonly name: string;
  readonly puzzle: "mosaic" | "starter";
  readonly members: readonly { userId: string; name: string }[];
  readonly durationSeconds: number;
  readonly keystrokes: number;
  readonly lastCell: number;
  readonly writers: readonly [number, string][];
  readonly squaresEach: Readonly<Record<string, number>>;
  readonly body: {
    readonly pickerVersion: number;
    readonly picks: readonly WirePick[];
    readonly titles: WireTitles;
  };
}

export interface TitlesRoom {
  readonly key: string;
  /** What the room is, in plain words, for the picker. */
  readonly label: string;
  /** The room's own name, as the toolbar and the Rooms card show it. */
  readonly name: string;
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
  readonly writers: ReadonlyMap<number, string>;
  readonly members: readonly StackMember[];
  readonly picks: readonly WirePick[];
  readonly titles: WireTitles;
  /** The finish on the solve clock: the last pick's moment. */
  readonly finishSeconds: number;
  readonly lastCell: number;
  readonly squaresEach: Readonly<Record<string, number>>;
}

/** Wire colours whose 24-bit value is the roster slot, so each person lands on a different
 * identity colour (the review fixtures' rule, endgameFixtures.ts). */
const wireColor = (slot: number): string =>
  "#" + slot.toString(16).padStart(6, "0");
const SLOTS = [2, 1, 4, 5, 3, 8, 6, 9];

let cache: TitlesRoom[] | null = null;

export function titlesRooms(): readonly TitlesRoom[] {
  if (cache !== null) return cache;
  const starter = endgameFixture("solo");
  cache = (JSON.parse(raw) as RawRoom[]).map((r) => {
    const mosaic = r.puzzle === "mosaic";
    const puzzle = mosaic ? MOSAIC_PUZZLE : starter.puzzle;
    const picks = r.body.picks;
    return {
      key: r.key,
      label: r.label,
      name: r.name,
      puzzle,
      letters: mosaic ? MOSAIC_LETTERS : starter.letters,
      writers: new Map(r.writers),
      members: r.members.map((m, i) => ({
        userId: m.userId,
        name: m.name,
        initial: m.name.charAt(0),
        avatarUrl: null,
        color: wireColor(SLOTS[i % SLOTS.length] as number),
        connected: true,
        role: i === 0 ? "host" : "solver",
      })),
      picks,
      titles: r.body.titles,
      finishSeconds: picks[picks.length - 1]?.atSeconds ?? r.durationSeconds,
      lastCell: r.lastCell,
      squaresEach: r.squaresEach,
    };
  });
  return cache;
}

export function titlesRoom(key: string): TitlesRoom {
  const rooms = titlesRooms();
  return rooms.find((r) => r.key === key) ?? (rooms[0] as TitlesRoom);
}
