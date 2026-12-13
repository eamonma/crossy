// The controller's reaction target at rest (iOS EndgameReactions rule 4): with nothing lit, a
// reaction lands on the moment's word, the nearest row at or above the line that lights squares,
// never an arbitrary square.
import { describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { Timeline } from "./clock";
import { buildPlayLog } from "./playLog";
import { EndgamePlayer } from "./player";
import type { PlayerRoom } from "./player";

function controller(initialClue: PlayerRoom["initialClue"] = null): {
  engine: EndgamePlayer;
  sent: [string, number][];
} {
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
    initialClue,
  };
  const sent: [string, number][] = [];
  return {
    engine: new EndgamePlayer(room, false, (emoji, cell) =>
      sent.push([emoji, cell]),
    ),
    sent,
  };
}

describe("reaction target", () => {
  it("at rest on the finish, lands on the last row that lit squares", () => {
    const { engine } = controller();
    const lastLit = [...engine.rows.keys()]
      .reverse()
      .find((i) => engine.litCells(i).length > 0) as number;
    const cells = engine.litCells(lastLit);
    expect(cells).toContain(engine.reactionTarget());
  });

  it("sends through the room's path, to the target, and closes the fan", () => {
    const { engine, sent } = controller();
    engine.openFan("transport");
    const target = engine.getSnapshot().ring;
    engine.react("🎉");
    expect(sent).toEqual([["🎉", target]]);
    expect(engine.getSnapshot().fan).toBeNull();
    expect(engine.getSnapshot().ring).toBeNull();
  });
});

const key = (c: { number: number; direction: string } | null | undefined) =>
  c ? `${c.number}${c.direction}` : null;

function whiteCells(engine: EndgamePlayer): number[] {
  const { cols, rows, blocks } = engine.room.puzzle;
  return Array.from({ length: cols * rows }, (_, i) => i).filter(
    (i) => !blocks.has(i),
  );
}

describe("a click and its preview are one rule", () => {
  it("previews exactly the word a click opens, square by square, through runs of clicks", () => {
    const { engine } = controller();
    const cells = whiteCells(engine);
    // The same square twice (the crossing word), a neighbour, then back: every rule of the
    // board-tap order gets exercised, and before every click the preview is read first.
    for (const cell of cells.filter((_, i) => i % 7 === 0)) {
      engine.closeWord();
      const run = [
        cell,
        cell,
        cells[(cells.indexOf(cell) + 1) % cells.length]!,
        cell,
      ];
      for (const c of run) {
        const preview = engine.actionAt(c);
        engine.tapSquare(c);
        expect(preview?.kind).toBe("open");
        if (preview?.kind === "open")
          expect(key(engine.story?.parts.word)).toBe(key(preview.word));
      }
    }
  });

  it("previews no word over a black square, and a click there opens none", () => {
    const { engine } = controller();
    const block = [...engine.room.puzzle.blocks][0]!;
    expect(engine.actionAt(block)).toBeNull();
    engine.tapSquare(block);
    expect(engine.story).toBeNull();
  });

  it("during play a click opens the word it previews: play pauses, and resumes when the word closes", () => {
    const { engine } = controller();
    engine.play();
    const cell = whiteCells(engine)[3]!;
    const preview = engine.actionAt(cell);
    expect(preview?.kind).toBe("open");
    engine.tapSquare(cell);
    if (preview?.kind === "open")
      expect(key(engine.story?.parts.word)).toBe(key(preview.word));
    expect(engine.getSnapshot().playing).toBe(false);
    engine.closeWord();
    expect(engine.story).toBeNull();
    expect(engine.getSnapshot().playing).toBe(true);
  });

  it("during play the pointer's square previews the word a click opens, for the board and the band", () => {
    const { engine } = controller();
    engine.play();
    const cell = whiteCells(engine)[10]!;
    const preview = engine.actionAt(cell);
    engine.point(cell);
    if (preview?.kind !== "open") throw new Error("expected a word");
    expect(engine.getSnapshot().previewCells).toEqual([...preview.word.cells]);
    expect(engine.getSnapshot().band).toBe(key(preview.word));
  });

  it("a click during play never moves the play on: the board stands where it was paused", () => {
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      const { engine } = controller();
      engine.play();
      // Twenty seconds in, between two captions.
      clock.mockReturnValue(21_000);
      const before = engine.frame().pos;
      expect(before).toBeGreaterThan(1);
      engine.tapSquare(whiteCells(engine)[3]!);
      // Paused where it stood, not carried to the next caption.
      expect(engine.frame().pos).toBeCloseTo(before, 6);
    } finally {
      clock.mockRestore();
    }
  });

  it("puts the previewed word's squares and name on the snapshot, for the board and the band", () => {
    const { engine } = controller();
    const cell = whiteCells(engine)[10]!;
    const preview = engine.actionAt(cell);
    engine.point(cell);
    const snap = engine.getSnapshot();
    if (preview?.kind !== "open") throw new Error("expected a word");
    expect(snap.previewCells).toEqual([...preview.word.cells]);
    expect(snap.band).toBe(key(preview.word));
    engine.point(null);
    expect(engine.getSnapshot().previewCells).toBeNull();
  });
});

