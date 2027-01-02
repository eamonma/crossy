import { FEATURES } from "@crossy/protocol";
import { describe, expect, it } from "vitest";
import { addressesOf, pageAt, siteFor } from "./site";
import { FILES, changedArticle, smallHelp } from "./small.test-util";

const open = (changed = {}) =>
  smallHelp({
    contents: FILES.contents.replace("open: false", "open: true"),
    ...changed,
  });

describe("the site somebody is given", () => {
  it("is nothing while the help is closed, whatever they have", () => {
    for (const features of [[], FEATURES]) {
      const site = siteFor(smallHelp(), features);
      expect(site).toBeNull();
      expect(addressesOf(site)).toEqual([]);
      expect(pageAt(site, "/help")).toBeNull();
      expect(pageAt(site, "/help/rebus")).toBeNull();
    }
  });

  it("has every article, in groups, with names and keys as the screen has them", () => {
    const site = siteFor(open(), ["studio"])!;
    expect(site.groups).toEqual([
      {
        title: "Playing",
        articles: [
          { slug: "rebus", title: "Put several letters in one square" },
        ],
      },
      {
        title: "The Studio",
        articles: [{ slug: "first", title: "Make your first puzzle" }],
      },
    ]);
    const { answers, parts } = site.articles["rebus"]!;
    expect(answers).toEqual([
      {
        devices: ["web", "ios", "android"],
        words: [
          { kind: "text", text: "Press " },
          { kind: "name", text: "Rebus" },
          { kind: "text", text: ", then type." },
        ],
      },
    ]);
    expect(parts[0]!.blocks[0]).toMatchObject({
      words: [
        { kind: "text", text: "Press " },
        { kind: "keys", chords: ["Escape", "Insert"] },
        { kind: "text", text: " on a keyboard." },
      ],
    });
  });

  it("prints an apostrophe as the website does", () => {
    const site = siteFor(
      open(changedArticle("rebus", "on a keyboard", "on Mei's keyboard")),
      [],
    );
    expect(JSON.stringify(site)).toContain("Mei’s");
  });

  it("has neither an article nor a part whose feature somebody does not have", () => {
    const site = siteFor(open(), [])!;
    expect(site.groups.map((one) => one.title)).toEqual(["Playing"]);
    expect(Object.keys(site.articles)).toEqual(["rebus"]);
    expect(site.articles["rebus"]!.parts.map((one) => one.title)).toEqual([
      null,
    ]);
    expect(site.crossword.entries.map((one) => one.slug)).toEqual(["rebus"]);
  });

  it("answers the address of a hidden article as it answers one that never was", () => {
    const site = siteFor(open(), []);
    expect(addressesOf(site)).toEqual(["/help", "/help/rebus"]);
    expect(pageAt(site, "/help/first")).toBe(pageAt(site, "/help/nothing"));
    expect(pageAt(siteFor(open(), ["studio"]), "/help/first")).toMatchObject({
      title: "Make your first puzzle",
    });
    expect(pageAt(site, "/help")).toBe("contents");
  });

  it("gives nothing of how an article is kept", () => {
    const said = JSON.stringify(siteFor(open(), FEATURES));
    for (const kept of [
      "Nobody presses a key",
      "v1/comparator",
      "Mei",
      "pencil",
      "solve.rebus",
    ])
      expect(said).not.toContain(kept);
  });
});
