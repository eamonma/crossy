// Each check failing on purpose, on the small help (small.test-util.ts), with the message that gets it green.
import { describe, expect, it } from "vitest";
import type { Help } from "../help";
import {
  FILES,
  SOLVE,
  catalogOf,
  changedArticle,
  smallHelp,
} from "../small.test-util";
import { checkHelp } from "./index";

const rules = (help: Help) => checkHelp(help).map((one) => one.rule);
const only = (help: Help) => {
  const problems = checkHelp(help);
  expect(problems).toHaveLength(1);
  return problems[0]!;
};

it("the small help passes every check", () => {
  expect(checkHelp(smallHelp())).toEqual([]);
});

describe("names", () => {
  it("name-missing: a key that has gone", () => {
    const gone = smallHelp(changedArticle("rebus", "solve.rebus", "solve.reb"));
    expect(only(gone)).toMatchObject({
      rule: "name-missing",
      where: "help/rebus.md:1",
      message: expect.stringContaining("solve.reb"),
    });
  });

  it("name-platform: a key that one of the part's devices never shows", () => {
    const phones = changedArticle(
      "rebus",
      "Press {solve",
      "Press {solve.pencil} and {solve",
    );
    expect(only(smallHelp(phones))).toMatchObject({
      rule: "name-platform",
      message: expect.stringMatching(
        /never shown on web.*platform: ios, android/,
      ),
    });
  });

  it("is content with such a key in a part for the devices that show it", () => {
    const phones = changedArticle(
      "rebus",
      "## In a puzzle",
      "## On a phone\n\nplatform: ios, android\n\nTap {solve.pencil}.\n\n## In a puzzle",
    );
    expect(checkHelp(smallHelp(phones))).toEqual([]);
  });

  it("name-differs: a key with other words on one of the part's devices", () => {
    const catalog = catalogOf(
      SOLVE.replace(
        "    note: The key.\n",
        "    note: The key.\n    overrides:\n      ios: { text: Letters, why: Shorter. }\n",
      ),
    );
    expect(only(smallHelp({ catalog })).rule).toBe("name-differs");
  });

  it("name-arguments: an argument left out, or one the key does not take", () => {
    expect(
      rules(
        smallHelp(
          changedArticle("rebus", "{solve.rebus}", "{solve.rebus count=2}"),
        ),
      ),
    ).toEqual(["name-arguments"]);
  });

  it("shortcut-missing, and watch-missing for a key or a folder that has gone", () => {
    expect(
      rules(smallHelp(changedArticle("rebus", "keys:rebus", "keys:rebux"))),
    ).toEqual(["shortcut-missing"]);
    expect(
      rules(
        smallHelp(
          changedArticle(
            "rebus",
            "[v1/comparator]",
            "[v2]\n  keys: [solve.gone]",
          ),
        ),
      ),
    ).toEqual(["watch-missing", "watch-missing"]);
  });
});

