import { describe, expect, it } from "vitest";
import { parseArticle } from "./parse";

const HEAD = `title: Put several letters in one square
group: playing
entry: REBUS
platforms: [web, ios, android]
why: The box explains a rebus only once it is open.`;
const ANSWER = `answer: Press the key, then type.`;

const article = (body = "", head = `${HEAD}\n${ANSWER}`) =>
  parseArticle("rebus", `---\n${head}\n---\n\n${body}`);
const good = (body?: string, head?: string) => {
  const { article: read, problems } = article(body, head);
  expect(problems).toEqual([]);
  return read!;
};
const rules = (body?: string, head?: string) =>
  article(body, head).problems.map((one) => one.rule);

describe("the head", () => {
  it("is read whole, and what may be left out reads as nothing", () => {
    expect(good()).toEqual({
      slug: "rebus",
      title: "Put several letters in one square",
      group: "playing",
      entry: "REBUS",
      platforms: ["web", "ios", "android"],
      flag: null,
      standIn: false,
      watches: { vectors: [], keys: [] },
      why: "The box explains a rebus only once it is open.",
      reader: null,
      answers: [
        {
          devices: ["web", "ios", "android"],
          words: [{ kind: "text", text: "Press the key, then type." }],
        },
      ],
      parts: [],
    });
  });

  it("takes a line on who the article is for", () => {
    const head = `${HEAD}\n${ANSWER}\nreader: Mei, on a laptop, who typed a letter too many.`;
    expect(good("", head).reader).toMatch(/^Mei/);
  });

  it("takes a flag, a stand-in's mark and what the article watches", () => {
    const read = good(
      "",
      `${HEAD}\n${ANSWER}\nflag: studio\nstandIn: true\nwatches:\n  vectors: [v1/comparator]\n  keys: [solve.rebus.hint]`,
    );
    expect(read.flag).toBe("studio");
    expect(read.standIn).toBe(true);
    expect(read.watches).toEqual({
      vectors: ["v1/comparator"],
      keys: ["solve.rebus.hint"],
    });
  });

  it("takes an answer for each device, and one for two of them", () => {
    const read = good(
      "",
      `${HEAD}\nanswer:\n  web: Press a key.\n  ios, android: Tap a key.`,
    );
    expect(read.answers.map((one) => one.devices)).toEqual([
      ["web"],
      ["ios", "android"],
    ]);
  });

  it.each([
    ["no head at all", "head", ""],
    ["a field nobody knows", "head", `${HEAD}\n${ANSWER}\nautor: me`],
    ["no reason why a screen could not say it", "head", "title: A\ngroup: b"],
    ["a flag that is no feature", "flag", `${HEAD}\n${ANSWER}\nflag: studios`],
    [
      "a device nobody has",
      "platform",
      `${HEAD.replace("android", "watch")}\n${ANSWER}`,
    ],
    [
      "an answer that leaves a device out",
      "answer",
      `${HEAD}\nanswer:\n  web: Press a key.`,
    ],
    [
      "an entry that is no word",
      "head",
      `${HEAD.replace("REBUS", "re-bus")}\n${ANSWER}`,
    ],
  ])("refuses %s", (_what, rule, head) => {
    expect(rules("", head)).toContain(rule);
  });
});

describe("the body", () => {
  it("is parts under headings, each with an address, and a flag and devices of its own", () => {
    const read = good(
      "First.\n\n## On a phone\n\nplatform: ios, android\nflag: studio\n\nTap it.\n\n## What's next?\n\nNothing.\n",
    );
    expect(
      read.parts.map(({ id, title, flag, platforms, line }) => ({
        id,
        title,
        flag,
        platforms,
        line,
      })),
    ).toEqual([
      { id: null, title: null, flag: null, platforms: null, line: 10 },
      {
        id: "on-a-phone",
        title: "On a phone",
        flag: "studio",
        platforms: ["ios", "android"],
        line: 12,
      },
      {
        id: "whats-next",
        title: "What's next?",
        flag: null,
        platforms: null,
        line: 19,
      },
    ]);
  });

  it("is paragraphs and lists, which may run over lines", () => {
    const [part] = good(
      "One\ntwo.\n\n1. Tap\n   it.\n2. Done.\n\n- A\n- B\n",
    ).parts;
    expect(part!.blocks).toEqual([
      { kind: "text", line: 10, words: [{ kind: "text", text: "One two." }] },
      {
        kind: "list",
        line: 13,
        ordered: true,
        items: [
          [{ kind: "text", text: "Tap it." }],
          [{ kind: "text", text: "Done." }],
        ],
      },
      {
        kind: "list",
        line: 17,
        ordered: false,
        items: [[{ kind: "text", text: "A" }], [{ kind: "text", text: "B" }]],
      },
    ]);
  });

  it("quotes a name by its key, a shortcut by its id, and links to an article", () => {
    const [part] = good(
      "Press {keys:rebus} or {arrival.welcome.continueWith provider=apple}, then [join](join).",
    ).parts;
    expect(part!.blocks[0]).toMatchObject({
      words: [
        { kind: "text", text: "Press " },
        { kind: "keys", shortcut: "rebus" },
        { kind: "text", text: " or " },
        {
          kind: "name",
          key: "arrival.welcome.continueWith",
          args: { provider: "apple" },
        },
        { kind: "text", text: ", then " },
        { kind: "link", text: "join", to: "join" },
        { kind: "text", text: "." },
      ],
    });
  });

  it.each([
    ["bold, since a name is bold by itself", "Press **Rebus**."],
    ["code", "Press `Esc`."],
    ["a picture", "![A board](board.png)"],
    ["a heading of another size", "### Small"],
    ["a quotation", "> Said"],
    ["a table", "| a | b |"],
    ["HTML", "A <b>name</b>."],
    ["a link out of the help", "[Crossy](https://crossy.party)"],
    ["a name that is not closed", "Press {solve.rebus.start."],
    ["braces round nothing", "Press {}."],
  ])("refuses %s", (_what, body) => {
    expect(rules(body)).toEqual(["markup"]);
  });

  it("refuses two parts with one address, and a field that no part has", () => {
    expect(rules("## A b\n\nOne.\n\n## A B\n\nTwo.")).toEqual(["part"]);
    expect(rules("## A\n\nplatfrom: web\n\nOne.")).toEqual(["part"]);
    expect(rules("## A\n\nplatform: web, watch\n\nOne.")).toEqual(["platform"]);
    expect(rules("## A\n\nflag: nobody\n\nOne.")).toEqual(["flag"]);
  });

  it("refuses a part for a device the article does not speak of", () => {
    const head = `${HEAD.replace(", ios, android", "")}\n${ANSWER}`;
    expect(rules("## A\n\nplatform: ios\n\nOne.", head)).toEqual(["platform"]);
  });

  it("has boards, each a block of its own", () => {
    const [part] = good(
      "```board\nshows: room\nrows: [AB, CD]\n\nsays: Four letters.\n```",
    ).parts;
    expect(part!.blocks).toMatchObject([
      { kind: "board", line: 10, board: { says: "Four letters." } },
    ]);
    expect(rules("```board\nshows: room\n```")).toEqual(["board"]);
  });

  it("says the file and the line", () => {
    expect(article("One.\n\nPress `Esc`.").problems[0]!.where).toBe(
      "help/rebus.md:12",
    );
  });
});
