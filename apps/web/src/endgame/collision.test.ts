// The collision rule's room on the page (design/post-game/ENDGAME-WEB-ROOM-PROTO.md, "Promoted";
// the iOS lab's EndgamePacing.slot): two at a time, the caption room is two fixed halves, so no
// caption changes size mid-read. The rule's timing is held in clock.test.ts.
import { describe, expect, it } from "vitest";
import { SLOT_GAP, slot } from "./collision";

describe("the caption room's slots", () => {
  it("one at a time it is the whole room", () => {
    expect(slot(0, 120, 1)).toEqual({ y: 0, height: 120 });
  });

  it("two at a time it is two fixed halves, SLOT_GAP (10 px, iOS's) between, 0 on top", () => {
    expect(SLOT_GAP).toBe(10);
    expect(slot(0, 120, 2)).toEqual({ y: 0, height: 55 });
    expect(slot(1, 120, 2)).toEqual({ y: 65, height: 55 });
  });
});
