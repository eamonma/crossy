// The clue list in the endgame room, as iOS has it (EndgameClueList.swift): every clue at full
// strength, the word open in Story the one current row, and a chosen clue opens that word by its
// clue, never by a square.
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { buildPlayLog } from "./playLog";
import { EndgamePlayer } from "./player";
import type { PlayerRoom } from "./player";
import { heldFrame, sheetFrame, sheetMarks } from "./clueSheet";

function engine(): EndgamePlayer {
  const f = endgameFixture("four");
  const room: PlayerRoom = {
    puzzle: f.puzzle,
    members: f.members.map(({ userId, name, color }) => ({
      userId,
      name,
      color,
    })),
    log: buildPlayLog(f.keystrokes),
    finished: f.keystrokes.rows,
    picks: f.picks,
    words: [...f.puzzle.acrossClues, ...f.puzzle.downClues],
  };
  return new EndgamePlayer(room, false, () => {});
}

describe("the sheet's marks", () => {
  it("marks no row when no word is open: the endgame shows no cursor", () => {
    expect(sheetMarks(null)).toEqual({
      activeAcross: null,
      activeDown: null,
      currentDirection: "across",
    });
  });

  it("marks the word open in Story as the current row, on its own axis only", () => {
    expect(sheetMarks({ number: 5, direction: "down" })).toEqual({
      activeAcross: null,
      activeDown: 5,
      currentDirection: "down",
    });
    expect(sheetMarks({ number: 7, direction: "across" })).toEqual({
      activeAcross: 7,
      activeDown: null,
      currentDirection: "across",
    });
  });
});

describe("choosing a clue", () => {
  it("opens that word's Story, by its clue", () => {
    const e = engine();
    const clue = e.room.puzzle.downClues[1]!;
    expect(e.openClue(clue)).toBe(true);
    expect(e.getSnapshot().storyKey).toBe(`${clue.number}-${clue.direction}`);
    expect(e.story?.parts.word.cells).toEqual(clue.cells);
  });

  it("from an open word, moves Story to the chosen one", () => {
    const e = engine();
    const [first, second] = e.room.puzzle.acrossClues;
    e.openClue(first!);
    e.openClue(second!);
    expect(e.getSnapshot().storyKey).toBe(
      `${second!.number}-${second!.direction}`,
    );
  });

  it("pauses play, and play resumes when the word closes, as a board tap does", () => {
    const e = engine();
    e.play();
    e.openClue(e.room.puzzle.acrossClues[0]!);
    expect(e.getSnapshot().playing).toBe(false);
    e.closeWord();
    expect(e.getSnapshot().playing).toBe(true);
  });

  it("opens nothing for a clue the room does not hold", () => {
    const e = engine();
    expect(e.openClue({ number: 999, direction: "down" })).toBe(false);
    expect(e.getSnapshot().storyKey).toBeNull();
  });
});

describe("where the sheet rests", () => {
  const column = { left: 836, top: 98, width: 444, height: 622 };

  it("on a desktop, stands in the column's frame, so the board stays whole", () => {
    expect(sheetFrame(true, column)).toEqual(column);
  });

  it("on a phone, is the solving room's sheet: no frame of its own", () => {
    expect(sheetFrame(false, column)).toBeNull();
  });

  it("with no column drawn, has no frame", () => {
    expect(sheetFrame(true, null)).toBeNull();
  });
});

describe("the column's frame through the sheet's life", () => {
  const column = { left: 820, top: 98, width: 603, height: 702 };
  const narrower = { left: 900, top: 98, width: 523, height: 702 };

  it("through the close, holds the frame the sheet stood in, so it leaves the way it came", () => {
    // Dropped on close, the frame left the sheet in the phone's form for its whole exit: full
    // width, from the foot, over a grey scrim.
    expect(heldFrame(column, { kind: "close" })).toEqual(column);
  });

  it("takes each measure while open, the window's changes included", () => {
    expect(heldFrame(null, { kind: "measure", box: column })).toEqual(column);
    expect(heldFrame(column, { kind: "measure", box: narrower })).toEqual(
      narrower,
    );
  });

  it("with no column drawn, has no frame", () => {
    expect(heldFrame(column, { kind: "measure", box: null })).toBeNull();
  });
});
