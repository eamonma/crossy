// The TV's page for a shown word (party/tv/WordPage.tsx), read through the follower: where the
// screening stands in the word's rows and on its tape, and who typed lately in the plain replay.
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../../demo/endgameFixtures";
import { buildPlayLog } from "../../endgame/playLog";
import { EndgamePlayer } from "../../endgame/player";
import { momentAt, tapeOf, typedWithin } from "./wordPage";
import { SCREENING, frameAt, screenWord } from "./wordScreening";

const f = endgameFixture("four");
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
    initialClue: null,
  },
  true,
  () => {},
);
// The word with the most rows, so its playhead crosses several.
const word = [...f.puzzle.acrossClues, ...f.puzzle.downClues]
  .map((w) => engine.partsOf(w))
  .sort((a, b) => b.rows.length - a.rows.length)[0]!;
const screening = screenWord(word);
const o = { reduced: false, again: false };
const triesFrom = SCREENING.openMs + SCREENING.leadMs;

describe("where the screening stands in the word's story", () => {
  it("rising and clearing, no row is playing and the tape has not moved", () => {
    const m = momentAt(word, screening, SCREENING.openMs / 2, o);
    expect(m.row).toBeNull();
    expect(m.head).toBe(0);
    expect(m.held).toBe(false);
  });

  it("through the tries, the row is the one the frame's step sits in, and only moves forward", () => {
    expect(word.rows.length).toBeGreaterThan(1);
    let last = -1;
    for (let ms = triesFrom; ms < triesFrom + screening.triesMs; ms += 50) {
      const m = momentAt(word, screening, ms, o);
      expect(m.frame).toEqual(frameAt(screening, ms, o));
      if (m.row === null) continue;
      expect(m.row).toBeGreaterThanOrEqual(last);
      expect(m.played).toBe(m.row);
      last = m.row;
    }
    expect(last).toBe(word.rows.length - 1);
  });

  it("Story's marked row: from the tries' first frame the go about to play is marked, before its first keystroke lands", () => {
    // Story marks the row a run stands in until it lands its first keystroke (goTap markedRow).
    const first = screening.clock.lands(0)[0]!;
    expect(first).toBeGreaterThan(0);
    const m = momentAt(word, screening, triesFrom + 1, o);
    expect(m.frame.phase).toBe("tries");
    expect(m.frame.step).toBe(0);
    expect(m.row).toBe(0);
    expect(m.played).toBe(0);
  });

  it("held, the word is whole: no row playing, every row played, the tape run out", () => {
    const m = momentAt(word, screening, triesFrom + screening.triesMs + 10, o);
    expect(m.held).toBe(true);
    expect(m.row).toBeNull();
    expect(m.played).toBe(word.rows.length);
    expect(m.head).toBe(screening.keys.length + 1);
  });

  it("shown again, the tries start without the rise", () => {
    const again = { reduced: false, again: true };
    expect(
      momentAt(word, screening, SCREENING.leadMs + 1, again).frame.phase,
    ).toBe("tries");
  });
});

describe("the tape in TV units", () => {
  it("one tick a keystroke, left to right, inside the width it is given", () => {
    const tape = tapeOf(word, screening, 40);
    expect(tape.ticks).toHaveLength(screening.keys.length);
    tape.ticks.forEach((t, i) => {
      if (i > 0) expect(t.x).toBeGreaterThan(tape.ticks[i - 1]!.x);
    });
    expect(tape.width).toBeLessThanOrEqual(40 + 1e-9);
    // Run out, the playhead stands past the last tick.
    expect(tape.x(screening.keys.length + 1)).toBeGreaterThanOrEqual(
      tape.ticks.at(-1)!.x,
    );
  });
});

describe("who typed lately, for the plain replay's cast key", () => {
  it("everyone who typed in the half minute of solve clock up to the board's moment, no one after", () => {
    const log = buildPlayLog(f.keystrokes);
    const at = log.events[Math.floor(log.events.length / 2)]!.atSeconds;
    const lit = typedWithin(log, at);
    const want = new Set(
      log.events
        .filter((e) => e.atSeconds <= at && e.atSeconds > at - 30)
        .map((e) => e.userId),
    );
    expect(lit).toEqual(want);
    expect(lit.size).toBeGreaterThan(0);
    expect(typedWithin(log, -1).size).toBe(0);
  });
});
