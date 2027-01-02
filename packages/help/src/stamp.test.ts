import { describe, expect, it } from "vitest";
import { changesSince, stampOf } from "./stamp";
import {
  FILES,
  SOLVE,
  catalogOf,
  changedArticle,
  smallHelp,
} from "./small.test-util";

const of = (slug: string, help = smallHelp()) =>
  stampOf(
    help.articles.find((one) => one.slug === slug)!,
    help,
  );

describe("what an article is held to", () => {
  it("is every name and shortcut it quotes, and every file it watches", () => {
    expect(of("rebus")).toEqual({
      "copy solve.rebus": "Rebus",
      "shortcut rebus": "Escape | Insert",
      "vectors v1/comparator/digits.json": "a1",
      "vectors v1/comparator/turkish-i.json": "b2",
    });
  });

  it("has a watched name as it has a quoted one", () => {
    const watching = changedArticle(
      "rebus",
      "vectors: [v1/comparator]",
      "vectors: [v1/comparator/digits.json]\n  keys: [solve.pencil]",
    );
    expect(of("rebus", smallHelp(watching))).toEqual({
      "copy solve.pencil": "Pencil",
      "copy solve.rebus": "Rebus",
      "shortcut rebus": "Escape | Insert",
      "vectors v1/comparator/digits.json": "a1",
    });
  });

  it("does not change with a note, or with a name it does not quote", () => {
    const catalog = catalogOf(
      SOLVE.replace("The key.", "The key at the left.").replace(
        "text: Pencil",
        "text: Graphite",
      ),
    );
    expect(of("rebus", smallHelp({ catalog }))).toEqual(of("rebus"));
  });

  it("changes with one device's own text for a name", () => {
    const catalog = catalogOf(
      SOLVE.replace(
        "    note: The key.\n",
        "    note: The key.\n    overrides:\n      ios: { text: Letters, why: Shorter. }\n",
      ),
    );
    expect(of("rebus", smallHelp({ catalog }))["copy solve.rebus"]).toBe(
      "Rebus (ios: Letters)",
    );
  });
});

describe("what has changed since an article was read", () => {
  it("is nothing for one that was read as it is", () => {
    expect(changesSince(of("rebus"), of("rebus"))).toEqual([]);
  });

  it("is each thing that is new, different or no longer there", () => {
    const before = { same: "1", changed: "2", gone: "3" };
    const now = { same: "1", changed: "4", added: "5" };
    expect(changesSince(before, now)).toEqual([
      { item: "added", was: null, now: "5" },
      { item: "changed", was: "2", now: "4" },
      { item: "gone", was: "3", now: null },
    ]);
  });

  it("is everything for one that nobody has read", () => {
    expect(FILES.read).toBe("{}");
    expect(changesSince(undefined, of("first"))).toEqual([
      { item: "copy studio.start", was: null, now: "Start with a word" },
    ]);
  });
});
