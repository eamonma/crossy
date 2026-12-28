// Who a held clue's menu offers, and whose faces stand by the line after a call (design/solve/ASKING.md
// A3, A8).
import { describe, expect, it } from "vitest";
import { crewOf, member, seat } from "./fixture";
import { awayLately, whoToAsk } from "./people";

const ids = (people: readonly { userId: string }[]) =>
  people.map((p) => p.userId);

describe("A3 who is in the menu", () => {
  const room = [
    member("me", { role: "host" }),
    member("mara"),
    member("leon", { connected: false }),
    member("guest", { role: "spectator" }),
    member("ana", { connected: false }),
  ];

  it("A3: everybody else of the room, those away first, each in the order they joined", () => {
    const who = whoToAsk({ members: room, selfId: "me", crews: [] });
    expect(ids(who.room)).toEqual(["leon", "ana", "mara", "guest"]);
  });

  it("A3, A7: who a call would reach is who is connected, and never the reader", () => {
    const who = whoToAsk({ members: room, selfId: "me", crews: [] });
    expect(ids(who.here)).toEqual(["mara", "guest"]);
  });

  it("A3: the reader's crews, each person once, without the room, the reader or anybody only asked in", () => {
    const who = whoToAsk({
      members: room,
      selfId: "me",
      crews: [
        crewOf("c1", [seat("me"), seat("leon"), seat("theo", { slot: 7 })]),
        crewOf("c2", [
          seat("theo", { slot: 1 }),
          seat("priya"),
          seat("wen", { asked: true, joinedAt: null }),
        ]),
      ],
    });
    expect(ids(who.crews)).toEqual(["theo", "priya"]);
  });

  it("A3: somebody with no name is common.someone", () => {
    const who = whoToAsk({
      members: [member("me"), member("mara", { name: " " })],
      selfId: "me",
      crews: [crewOf("c1", [seat("theo", { name: null })])],
    });
    expect(who.room[0]!.name).toBe("Someone");
    expect(who.crews[0]!.name).toBe("Someone");
  });

  it("A3: alone and in no crew, every part is empty", () => {
    const who = whoToAsk({ members: [member("me")], selfId: "me", crews: [] });
    expect([who.here, who.room, who.crews]).toEqual([[], [], []]);
  });
});

describe("A8 whose faces stand by the line", () => {
  it("A8: those who are away, the most recently here first, then the last to join", () => {
    const people = awayLately(
      [
        member("me"),
        member("ana", { connected: false }),
        member("leon", { connected: false }),
        member("mara"),
        member("theo", { connected: false }),
        member("wen", { connected: false }),
      ],
      "me",
      new Map([
        ["leon", 100],
        ["ana", 900],
      ]),
    );
    expect(ids(people)).toEqual(["ana", "leon", "wen", "theo"]);
  });
});