describe("coverage", () => {
  const coverage = (from: string, to: string) =>
    smallHelp({ coverage: FILES.coverage.replace(from, to) });

  it("surface-uncovered: a surface nobody has decided about", () => {
    expect(
      only(
        coverage(
          "  pill: { none: The button is its own words on somebody else's page. }\n",
          "",
        ),
      ),
    ).toMatchObject({
      rule: "surface-uncovered",
      where: "help/coverage.yaml",
      message: expect.stringContaining("copy/pill.yaml"),
    });
  });

  it("surface-unknown: a line for a surface that has gone", () => {
    expect(rules(coverage("  solve:", "  solved: [rebus]\n  solve:"))).toEqual([
      "surface-unknown",
    ]);
  });

  it("article-unknown: an article that is neither written nor planned", () => {
    expect(rules(coverage("[rebus, pencil]", "[rebus, pen]"))).toEqual([
      "article-unknown",
    ]);
  });

  it.each(["Later.", "Not yet written, so nothing here.", "Obvious"])(
    "no-reason: %s is not a reason for none",
    (reason) => {
      expect(
        rules(
          coverage(
            "The button is its own words on somebody else's page.",
            reason,
          ),
        ),
      ).toEqual(["no-reason"]);
    },
  );

  it("planned-written: a plan whose article is there", () => {
    expect(
      rules(coverage("planned:\n", "planned:\n  first: Make a puzzle\n")),
    ).toEqual(["planned-written"]);
  });

  it("surface-gated: a gated surface covered only by what everybody is given", () => {
    expect(
      rules(coverage("studio: [first]", "studio: [pencil, rebus]")),
    ).toEqual([]);
    const open = changedArticle("rebus", "\nflag: studio\n", "");
    const bare = {
      ...open,
      articles: {
        ...open.articles,
        rebus: open
          .articles!["rebus"]!.replace(
            "In the Studio too. See [the first puzzle](first).",
            "Here too.",
          )
          .replace("In a puzzle you make", "More"),
      },
    };
    expect(
      rules(
        smallHelp({
          ...bare,
          coverage: FILES.coverage.replace(
            "studio: [first]",
            "studio: [rebus]",
          ),
        }),
      ),
    ).toEqual(["surface-gated"]);
  });
});

describe("gates", () => {
  const ungated = changedArticle("first", "flag: studio\n", "");

  it("gated-name: a name of a gated surface, quoted without the flag", () => {
    const leak = changedArticle(
      "rebus",
      "on a keyboard",
      "on a keyboard, or {studio.start}",
    );
    expect(only(smallHelp(leak))).toMatchObject({
      rule: "gated-name",
      where: "help/rebus.md:12",
      message: expect.stringContaining("flag: studio"),
    });
  });

  it("gated-word: a feature's own name in words for everybody", () => {
    const leak = changedArticle("rebus", "on a keyboard", "in the Studio");
    expect(only(smallHelp(leak)).rule).toBe("gated-word");
    const title = {
      contents: FILES.contents.replace(
        "title: Playing",
        "title: Playing and crews",
      ),
    };
    expect(only(smallHelp(title)).rule).toBe("gated-word");
  });

  it("gated-link: a link that only some of its readers could follow", () => {
    const leak = changedArticle(
      "rebus",
      "on a keyboard",
      "on a [keyboard](first)",
    );
    expect(only(smallHelp(leak)).rule).toBe("gated-link");
  });

  it("link-missing: a link to an article that is not there", () => {
    expect(
      rules(smallHelp(changedArticle("first", "(rebus)", "(pencil)"))),
    ).toEqual(["link-missing"]);
  });

  it("an article that loses its flag fails on every count", () => {
    expect(new Set(rules(smallHelp(ungated)))).toEqual(
      new Set(["gated-name", "group-gated", "surface-gated"]),
    );
  });

  it("surface-feature: a surface that belongs to a feature nobody has", () => {
    const catalog = catalogOf();
    const surfaces = catalog.surfaces.map((one) =>
      one.name === "studio" ? { ...one, feature: "atelier" } : one,
    );
    expect(rules(smallHelp({ catalog: { surfaces } }))).toContain(
      "surface-feature",
    );
  });
});

describe("contents", () => {
  const contents = (from: string, to: string) =>
    smallHelp({ contents: FILES.contents.replace(from, to) });

  it("group-missing, and group-lead for a lead that is not in its group", () => {
    expect(
      rules(
        smallHelp(changedArticle("rebus", "group: playing", "group: play")),
      ),
    ).toEqual(["group-missing", "group-lead"]);
    expect(rules(contents("lead: rebus", "lead: first"))).toEqual([
      "group-lead",
    ]);
  });

  it("entry-twice: one word in the crossword for two articles", () => {
    expect(
      rules(smallHelp(changedArticle("first", "entry: FIRST", "entry: REBUS"))),
    ).toEqual(["entry-twice"]);
  });
});

