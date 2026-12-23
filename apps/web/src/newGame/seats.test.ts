// Where each person sits round a square board: the reader at the foot, and everyone else clockwise.
import { describe, expect, it } from "vitest";
import type { CrewPerson } from "@crossy/protocol";
import { seatsFor } from "./seats";

const people = (n: number): CrewPerson[] =>
  Array.from({ length: n }, (_, i) => ({
    userId: `u${i}`,
    name: `Person ${i}`,
    avatarUrl: null,
    slot: i,
    joinedAt: null,
    asked: false,
  }));

describe("the places at the board", () => {
  it("one for each person up to a full crew of twelve, no two in one place", () => {
    for (let n = 1; n <= 12; n += 1) {
      const seats = seatsFor(people(n), "u0");
      expect(new Set(seats.map((seat) => seat.id)).size).toBe(n);
      expect(
        new Set(seats.map((seat) => `${seat.side}:${seat.along}`)).size,
      ).toBe(n);
    }
  });

  it("the reader is at the foot wherever they are in the crew's order", () => {
    for (const you of ["u0", "u2", "u4"]) {
      const seats = seatsFor(people(5), you);
      expect(seats[0]).toMatchObject({ id: you, side: 0, name: "You" });
      expect(seats).toHaveLength(5);
    }
  });

  it("somebody invited who has not come in keeps an empty place", () => {
    const [you, other] = people(2);
    const seats = seatsFor([you!, { ...other!, asked: true }], "u0");
    expect(seats.map((seat) => seat.open)).toEqual([false, true]);
  });
});
