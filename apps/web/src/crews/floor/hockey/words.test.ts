import { NUMBERS } from "@crossy/air-hockey";
import { describe, expect, it } from "vitest";
import { ANIMAL_KINDS } from "../../../endgame/titles/animals";
import { sayAnimal, sayPlayers, sayScore } from "./words";

describe("what is said of air hockey", () => {
  it("has a name for every animal there is, and each plays one way", () => {
    for (const kind of ANIMAL_KINDS)
      expect(sayAnimal(kind), kind).not.toBeNull();
    const all = sayPlayers([...ANIMAL_KINDS]);
    expect(all.map(({ name }) => name)).toEqual([
      "Steady",
      "Guards the goal",
      "Hits hard",
      "Plays off the walls",
    ]);
    expect(all.flatMap(({ animals }) => animals)).toHaveLength(
      ANIMAL_KINDS.size,
    );
    for (const kind of Object.keys(NUMBERS.plays))
      expect(sayAnimal(kind), kind).not.toBeNull();
  });

  it("leaves out one it has no name for, and a way that nobody plays", () => {
    expect(sayPlayers(["sprinter", "never heard of"])).toEqual([
      { name: "Hits hard", animals: [{ kind: "sprinter", name: "Hare" }] },
    ]);
  });

  it("says the score as a sentence", () => {
    const seen = { score: { mine: 3, theirs: 2 }, hasWon: null, aside: null };
    expect(sayScore({ ...seen, kind: "sprinter" })).toBe("You 3, Hare 2");
    expect(sayScore({ ...seen, kind: null })).toBe("You 3, Far mallet 2");
  });
});