describe("reading", () => {
  const read = smallHelp();

  it("unread: what an article rests on has changed since somebody read it", () => {
    const now = smallHelp({
      catalog: catalogOf(SOLVE.replace("text: Rebus", "text: Letters")),
    });
    expect(only({ ...now, stamps: read.stamps })).toMatchObject({
      rule: "unread",
      where: "help/rebus.md",
      message: expect.stringMatching(
        /copy solve\.rebus.*pnpm help:read rebus.*pnpm help:stamp rebus/s,
      ),
    });
  });

  it("a key, a shortcut or a vector file that has gone is told once, as missing", () => {
    const without = (changed: Partial<Help>) =>
      rules({ ...read, ...changed, stamps: read.stamps });
    const catalog = catalogOf(SOLVE.replaceAll("rebus", "reb"));
    expect(without({ names: smallHelp({ catalog }).names })).toEqual([
      "name-missing",
    ]);
    expect(without({ shortcuts: {} })).toEqual(["shortcut-missing"]);
    expect(without({ vectors: new Map() })).toEqual(["watch-missing"]);
  });

  it("unread: one file gone from a watched folder that still has others", () => {
    const vectors = new Map([...read.vectors].slice(1));
    expect(rules({ ...read, vectors })).toEqual(["unread"]);
  });

  it("unread: an article nobody has read, and a stamp whose article has gone", () => {
    expect(rules({ ...read, stamps: {} })).toEqual(["unread", "unread"]);
    expect(rules({ ...read, stamps: { ...read.stamps, old: {} } })).toEqual([
      "stamp-unknown",
    ]);
  });
});

describe("endings", () => {
  const ending = (body: string) =>
    rules(smallHelp(changedArticle("rebus", "on a keyboard.", body)));

  it.each([
    "on a key with two letters on it.",
    "the key that has “a word in it.” Then type.",
    "the box for it: the one beside the square.",
  ])("ends-in-it: a sentence that trails off, as in: %s", (body) => {
    expect(ending(body)).toEqual(["ends-in-it"]);
  });

  it("looks at headings, titles, the answer, a board and what is planned", () => {
    for (const [from, to] of [
      ["In a puzzle you make", "What to do with it"],
      [
        "title: Put several letters in one square",
        "title: A square and the letters in it",
      ],
      ["then type.", "then type in it."],
      [
        "on a keyboard.",
        "here.\n\n```board\nshows: room\nrows: [AB, CD]\nsays: A room and the people in it\n```",
      ],
    ] as const)
      expect(rules(smallHelp(changedArticle("rebus", from, to)))).toEqual([
        "ends-in-it",
      ]);
    const planned = FILES.coverage.replace(
      "Write a guess in pencil",
      "The pencil, and what to do with it",
    );
    expect(only(smallHelp({ coverage: planned })).where).toBe(
      "help/coverage.yaml",
    );
  });

  it("lets a verb and it stand, and either of them inside a sentence", () => {
    expect(
      ending("to open it. Look in it and wait. HEART will replace it."),
    ).toEqual([]);
  });
});

describe("opening", () => {
  const open = FILES.contents.replace("open: false", "open: true");
  const written = FILES.coverage
    .replace("planned:\n  pencil: Write a guess in pencil\n", "")
    .replace("[rebus, pencil]", "[rebus]");

  it("open-planned: an open help with an article still to be written", () => {
    expect(only(smallHelp({ contents: open }))).toMatchObject({
      rule: "open-planned",
      where: "help/contents.yaml",
      message: expect.stringContaining("pencil"),
    });
  });

  it("open-stand-in: an open help with words that hold a place", () => {
    const standIn = changedArticle(
      "rebus",
      "entry: REBUS",
      "entry: REBUS\nstandIn: true",
    );
    expect(
      rules(smallHelp({ ...standIn, contents: open, coverage: written })),
    ).toEqual(["open-stand-in"]);
  });

  it("passes once everything is written", () => {
    expect(checkHelp(smallHelp({ contents: open, coverage: written }))).toEqual(
      [],
    );
  });
});
