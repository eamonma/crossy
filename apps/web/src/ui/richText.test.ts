// A sentence with a control or a styled span inside it is one catalog message, split at its args
// (docs/design/copy-catalog.md §8): the translator owns the word order, the code owns the control.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { richParts, type RichPart } from "./richText";

/** Put the values back where the args were: the round trip must equal the plain message. */
function fill<K extends string>(
  parts: readonly RichPart<K>[],
  values: Record<K, string>,
): string {
  return parts.map((p) => ("arg" in p ? values[p.arg] : p.text)).join("");
}

describe("richParts", () => {
  it("splits around an arg in the middle", () => {
    expect(
      richParts((a: { name: string }) => `Ask ${a.name} now`, ["name"]),
    ).toEqual([{ text: "Ask " }, { arg: "name" }, { text: " now" }]);
  });

  it("follows the message when the arg moves first or last", () => {
    expect(
      richParts((a: { name: string }) => `${a.name} wants it`, ["name"]),
    ).toEqual([{ arg: "name" }, { text: " wants it" }]);
    expect(
      richParts((a: { name: string }) => `Wanted by ${a.name}`, ["name"]),
    ).toEqual([{ text: "Wanted by " }, { arg: "name" }]);
  });

  it("follows the message when two args trade places", () => {
    const swapped = (a: { first: string; second: string }) =>
      `${a.second} or ${a.first}, sign in`;
    expect(richParts(swapped, ["first", "second"])).toEqual([
      { arg: "second" },
      { text: " or " },
      { arg: "first" },
      { text: ", sign in" },
    ]);
  });

  it("never sees the values, so a value holding a marker cannot split it", () => {
    // The values are placed after the split, as elements; the split runs on the message with
    // markers alone. A display name full of control characters is only a value.
    const hostile = "\u00000\u0000 \u0000name\u0000";
    const parts = richParts(Copy.check.vote.proposal, ["name"]);
    expect(parts.filter((p) => "arg" in p)).toHaveLength(1);
    expect(fill(parts, { name: hostile })).toBe(
      Copy.check.vote.proposal({ name: hostile }),
    );
  });

  it("splits the vote's proposal at the name (check.vote.proposal)", () => {
    const parts = richParts(Copy.check.vote.proposal, ["name"]);
    expect(parts.filter((p) => "arg" in p)).toEqual([{ arg: "name" }]);
    expect(fill(parts, { name: "Ana" })).toBe(
      Copy.check.vote.proposal({ name: "Ana" }),
    );
  });

  it("splits the spectator's sign-in line at both providers (room.spectator.signIn)", () => {
    const parts = richParts(Copy.room.spectator.signIn, ["first", "second"]);
    expect(parts.filter((p) => "arg" in p)).toEqual([
      { arg: "first" },
      { arg: "second" },
    ]);
    const values = { first: "Discord", second: "Apple" };
    expect(fill(parts, values)).toBe(Copy.room.spectator.signIn(values));
  });

  it("drops empty text between adjacent args", () => {
    expect(
      richParts((a: { x: string; y: string }) => `${a.x}${a.y}`, ["x", "y"]),
    ).toEqual([{ arg: "x" }, { arg: "y" }]);
  });
});
