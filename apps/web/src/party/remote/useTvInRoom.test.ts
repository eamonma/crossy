// Whether a TV is showing the room, folded from the room feed (PROTOCOL.md §9a, §12b): the
// endgame lets a TV stage the titles while the phones stay quiet (ENDGAME-SURFACE.md 2.8 rule 17).
import { describe, expect, it } from "vitest";
import { screensAfter } from "./useTvInRoom";

describe("the screens in the room", () => {
  it("takes a snapshot's count and each screens notice's, and a playback notice leaves it", () => {
    let n = 0;
    n = screensAfter(n, { type: "snapshot", playback: null, screens: 1 });
    expect(n).toBe(1);
    n = screensAfter(n, {
      type: "playback",
      playback: null,
    } as unknown as Parameters<typeof screensAfter>[1]);
    expect(n).toBe(1);
    n = screensAfter(n, { type: "screens", count: 0 });
    expect(n).toBe(0);
  });
});
