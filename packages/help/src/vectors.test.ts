import { describe, expect, it } from "vitest";
import { behaviourOf } from "./vectors";

const cases = [
  { name: "one", when: { type: "join", by: "ada" }, then: [1, 2] },
  { name: "two", when: { type: "leave" }, then: [] },
];

describe("what a vector file says of behaviour", () => {
  it("does not change with the order of its cases or its fields, or with a note", () => {
    const said = behaviourOf(cases);
    expect(behaviourOf([...cases].reverse())).toBe(said);
    expect(
      behaviourOf([
        { then: [1, 2], when: { by: "ada", type: "join" }, name: "renamed" },
        { ...cases[1], note: "Nobody is left." },
      ]),
    ).toBe(said);
    expect(behaviourOf({ purpose: "Before.", cases })).toBe(
      behaviourOf({ cases, purpose: "After." }),
    );
  });

  it("changes with what a case gives, and with the order of what happens in it", () => {
    const said = behaviourOf(cases);
    expect(behaviourOf([{ ...cases[0], then: [2, 1] }, cases[1]])).not.toBe(
      said,
    );
    expect(behaviourOf([cases[0]])).not.toBe(said);
  });

  it("keeps a name that is data", () => {
    const named = (name: string) =>
      behaviourOf([{ name: "one", when: { name } }]);
    expect(named("Ada")).not.toBe(named("Bo"));
  });
});
