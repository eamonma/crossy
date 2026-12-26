// The sentence (design/post-game/PERSONALITIES.md): you first, everyone else in the order sent, each
// person's part its own piece, whatever their name holds.
import { expect, it } from "vitest";
import type { SaidPersonality } from "./reader";
import { othersSentence, tell, yours } from "./sentence";
import type { SentencePiece } from "./sentence";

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
const names: Record<string, string> = { ivo: "Ivo", sena: "Sena, and Bo" };
const nameOf = (id: string): string => names[id] ?? "Someone";
const text = (pieces: readonly SentencePiece[]): string =>
  pieces.map((x) => ("text" in x ? x.text : x.part)).join("");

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

it("everyone else is one sentence, a piece to a person, whatever their name holds", () => {
  const pieces = othersSentence(tell(room, "me").others, nameOf);
  expect(text(pieces)).toBe(
    "Ivo was a workhorse, Sena, and Bo was an early bird, and Someone was a cameo.",
  );
  expect(pieces.flatMap((x) => ("part" in x ? [x.userId] : []))).toEqual([
    "ivo",
    "sena",
    "gone",
  ]);
});

it("reads right for one other person, for two, and for none", () => {
  expect(text(othersSentence([room[0]!], nameOf))).toBe("Ivo was a workhorse.");
  expect(text(othersSentence([room[0]!, room[2]!], () => "Bo"))).toBe(
    "Bo was a workhorse and Bo was an early bird.",
  );
  expect(othersSentence([], nameOf)).toEqual([]);
});
