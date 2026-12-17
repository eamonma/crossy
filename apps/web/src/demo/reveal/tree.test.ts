// The reveal prototype's tree of variations (`?demo=reveal`). Written before tree.ts.
//
// Every round adds nodes under the ones chosen: a child names its parent and overrides any part
// of it; the parent stays as it was and stays viewable.
import { describe, expect, it } from "vitest";
import { makeTree } from "./tree";

interface Look {
  readonly stage: string;
  readonly beat: number;
  readonly ink: string;
}

const tree = () =>
  makeTree<Look>(
    {
      id: "root",
      name: "The specification",
      pov: "As specified.",
      look: { stage: "plain", beat: 1, ink: "bone" },
    },
    [
      { id: "1a", parent: "root", name: "A", pov: "a", look: { stage: "a" } },
      { id: "1b", parent: "root", name: "B", pov: "b", look: { stage: "b" } },
      { id: "1b.1", parent: "1b", name: "B1", pov: "b1", look: { beat: 1.4 } },
      {
        id: "1b.1.1",
        parent: "1b.1",
        name: "B11",
        pov: "b11",
        look: { ink: "ink" },
      },
    ],
  );

describe("makeTree: nodes as a tree of variations", () => {
  it("gives a child everything of its parent's it does not override", () => {
    const t = tree();
    expect(t.resolve("1b.1").look).toEqual({
      stage: "b",
      beat: 1.4,
      ink: "bone",
    });
    expect(t.resolve("1b.1.1").look).toEqual({
      stage: "b",
      beat: 1.4,
      ink: "ink",
    });
  });

  it("leaves the parent as it was, and viewable", () => {
    const t = tree();
    expect(t.resolve("1b").look).toEqual({ stage: "b", beat: 1, ink: "bone" });
    expect(t.resolve("root").look.stage).toBe("plain");
  });

  it("knows each node's path from the root, and each node's children in order", () => {
    const t = tree();
    expect(t.resolve("1b.1.1").path).toEqual(["root", "1b", "1b.1", "1b.1.1"]);
    expect(t.children("root").map((n) => n.id)).toEqual(["1a", "1b"]);
    expect(t.children("1b").map((n) => n.id)).toEqual(["1b.1"]);
  });

  it("refuses a node whose parent is missing or whose id does not extend its parent's", () => {
    expect(() =>
      makeTree<Look>(
        {
          id: "root",
          name: "r",
          pov: "r",
          look: { stage: "", beat: 1, ink: "" },
        },
        [{ id: "2a.1", parent: "2a", name: "x", pov: "x", look: {} }],
      ),
    ).toThrow(/parent/);
    expect(() =>
      makeTree<Look>(
        {
          id: "root",
          name: "r",
          pov: "r",
          look: { stage: "", beat: 1, ink: "" },
        },
        [
          { id: "1a", parent: "root", name: "a", pov: "a", look: {} },
          { id: "1c.1", parent: "1a", name: "x", pov: "x", look: {} },
        ],
      ),
    ).toThrow(/extend/);
  });
});
