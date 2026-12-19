// The Marquee's order (design/post-game/ENDGAME.md 5.9, ruling 55): the credits row in the room's
// head, rarest first, its lead and the count behind +N. Held to vectors/endgame/titles/marquee.json,
// which iOS and Android read too.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { marqueeOf } from "./marqueeOrder";

const here = dirname(fileURLToPath(import.meta.url));
const vector = JSON.parse(
  readFileSync(
    resolve(here, "../../../../../vectors/endgame/titles/marquee.json"),
    "utf8",
  ),
) as {
  cases: {
    name: string;
    given: { reveal: { kind: string; userIds: string[] }[] };
    then: {
      order: number[];
      who: string[][];
      lead: number | null;
      more: number;
    };
  }[];
};

describe("the Marquee leads with the rarest (marquee.json)", () => {
  for (const c of vector.cases)
    it(c.name, () => {
      const m = marqueeOf(c.given.reveal);
      expect({
        order: m.order,
        who: m.order.map((i) => [...c.given.reveal[i]!.userIds]),
        lead: m.lead,
        more: m.more,
      }).toEqual(c.then);
    });
});
