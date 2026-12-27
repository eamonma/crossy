// What the back of a puzzle says and of whom. How it is set is vectors/long-player's.
import { describe, expect, it } from "vitest";
import type { CrewPerson, CrewTile } from "@crossy/protocol";
import { tile } from "../floor.test-util";
import { sayBack } from "./sayBack";

const person = (userId: string, name: string | null, slot: number) =>
  ({ userId, name, slot }) as CrewPerson;
const CREW = [
  person("maya", "Maya Lindqvist", 2),
  person("theo", "Theo", 7),
  person("wren", null, 5),
];
const said = (over: Partial<CrewTile>) => sayBack(tile(over), CREW);

describe("the back of a puzzle", () => {
  it("has real names, the reader's too, in the order they came in, with the colours they wore", () => {
    expect(
      said({
        by: ["maya", "theo"],
        people: [
          { userId: "theo", slot: 4 },
          { userId: "maya", slot: 2 },
        ],
      }).there,
    ).toMatchObject({
      people: [
        { name: "Theo", slot: 4 },
        { name: "Maya Lindqvist", slot: 2 },
      ],
      there: [],
      others: 0,
    });
  });
  it("counts who is not in the crew, as the card does, and keeps their colour in the line", () => {
    const back = said({
      by: ["maya"],
      others: 1,
      people: [
        { userId: "maya", slot: 2 },
        { userId: null, slot: null },
      ],
    });
    expect(back.there.people[1]).toEqual({ name: null, slot: null });
    expect(back.there.othersSaid).toBe("1 other");
    expect(back.slots).toEqual([2, null]);
  });
  it("says who was there and placed nothing after those who did, in the crew's colour for them", () => {
    const { there } = said({
      by: ["maya", "wren"],
      // Somebody a title is for joins the people, with no square and no colour.
      people: [
        { userId: "maya", slot: 2 },
        { userId: "wren", slot: null },
      ],
      squares: tile({ people: [{ userId: "maya", slot: 2 }] }).squares,
    });
    expect(there.people).toEqual([{ name: "Maya Lindqvist", slot: 2 }]);
    expect(there.there).toEqual([{ name: "Someone", slot: 5 }]);
  });
  it("has the day and the time, and the day alone where no time is known", () => {
    const { facts, number } = said({ seconds: 2460, number: 47 });
    expect(facts).toHaveLength(2);
    expect(facts[0]).toMatch(/2026/);
    expect(facts[1]).toBe("41 min");
    expect(number).toBe("No. 47");
    expect(said({ seconds: null }).facts).toHaveLength(1);
  });
  it("calls a puzzle with no title what every other screen calls it", () => {
    expect(said({ title: null }).title).toBe("7 × 7 crossword");
  });
});
