// The controller's reaction target at rest (iOS EndgameReactions rule 4): with nothing lit, a
// reaction lands on the moment's word, the nearest row at or above the line that lights squares,
// never an arbitrary square.
import { describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { buildPlayLog } from "./playLog";
import { EndgamePlayer, GLIDE } from "./player";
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
    engine: new EndgamePlayer(room, false, (emoji, cell) => {
      sent.push([emoji, cell]);
    }),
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

/** Drive the player's clock: a frame at `ms`. */
function at(
  engine: EndgamePlayer,
  clock: { mockReturnValue(v: number): unknown },
  ms: number,
) {
  clock.mockReturnValue(ms);
  (engine as unknown as { tick(): void }).tick();
  return engine.frame();
}

/** Play on from now for `seconds`, a frame every 50 ms: the caption rows seen. */
function watch(
  engine: EndgamePlayer,
  clock: { mockReturnValue(v: number): unknown },
  from: number,
  seconds: number,
): Set<number> {
  const seen = new Set<number>();
  for (let ms = from; ms <= from + seconds * 1000; ms += 50) {
    const f = at(engine, clock, ms);
    if (f.caption) seen.add(f.caption.row);
    for (const r of f.litRows) seen.add(r);
  }
  return seen;
}

const pickRow = (engine: EndgamePlayer, kind: string): number =>
  engine.rows.findIndex((r) => r.kind === "pick" && r.pick.pick.kind === kind);

describe("rewind is honest (ENDGAME-SURFACE.md 2.8)", () => {
  it("pressing play at rest on a moment's row replays it from just before its start", () => {
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      const { engine } = controller();
      const run = pickRow(engine, "run");
      engine.browse(run, false);
      const rest = engine.frame().pos;
      engine.toggle();
      expect(engine.getSnapshot().playing).toBe(true);
      // The board goes back to the moment's lead-in, before it opens.
      const back = at(engine, clock, 1000 + GLIDE * 1000);
      const start = engine.timelineOf().openOf(run)!;
      expect(back.pos).toBeLessThan(start);
      expect(back.pos).toBeLessThan(rest);
      expect(watch(engine, clock, 1000 + GLIDE * 1000, 6)).toContain(run);
    } finally {
      clock.mockRestore();
    }
  });

  it("a play driven through the handle from a moment's row plays on from there, and the moment it stands on is passed", () => {
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      const { engine } = controller();
      const run = pickRow(engine, "run");
      engine.handle.seek(run, false);
      const rest = engine.frame().pos;
      engine.handle.play();
      expect(at(engine, clock, 1100).pos).toBeGreaterThanOrEqual(rest);
      expect(watch(engine, clock, 1100, 6)).not.toContain(run);
    } finally {
      clock.mockRestore();
    }
  });

  it("a rewind to after a moment, then play, shows nothing for it", () => {
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      const { engine } = controller();
      const run = pickRow(engine, "run");
      engine.browse(run + 1, false);
      engine.toggle();
      expect(watch(engine, clock, 1000, 8)).not.toContain(run);
    } finally {
      clock.mockRestore();
    }
  });

  it("a rewind to before a moment, then play, crosses it, so it plays", () => {
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      const { engine } = controller();
      const run = pickRow(engine, "run");
      const before = run - 2;
      expect(engine.rows[before]?.kind).toBe("word");
      engine.browse(before, false);
      engine.toggle();
      expect(watch(engine, clock, 1000, 8)).toContain(run);
    } finally {
      clock.mockRestore();
    }
  });
});

describe("the board in play (ENDGAME-SURFACE.md 2.8)", () => {
  it("no veil while playing: the outline is the highlight; the veil is for a moment stopped on", () => {
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      const { engine } = controller();
      const run = pickRow(engine, "run");
      engine.browse(run, false);
      const rest = engine.spotlight(engine.frame());
      expect(rest.cells?.length).toBeGreaterThan(0);
      expect(rest.veil).toBe(true);
      engine.toggle();
      let seen = false;
      for (let ms = 1000; ms < 9000; ms += 50) {
        const f = at(engine, clock, ms);
        const spot = engine.spotlight(f);
        if (f.playing && spot.cells !== null) {
          seen = true;
          expect(spot.veil).toBe(false);
        }
      }
      expect(seen).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });

  it("a run's outline grows as its squares land, and its count ticks up to what was sent", () => {
    const clock = vi.spyOn(performance, "now");
    try {
      clock.mockReturnValue(1000);
      const { engine } = controller();
      const run = pickRow(engine, "run");
      const row = engine.rows[run]!;
      if (row.kind !== "pick") throw new Error("expected a pick");
      engine.browse(run, false);
      engine.toggle();
      const sizes: number[] = [];
      const texts = new Set<string>();
      for (let ms = 1000; ms < 9000; ms += 25) {
        const f = at(engine, clock, ms);
        if (f.caption?.row !== run || !f.caption.reading) continue;
        sizes.push(engine.spotlight(f).cells?.length ?? 0);
        texts.add(engine.toldText(run, f.pos)?.text ?? "");
      }
      expect(sizes[0]).toBe(1);
      expect(sizes[sizes.length - 1]).toBe(row.pick.pick.cells.length);
      for (let i = 1; i < sizes.length; i++)
        expect(sizes[i]).toBeGreaterThanOrEqual(sizes[i - 1]!);
      // Several counts on the way, ending on the sentence as sent.
      expect(texts.size).toBeGreaterThan(3);
      expect(texts).toContain(row.pick.text);
    } finally {
      clock.mockRestore();
    }
  });

  it("a moment stands the time its words take: a phone's one line, a desktop's whole caption", () => {
    const { engine } = controller();
    const quiet = () =>
      engine.timelineOf().captions.find((c) => {
        const row = engine.rows[c.row];
        return row?.kind === "pick" && row.pick.pick.kind === "silence";
      })!;
    // "Nobody typed for 9:04." and the sentence after it: a desktop says both.
    const desk = quiet().read;
    engine.setPhone(true);
    const phone = quiet().read;
    expect(phone).toBeLessThan(desk);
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
