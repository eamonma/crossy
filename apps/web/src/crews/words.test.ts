// What a crew and its people are called on the web. The names chosen are vectors/crews/names.json's;
// this holds the words around them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  calledAtTable,
  crewName,
  puzzleName,
  sayPeople,
  sayTime,
  sayTimeBriefly,
  sayWhyNot,
} from "./words";

const people = (...names: (string | null)[]) =>
  names.map((name, i) => ({ userId: `u${i}`, name }));

describe("a crew's name", () => {
  it("is the one somebody gave", () => {
    expect(
      crewName({ name: "Sunday crew", people: people("Maya") }, "u0"),
    ).toBe("Sunday crew");
  });

  it("is its other people, so no two readers read the same and none reads their own", () => {
    const crew = { name: null, people: people("Maya Lin", "Theo", "Priya") };
    expect(crewName(crew, "u0")).toBe("Theo and Priya");
    expect(crewName(crew, "u1")).toBe("Maya Lin and Priya");
    expect(crewName(crew, null)).toBe("Maya Lin, Theo, and Priya");
  });

  it("is New crew for someone alone in one, and Someone for a person with no name", () => {
    expect(crewName({ name: null, people: people("Wes") }, "u0")).toBe(
      "New crew",
    );
    expect(crewName({ name: null, people: people("Wes", null) }, "u0")).toBe(
      "Someone",
    );
  });

  it("says every name vectors/crews/names.json says", () => {
    const { crew: cases } = JSON.parse(
      readFileSync(
        new URL("../../../../vectors/crews/names.json", import.meta.url),
        "utf8",
      ),
    ) as {
      crew: {
        given: Parameters<typeof crewName>[0] & { you: string | null };
        then: { name?: string; names?: (string | null)[]; more?: number };
      }[];
    };
    expect(cases.length).toBeGreaterThan(5);
    for (const { given, then } of cases) {
      const said = crewName(given, given.you);
      if (then.name !== undefined) expect(said).toBe(then.name);
      for (const name of then.names ?? [])
        expect(said).toContain(name ?? "Someone");
      if ((then.more ?? 0) > 0) expect(said).toContain(`${then.more} more`);
    }
  });
});

describe("people at the table", () => {
  it("go by the whole of their names, and Someone for none", () => {
    const called = calledAtTable(people("Sam Hill", "Sam Reed", "Bea Fox", ""));
    expect([...called.values()]).toEqual([
      "Sam Hill",
      "Sam Reed",
      "Bea Fox",
      "Someone",
    ]);
  });

  it("are listed with the reader first, and counted past five", () => {
    const called = calledAtTable(
      people("Ana", "Ben", "Cleo", "Dot", "Eve", "Fin"),
    );
    expect(sayPeople(["u1", "u0"], called, "u0")).toBe("You and Ben");
    expect(sayPeople([...called.keys()], called, null)).toBe(
      "Ana, Ben, Cleo, Dot, and 2 more",
    );
  });
});

describe("a puzzle", () => {
  it("is its title, or its size", () => {
    expect(puzzleName({ title: "Loose Change", rows: 15, cols: 15 })).toBe(
      "Loose Change",
    );
    expect(puzzleName({ title: "  ", rows: 5, cols: 7 })).toContain("7");
  });

  it("took a time a person would say", () => {
    expect(sayTime(20)).toBe("under a minute");
    expect(sayTime(61)).toBe("1 minute");
    expect(sayTime(41 * 60)).toBe("41 minutes");
    expect(sayTime(3600)).toBe("1 hour");
    expect(sayTime(3600 + 12 * 60)).toBe("1 hour 12 minutes");
    expect(sayTime(3599)).toBe("1 hour");
  });
  it("says it briefly on the back of a puzzle, and no other time", () => {
    expect(sayTimeBriefly(20)).toBe("under 1 min");
    expect(sayTimeBriefly(61)).toBe("1 min");
    expect(sayTimeBriefly(41 * 60)).toBe("41 min");
    expect(sayTimeBriefly(3599)).toBe("1 hr");
    expect(sayTimeBriefly(3600 + 12 * 60)).toBe("1 hr 12 min");
  });
});

describe("a refusal", () => {
  it("says how a puzzle ended, and never that it was opened", () => {
    expect(sayWhyNot({ why: "GAME_ENDED", body: { how: "solved" } })).toBe(
      "The puzzle is already solved.",
    );
    expect(sayWhyNot({ why: "GAME_ENDED", body: { how: "closed" } })).toMatch(
      /closed/,
    );
    expect(sayWhyNot({ why: "offline" })).toMatch(/connection|network|server/i);
  });
});
