// The word view folds to a remote only for the word up on the TV, and only for a member who may
// move it (fold.ts).
import { describe, expect, it } from "vitest";
import type { FollowerView } from "../follower/follower";
import { folds } from "./fold";

const view = (over: Partial<FollowerView> = {}): FollowerView => ({
  mode: "following",
  outOfDate: false,
  pill: false,
  room: null,
  screens: 1,
  holding: false,
  line: null,
  named: 0,
  shown: { word: { dir: "down", num: 6 }, by: "ada", take: 1 },
  mayShow: true,
  ...over,
});

describe("the word view folds to a remote", () => {
  it("while the word open here is the one up on the TV", () => {
    expect(folds(view(), { dir: "down", num: 6 })).toBe(true);
  });

  it("not for another word, nor with no word open, nor with none up", () => {
    expect(folds(view(), { dir: "across", num: 6 })).toBe(false);
    expect(folds(view(), null)).toBe(false);
    expect(folds(view({ shown: null }), { dir: "down", num: 6 })).toBe(false);
    expect(folds(null, { dir: "down", num: 6 })).toBe(false);
  });

  it("never for a member whose touch would not send: the controls would move nothing", () => {
    expect(folds(view({ mayShow: false }), { dir: "down", num: 6 })).toBe(
      false,
    );
  });
});
