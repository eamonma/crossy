// What a terminal room (completed or abandoned) renders in place of the live solve chrome: the
// phone's clue-bar entry and the on-screen keyboard. The store already refuses mutations once the
// room is terminal (keyEffect of @crossy/typing `frozen`); these pin the rendered truth.
import { describe, expect, it } from "vitest";
import { keyboardRetired } from "./terminalRoom";

describe("keyboardRetired (iOS RoomTerminal.deckRetired: the deck leaves on a terminal status)", () => {
  it("keeps the on-screen keyboard while the room is ongoing", () => {
    expect(keyboardRetired("ongoing")).toBe(false);
  });

  it("retires it once the room is completed or abandoned, where it could only sit dead under a frozen board", () => {
    expect(keyboardRetired("completed")).toBe(true);
    expect(keyboardRetired("abandoned")).toBe(true);
  });
});
