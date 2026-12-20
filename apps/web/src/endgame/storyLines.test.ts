// Story's two lines of facts about a word, shared by the phone's word view (EndgameColumn) and
// the party TV's page, so the two can never say different things about one word.
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { buildPlayLog } from "./playLog";
import { EndgamePlayer } from "./player";
import { clueLength, storyCounts, storyTimes } from "./storyLines";

function parts() {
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
    false,
    () => {},
  );
  return engine.partsOf(f.puzzle.acrossClues[0]!);
}

describe("story lines", () => {
  it("times: the first letter, then the finish, each on the solve clock", () => {
    const p = parts();
    const times = storyTimes(p);
    expect(times.length).toBeGreaterThanOrEqual(2);
    expect(times[0]).toMatch(/\d+:\d\d/);
    expect(times[1]).toMatch(/\d+:\d\d/);
  });

  it("counts: squares, letters typed and people, joined by a middle dot", () => {
    const p = parts();
    const counts = storyCounts(p);
    expect(counts.split(" · ")).toHaveLength(3);
    expect(counts).toContain(String(p.word.cells.length));
    expect(counts).toContain(String(p.story.typed));
  });
});

describe("clueLength", () => {
  it("steps a clue's title down past 70 characters, and again past 110, on every screen", () => {
    expect(clueLength("x".repeat(70))).toBeUndefined();
    expect(clueLength("x".repeat(71))).toBe("long");
    expect(clueLength("x".repeat(110))).toBe("long");
    expect(clueLength("x".repeat(111))).toBe("longest");
  });
});
