// The words under a shared picture. The kinds are the vector's, so one that is added there cannot be forgotten here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/server";
import { personalityNameOf } from "./personalityNames";
import { sayWho } from "./said";

const { kinds } = JSON.parse(
  readFileSync(
    new URL(
      "../../../../vectors/endgame/personalities/keys.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { kinds: Record<string, { name: string }> };

describe("the words under a shared picture", () => {
  it("say what everyone was like, in the order they came, and nobody's name", () => {
    expect(sayWho(["metronome.name", "topBilling.name"])).toBe(
      "A metronome and a headliner solved this on Crossy.",
    );
    expect(sayWho(["openingAct.name", "allRounder.name", "cameo.name"])).toBe(
      "An opening act, an all-rounder, and a cameo solved this on Crossy.",
    );
  });

  it("count people who were the same thing", () => {
    expect(sayWho(["metronome.name", "metronome.name"])).toBe(
      "Two metronomes solved this on Crossy.",
    );
    expect(sayWho(["homebody.name", "steadyHand.name", "homebody.name"])).toBe(
      "Two homebodies and a steady hand solved this on Crossy.",
    );
    expect(sayWho(Array(10).fill("regular.name"))).toBe(
      "10 regulars solved this on Crossy.",
    );
  });

  it("count everybody together where that would be too long to be read", () => {
    const seven = Object.values(kinds)
      .slice(0, 7)
      .map(({ name }) => name);
    expect(sayWho(seven)).toBe("Seven people solved this together on Crossy.");
    const twelve = [...seven, ...seven].slice(0, 12);
    expect(sayWho(twelve)).toBe("12 people solved this together on Crossy.");
  });

  it("say less for one alone, for a game with no log, and for a kind this build does not know", () => {
    const { description } = Copy.share.page;
    expect(sayWho([null])).toBe(description({ company: "solo" }));
    expect(sayWho([])).toBe(description({ company: "together" }));
    for (const unknown of [null, "stargazer.name", "constructor"])
      expect(sayWho(["cameo.name", unknown])).toBe(
        description({ company: "together" }),
      );
  });

  it.each(Object.values(kinds))(
    "have $name as every screen has it, and its plural",
    ({ name }) => {
      const one = sayWho([
        name,
        name === "cameo.name" ? "regular.name" : "cameo.name",
      ]);
      expect(one.toLowerCase()).toContain(personalityNameOf(name)!);
      expect(sayWho([name, name])).toMatch(/^Two [a-z -]+s solved this on/);
    },
  );
});
