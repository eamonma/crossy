// Whether a page saw its room finish or found it so (INV-3).
import { describe, expect, it } from "vitest";
import type { GameStatus } from "@crossy/protocol";
import { NOTHING_SEEN, observeFinish } from "./finishSeen";

describe("observeFinish (iOS's CelebrationGate)", () => {
  type Step = [GameStatus, boolean];
  /** Fold a run of observed (status, live) pairs; whether the finish was seen, after each. */
  const fold = (steps: readonly Step[]): boolean[] => {
    let seen = NOTHING_SEEN;
    return steps.map(([status, live]) => {
      seen = observeFinish(seen, status, live);
      return seen.finished;
    });
  };

  it("INV-3: sees a finish over a board that was live and ongoing, and keeps it", () => {
    expect(
      fold([
        ["ongoing", false], // connecting
        ["ongoing", true], // welcome
        ["completed", true], // gameCompleted
        ["completed", true],
      ]),
    ).toEqual([false, false, true, true]);
  });

  it("INV-3: a revisit, whose store starts ongoing and connecting, saw none", () => {
    // The store's honest default is ongoing until the first welcome; a finished room's welcome
    // says completed. The board was never live and ongoing, so nothing finished here.
    expect(
      fold([
        ["ongoing", false],
        ["completed", true],
        ["completed", false], // a reconnect
        ["completed", true],
      ]),
    ).toEqual([false, false, false, false]);
  });

  it("INV-3: a finish learned from a resync snapshot is seen too", () => {
    expect(
      fold([
        ["ongoing", true],
        ["ongoing", false], // resyncing
        ["completed", true], // the sync snapshot
      ]),
    ).toEqual([false, false, true]);
  });

  it("INV-3: an abandoned room has none", () => {
    expect(
      fold([
        ["ongoing", true],
        ["abandoned", true],
      ]),
    ).toEqual([false, false]);
  });
});
