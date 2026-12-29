import { describe, expect, it } from "vitest";
import { roomName } from "./roomName";

describe("roomName", () => {
  it("is the room's own name when it has one", () => {
    expect(roomName("Friday crew", "Themeless 12")).toBe("Friday crew");
  });

  it("is the puzzle's title when the room has no name, as its lobby card reads", () => {
    for (const none of [null, undefined, "", "  "])
      expect(roomName(none, "Sunday, July 12, 2026")).toBe(
        "Sunday, July 12, 2026",
      );
  });

  it("is null when neither has a name, so the caller says the size", () => {
    for (const none of [null, undefined, "", "  "])
      expect(roomName(null, none)).toBeNull();
  });
});
