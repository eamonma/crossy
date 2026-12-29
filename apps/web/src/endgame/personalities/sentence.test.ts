// The words (design/post-game/PERSONALITIES.md): you first, and everyone else in the order sent.
import { expect, it } from "vitest";
import type { SaidPersonality } from "./reader";
import { tell, theirs, yours } from "./sentence";

const p = (userId: string, name: string): SaidPersonality => ({
  userId,
  name,
  line: "Placed 62 squares.",
});
const room = [
  p("ivo", "a workhorse"),
  p("me", "a wanderer"),
  p("sena", "an early bird"),
  p("gone", "a cameo"),
];

it("takes the reader out of the order sent, and leaves the rest in it", () => {
  const { mine, others } = tell(room, "me");
  expect(mine?.userId).toBe("me");
  expect(others.map((x) => x.userId)).toEqual(["ivo", "sena", "gone"]);
});

it("someone who placed nothing has none of their own and reads everyone's", () => {
  expect(tell(room, "watcher")).toEqual({ mine: null, others: room });
  expect(tell(room, null).others).toHaveLength(4);
});

it("says yours with tonight only when it was", () => {
  expect(yours(p("me", "a wanderer"), true)).toBe(
    "You were a wanderer tonight.",
  );
  expect(yours(p("me", "an early bird"), false)).toBe(
    "You were an early bird in this puzzle.",
  );
});

it("says what one other person was like, whatever their name holds", () => {
  expect(theirs(room[0]!, "Ivo")).toBe("Ivo was a workhorse");
  expect(theirs(room[2]!, "Sena, and Bo {x}")).toBe(
    "Sena, and Bo {x} was an early bird",
  );
});