describe("two captions at once (seams.ts COLLISION)", () => {
  /** A demo room whose play pairs two captions, and the play second the second appears. */
  function paired(): { engine: EndgamePlayer; u: number } {
    for (const name of ["four", "seven", "sittings", "big", "solo"]) {
      const f = endgameFixture(name);
      const engine = new EndgamePlayer(
        {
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
        },
        false,
        () => {},
      );
      const tl = new Timeline(engine.rows, engine.log);
      const c = tl.collisions.find((c) => c.paired);
      const second = tl.captions.find((k) => k.row === c?.row);
      if (c && second) return { engine, u: second.at + 0.05 };
    }
    throw new Error("no demo room pairs two captions");
  }

  it("the frame carries both captions in their own halves, and the board lights both rows", () => {
    const { engine, u } = paired();
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      engine.play();
      clock.mockReturnValue(1000 + u * 1000);
      const f = engine.frame();
      expect(f.caption).not.toBeNull();
      expect(f.partner).not.toBeNull();
      expect(f.partner!.slot).not.toBe(f.caption!.slot);
      expect(f.litRows).toHaveLength(2);
      const cells = engine.spotlight(f).cells ?? [];
      for (const row of f.litRows)
        for (const cell of engine.litCells(row)) expect(cells).toContain(cell);
      // The snapshot a render reads names both, each with its half.
      engine.point(null);
      engine.point(0);
      const snap = engine.getSnapshot();
      expect(snap.captionIndex).toBe(f.caption!.index);
      expect(snap.partnerIndex).toBe(f.partner!.index);
      expect(snap.partnerSlot).toBe(f.partner!.slot);
      expect(snap.captionSlot).toBe(f.caption!.slot);
    } finally {
      clock.mockRestore();
    }
  });
});

describe("the toolbar's clock", () => {
  it("at rest on the finished board leaves the room's own final time", () => {
    const { engine } = controller();
    expect(engine.pillSeconds()).toBeNull();
  });

  it("stepped back to a moment, reads that moment's solve time", () => {
    const { engine } = controller();
    engine.step(-1, false);
    const f = engine.frame();
    expect(engine.pillSeconds()).toBe(Math.floor(f.clock));
    expect(engine.pillSeconds()).toBeLessThan(
      engine.log.toSeconds(engine.log.count),
    );
  });

  it("in Story, reads the time of the keystroke the word stands at", () => {
    const { engine } = controller();
    const word = engine.order[0]!;
    engine.openWord(word);
    engine.storyScrub(1);
    const parts = engine.story!.parts;
    expect(engine.pillSeconds()).toBe(
      Math.floor(parts.story.keys[0]!.atSeconds),
    );
  });
});

describe("the band", () => {
  it("starts on the clue the solve ended on", () => {
    const { engine } = controller({ number: 1, direction: "down" });
    expect(engine.getSnapshot().band).toBe("1down");
  });

  it("names the open word in Story, and keeps it when Story closes at rest on the finish", () => {
    const { engine } = controller({ number: 1, direction: "down" });
    const word = engine.order[2]!;
    engine.openWord(word);
    expect(engine.getSnapshot().band).toBe(key(word));
    engine.closeWord();
    expect(engine.getSnapshot().band).toBe(key(word));
  });
});

describe("Story's pager", () => {
  it("moves to the next word in clue order, not the order the log met them", () => {
    const { engine } = controller();
    const down = [...engine.room.puzzle.downClues].sort(
      (a, b) => a.number - b.number,
    );
    if (down.length < 2) return;
    engine.openWord(down[0]!);
    engine.moveWord(1);
    expect(key(engine.story?.parts.word)).toBe(key(down[1]));
  });
});
