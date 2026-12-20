// The screening's composition (screening.ts): when the TV screens the room's replay, and which of
// its three pictures it shows, from the follower's view and the player's own snapshot. Pure.
import { Copy } from "@crossy/copy/web";
import type { RoomPlayback } from "@crossy/protocol";
import { describe, expect, it } from "vitest";
import { boardById } from "../../domain/boards";
import { moverWords, screeningShot, shownWordLines } from "./screening";

const room = (p: Partial<RoomPlayback> = {}): RoomPlayback => ({
  rev: 1,
  touchRev: 1,
  fp: "9-00000000",
  row: 0,
  state: "playing",
  by: "ada",
  ...p,
});
const view = (r: RoomPlayback | null, outOfDate = false) => ({
  room: r,
  outOfDate,
});
const at = (atEnd: boolean) => ({ atEnd });

describe("screeningShot", () => {
  it("§9a: rests on the finished board until someone in the room presses play", () => {
    expect(screeningShot(view(null), at(true))).toBeNull();
  });

  it("plays with the room, and pauses with it", () => {
    expect(screeningShot(view(room()), at(false))).toBe("playing");
    expect(screeningShot(view(room({ state: "paused" })), at(false))).toBe(
      "paused",
    );
  });

  it("sees the room out when the replay plays to its end", () => {
    expect(screeningShot(view(room()), at(true))).toBe("end");
  });

  it("§9a: a room paused on its end row is paused, not seen out: a word shown or closed there keeps the page up", () => {
    // Show on TV in a room nobody pressed starts on the end row, and Close is a paused press at
    // the same row: neither is the screening's end, so neither hands the TV to the finish.
    expect(screeningShot(view(room({ state: "paused" })), at(true))).toBe(
      "paused",
    );
    expect(
      screeningShot(
        view(room({ state: "paused", word: { dir: "down", num: 6 } })),
        at(true),
      ),
    ).toBe("paused");
  });

  it("does not screen a replay built differently from its own", () => {
    expect(screeningShot(view(room(), true), at(false))).toBeNull();
  });
});

describe("moverWords", () => {
  const nameOf = (id: string) => (id === "ada" ? "Ada" : null);
  it("names who moved the room, never the TV", () => {
    expect(
      moverWords({ userId: "ada", self: false, verb: "play" }, nameOf),
    ).toBe(Copy.remote.mover.them({ verb: "play", name: "Ada" }));
    expect(
      moverWords({ userId: "ada", self: false, verb: "moving" }, nameOf),
    ).toBe(Copy.remote.mover.them({ verb: "moving", name: "Ada" }));
  });

  it("says Someone for a member the room no longer lists", () => {
    expect(
      moverWords({ userId: "gone", self: false, verb: "pause" }, nameOf),
    ).toBe(
      Copy.remote.mover.them({ verb: "pause", name: Copy.remote.someone }),
    );
  });

  it("says nothing before anyone has moved it", () => {
    expect(moverWords(null, nameOf)).toBeNull();
  });
});

describe("shownWordLines", () => {
  const puzzle = boardById("mini").puzzle;
  const clue = puzzle.acrossClues[0]!;
  const nameOf = (id: string) => (id === "ada" ? "Ada Lovelace" : null);
  const shown = (by: string, num = clue.number, dir = "across" as const) => ({
    word: { dir, num },
    by,
    take: 1,
  });

  it("§9a: names the word and who showed it, never who solved it, with the clue as the subtitle", () => {
    const lines = shownWordLines(puzzle, shown("ada"), nameOf);
    expect(lines?.clue).toBe(clue);
    expect(lines?.label).toBe(
      Copy.solve.clueName({ number: clue.number, direction: "across" }),
    );
    expect(lines?.by).toBe(
      Copy.party.screening.shownBy({ name: "Ada Lovelace" }),
    );
    expect(lines?.subtitle).toBe(clue.text ?? "");
  });

  it("says Someone for a sender the room no longer lists", () => {
    expect(shownWordLines(puzzle, shown("gone"), nameOf)?.by).toBe(
      Copy.party.screening.shownBy({ name: Copy.remote.someone }),
    );
  });

  it("shows nothing for no word, or a word the puzzle does not have", () => {
    expect(shownWordLines(puzzle, null, nameOf)).toBeNull();
    expect(shownWordLines(puzzle, shown("ada", 999), nameOf)).toBeNull();
  });
});
