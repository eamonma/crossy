// What a terminal room (completed or abandoned) renders in place of the live solve chrome: the
// phone's clue-bar entry and the on-screen keyboard. The store already refuses mutations once the
// room is terminal (keyEffect of @crossy/typing `frozen`); these pin the rendered truth.
import { describe, expect, it } from "vitest";
import { keyboardRetired, sheetEntryTab } from "./terminalRoom";

describe("sheetEntryTab (ANALYSIS.md: Analysis is the default tab on completion)", () => {
  it("opens Analysis from the phone's clue bar on a completed room", () => {
    expect(sheetEntryTab("completed")).toBe("analysis");
  });

  it("opens Clues while the room is ongoing, and on an abandoned room, which has no Analysis tab", () => {
    expect(sheetEntryTab("ongoing")).toBe("clues");
    expect(sheetEntryTab("abandoned")).toBe("clues");
  });
});

describe("keyboardRetired (iOS RoomTerminal.deckRetired: the deck leaves on a terminal status)", () => {
  it("keeps the on-screen keyboard while the room is ongoing", () => {
    expect(keyboardRetired("ongoing")).toBe(false);
  });

  it("retires it once the room is completed or abandoned, where it could only sit dead under a frozen board", () => {
    expect(keyboardRetired("completed")).toBe(true);
    expect(keyboardRetired("abandoned")).toBe(true);
  });
});
