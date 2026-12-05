// The reaction popover saves on pick (design/settings/UX.md, "Reactions"): one pick, one write.
// Picking an emoji already in the set swaps the two, so a pick can rearrange but never build a
// duplicate the server would reject.
import { describe, expect, it } from "vitest";
import { DEFAULT_REACTION_SET } from "../../reactions/reactionSet";
import {
  effectiveReactionSet,
  newestGrapheme,
  replaceReaction,
} from "./reactionEdit";

const SET = ["🔥", "🤔", "🐐", "💀", "😭"] as const;

describe("replaceReaction", () => {
  it("puts a new emoji at the chosen position", () => {
    expect(replaceReaction(SET, 2, "🎉")).toEqual([
      "🔥",
      "🤔",
      "🎉",
      "💀",
      "😭",
    ]);
  });

  it("swaps the two when the emoji is already in the set", () => {
    expect(replaceReaction(SET, 0, "💀")).toEqual([
      "💀",
      "🤔",
      "🐐",
      "🔥",
      "😭",
    ]);
  });

  it("returns null when the pick changes nothing", () => {
    expect(replaceReaction(SET, 1, "🤔")).toBeNull();
  });

  it("never mutates the input", () => {
    const copy = [...SET];
    replaceReaction(copy, 0, "🎉");
    expect(copy).toEqual([...SET]);
  });
});

describe("newestGrapheme: the free-entry field keeps one emoji, the newest", () => {
  it("keeps the last grapheme typed or pasted", () => {
    expect(newestGrapheme("🔥🐐")).toBe("🐐");
    expect(newestGrapheme("a🎉")).toBe("🎉");
  });

  it("keeps a ZWJ sequence and a flag whole", () => {
    expect(newestGrapheme("🔥👩‍🚀")).toBe("👩‍🚀");
    expect(newestGrapheme("🐐🇨🇦")).toBe("🇨🇦");
  });

  it("passes a single grapheme or nothing through", () => {
    expect(newestGrapheme("❤️")).toBe("❤️");
    expect(newestGrapheme("")).toBe("");
  });
});

describe("effectiveReactionSet", () => {
  it("is the personal five when present, else the defaults", () => {
    expect(effectiveReactionSet([...SET].reverse())).toEqual(
      [...SET].reverse(),
    );
    expect(effectiveReactionSet(null)).toBe(DEFAULT_REACTION_SET);
    expect(effectiveReactionSet(undefined)).toBe(DEFAULT_REACTION_SET);
    expect(effectiveReactionSet(["🔥"])).toBe(DEFAULT_REACTION_SET);
  });
});
