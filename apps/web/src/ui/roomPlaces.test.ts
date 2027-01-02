// What gives way to what in the room.
import { describe, expect, it } from "vitest";
import { roomPlaces } from "./roomPlaces";
import type { RoomNow } from "./roomPlaces";

const places = (over: Partial<RoomNow> = {}) =>
  roomPlaces({
    lost: false,
    vote: "none",
    fullBoard: false,
    called: false,
    asked: false,
    desk: true,
    listOpen: false,
    completed: false,
    titlesPlaying: true,
    ...over,
  });

describe("what lies over the reactions (design/solve/ASKING.md A27)", () => {
  it("is a vote for its whole life on a desk, and a phone has a strip for one", () => {
    expect(places().overReactions).toBeNull();
    expect(places({ vote: "open" }).overReactions).toBe("vote");
    expect(places({ vote: "closing" }).overReactions).toBe("vote");
    expect(places({ vote: "open", desk: false }).overReactions).toBeNull();
  });

  it("is a lost connection before a call, a call before a vote, and a vote before an ask", () => {
    const all = { called: true, asked: true, vote: "open" } as const;
    expect(places({ ...all, lost: true }).overReactions).toBe("connection");
    expect(places(all).overReactions).toBe("call");
    expect(places({ ...all, called: false }).overReactions).toBe("vote");
    expect(places({ asked: true }).overReactions).toBe("ask");
    expect(places({ ...all, called: false, desk: false }).overReactions).toBe(
      "ask",
    );
  });

  it("is a full board that is wrong before an ask, and after everything else", () => {
    const all = { fullBoard: true, asked: true } as const;
    expect(places(all).overReactions).toBe("fullBoard");
    expect(places({ ...all, called: true }).overReactions).toBe("call");
    expect(places({ ...all, lost: true }).overReactions).toBe("connection");
  });
});

describe("stepping back to everyone round the board", () => {
  it("waits for a vote's last word, and for the list to be put away", () => {
    expect(places().stepBack).toBe(true);
    expect(places({ vote: "open" }).stepBack).toBe(false);
    expect(places({ vote: "closing" }).stepBack).toBe(false);
    expect(places({ listOpen: true }).stepBack).toBe(false);
  });

  it("on a finished board waits for its titles", () => {
    expect(places({ completed: true }).stepBack).toBe(false);
    expect(places({ completed: true, titlesPlaying: false }).stepBack).toBe(
      true,
    );
  });

  it("a finished room does not ask after a vote or the list, which are over", () => {
    const finished = { completed: true, titlesPlaying: false };
    expect(places({ ...finished, vote: "closing" }).stepBack).toBe(true);
    expect(places({ ...finished, listOpen: true }).stepBack).toBe(true);
  });
});
