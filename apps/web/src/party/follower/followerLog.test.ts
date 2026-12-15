// The follower's rows: the shared index the wire speaks (vectors/endgame/log-rows.json), as row
// kinds with their fingerprint, and the map between it and the rows the web plays (told.ts).
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../../demo/endgameFixtures";
import { rowKeys } from "../../endgame/logRows";
import { buildPlayLog } from "../../endgame/playLog";
import { sharedRows, toldRows } from "../../endgame/told";
import type { PlayerRoom } from "../../endgame/player";
import { followerLogOf } from "./followerLog";

function room(): PlayerRoom {
  const f = endgameFixture("four");
  return {
    puzzle: f.puzzle,
    members: f.members,
    log: buildPlayLog(f.keystrokes),
    finished: f.keystrokes.rows,
    picks: f.picks,
    words: [...f.puzzle.acrossClues, ...f.puzzle.downClues],
  };
}

describe("followerLogOf", () => {
  it("§9a: fp is the fingerprint of the shared rows, the one every device compares", () => {
    const r = room();
    const shared = sharedRows(r.log, r.finished, r.picks, r.words, () => null);
    expect(followerLogOf(r).fp).toBe(rowKeys(shared).fingerprint);
  });

  it("gives each shared row its kind, the end row last", () => {
    const r = room();
    const shared = sharedRows(r.log, r.finished, r.picks, r.words, () => null);
    const log = followerLogOf(r);
    expect(log.rows).toEqual(shared.map((row) => row.kind));
    expect(log.rows.at(-1)).toBe("end");
    expect(log.rows).toContain("pick");
  });

  it("maps the told rows onto the shared index and back", () => {
    const r = room();
    const told = toldRows(r.log, r.finished, r.picks, r.words, () => null);
    const log = followerLogOf(r);
    expect(log.toShared).toHaveLength(told.length);
    expect(log.toTold).toHaveLength(log.rows.length);
    // Every pick and the end land on a told row of the same kind, both ways.
    log.rows.forEach((kind, s) => {
      if (kind === "word") return;
      const t = log.toTold[s]!;
      expect(told[t]?.kind).toBe(kind);
      expect(log.toShared[t]).toBe(s);
    });
  });
});
