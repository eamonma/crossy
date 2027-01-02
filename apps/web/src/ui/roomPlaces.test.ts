// What gives way to what in the room.
import { describe, expect, it } from "vitest";
import { roomPlaces } from "./roomPlaces";
import type { RoomNow } from "./roomPlaces";

const places = (over: Partial<RoomNow> = {}) =>
  roomPlaces({
    vote: "none",
    listOpen: false,
    completed: false,
    endgame: false,
    titlesPlaying: true,
    ...over,
  });

describe("the band over a desk's board", () => {
  it("is the clue's, but for a vote's whole life", () => {
    expect(places().band).toBe("clue");
    expect(places({ vote: "open" }).band).toBe("vote");
    expect(places({ vote: "closing" }).band).toBe("vote");
  });
});

describe("stepping back to everyone round the board", () => {
  it("waits for a vote's last word, and for the list to be put away", () => {
    expect(places().stepBack).toBe(true);
    expect(places({ vote: "open" }).stepBack).toBe(false);
    expect(places({ vote: "closing" }).stepBack).toBe(false);
    expect(places({ listOpen: true }).stepBack).toBe(false);
  });

  it("on a finished board waits for its titles, and is not for one under the panel", () => {
    const finished = { completed: true, endgame: true };
    expect(places(finished).stepBack).toBe(false);
    expect(places({ ...finished, titlesPlaying: false }).stepBack).toBe(true);
    expect(
      places({ completed: true, endgame: false, titlesPlaying: false })
        .stepBack,
    ).toBe(false);
  });

  it("a finished room does not ask after a vote or the list, which are over", () => {
    const finished = { completed: true, endgame: true, titlesPlaying: false };
    expect(places({ ...finished, vote: "closing" }).stepBack).toBe(true);
    expect(places({ ...finished, listOpen: true }).stepBack).toBe(true);
  });
});
