import { describe, expect, it } from "vitest";
import { readRoomColour } from "./room-colour";

describe("readRoomColour (PROTOCOL.md section 12g)", () => {
  it("reads the slot and the free ones, and the same beside a refusal", () => {
    expect(readRoomColour({ slot: 3, free: [0, 11] })).toEqual({
      slot: 3,
      free: [0, 11],
    });
    expect(
      readRoomColour({ error: "COLOUR_TAKEN", message: "", slot: 3, free: [] }),
    ).toEqual({ slot: 3, free: [] });
  });

  it("is null for a body that is none, or names no such colour", () => {
    for (const body of [
      null,
      {},
      { slot: 3 },
      { slot: 12, free: [] },
      { slot: 0, free: [1, 12] },
      { slot: "3", free: [] },
    ])
      expect(readRoomColour(body), JSON.stringify(body)).toBeNull();
  });
});
