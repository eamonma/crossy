// The page behind a share link. It is a pure function of what is shared, so these drive it with no database.
import { describe, expect, it } from "vitest";
import { NUMBERS } from "@crossy/long-player";
import { Copy } from "@crossy/copy/server";
import type { ShareAssembly } from "./cardData";
import { groundOf } from "./record/ground";
import { SHAPES } from "./record/solve";
import { sayWho } from "./said";
import { shareShell } from "./shell";

function assembly(over: Partial<ShareAssembly["solve"]> = {}): ShareAssembly {
  return {
    solve: {
      title: "Second Breakfast",
      facts: ["22 Dec 2026", "1 hr 20 min"],
      ...{ rows: 2, cols: 2, mask: ["..", ".."] },
      people: [
        { name: "Sena Aydın", slot: 0, persona: "a workhorse" },
        { name: "ليلى", slot: 3, persona: "a metronome" },
        { name: "Someone", slot: null, persona: null },
      ],
      ...{ squares: [0, 1, 2, 0], order: [2, 0, 1, 3] },
      instead: { name: "Someone", title: "2 × 2 crossword" },
      ...over,
    },
    kinds: ["workhorse.name", "metronome.name", null],
  };
}
const SHARE = "https://crossy.ing/s/AAAA";
const shellOf = (a: ShareAssembly = assembly()): string =>
  shareShell({
    shareUrl: SHARE,
    appOrigin: "https://crossy.party",
    assembly: a,
  });
const tag = (html: string, name: string): string | undefined =>
  new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`).exec(
    html,
  )?.[1];

describe("the page behind a share link (PROTOCOL.md section 12, GET /s/{token})", () => {
  it("has the title, the day, the time and everybody with what they were like as real text, in their order", () => {
    const html = shellOf();
    expect(html).toContain('<h1 dir="auto">Second Breakfast</h1>');
    expect(html).toContain('<p class="facts">22 Dec 2026 · 1 hr 20 min</p>');
    const people = [...html.matchAll(/<li .*<\/li>/g)].map(([li]) =>
      li.replace(/<\/span><span[^>]*>/g, ": ").replace(/<[^>]+>/g, ""),
    );
    expect(people).toEqual([
      "Sena Aydın: a workhorse",
      "ليلى: a metronome",
      "Someone",
    ]);
  });

  it("puts each person's own colour before their name, and nobody's where nobody remembers it", () => {
    const { people } = NUMBERS.colours.day;
    const colours = [...shellOf().matchAll(/--colour:(#\w{6})/g)];
    expect(colours.map(([, colour]) => colour)).toEqual([
      people[0],
      people[3],
      people[12],
    ]);
  });

  it("shows the picture that suits the window and the ground, and keeps its room before it comes", () => {
    const html = shellOf();
    const { page, pageTall } = SHAPES;
    const at = (variant: string, ground: string): string =>
      `${SHARE}/card.png?v=2&amp;variant=${variant}&amp;ground=${ground}`;
    expect([...html.matchAll(/<source .*>|<img .*?alt/g)].join("\n")).toBe(
      [
        `<source media="(min-width: 860px) and (prefers-color-scheme: dark)" srcset="${at("page", "dark")}" width="${page[0]}" height="${page[1]}">`,
        `<source media="(min-width: 860px)" srcset="${at("page", "light")}" width="${page[0]}" height="${page[1]}">`,
        `<source media="(prefers-color-scheme: dark)" srcset="${at("page-tall", "dark")}" width="${pageTall[0]}" height="${pageTall[1]}">`,
        `<img src="${at("page-tall", "light")}" width="${pageTall[0]}" height="${pageTall[1]}" alt`,
      ].join("\n"),
    );
    // The page is the colour of the picture's own ground, so the picture has no edge.
    expect(html).toContain(`--ground:${groundOf(false)}`);
    expect(html).toContain(`--ground:${groundOf(true)}`);
  });

  it("tells a chat what everyone was like and nobody's name, beside the wide picture under this drawing's address", () => {
    const html = shellOf({
      ...assembly(),
      kinds: ["workhorse.name", "metronome.name"],
    });
    expect(tag(html, "og:description")).toBe(
      "A workhorse and a metronome solved this on Crossy.",
    );
    expect(tag(html, "og:image")).toBe(`${SHARE}/card.png?v=2`);
    expect(tag(html, "og:image:width")).toBe("1200");
    expect(tag(html, "og:image:height")).toBe("630");
    expect(tag(html, "og:url")).toBe(SHARE);
    expect(tag(html, "twitter:card")).toBe("summary_large_image");
    const head = html.slice(0, html.indexOf("</head>"));
    for (const { name } of assembly().solve.people)
      expect(head).not.toContain(name);
    expect(sayWho([null, null])).toBe(
      Copy.share.page.description({ company: "together" }),
    );
  });

  it("asks not to be listed by a search, since the names were only ever in a picture", () => {
    expect(tag(shellOf(), "robots")).toBe("noindex");
  });

  it("INV-6: has no field a letter of the board could be in, and says nothing of who placed which square", () => {
    const { solve } = assembly();
    expect(Object.keys(solve).sort()).toEqual([
      ...["cols", "facts", "instead", "mask", "order", "people"],
      ...["rows", "squares", "title"],
    ]);
    // Two solves that differ in who placed what are one page: it is only in the picture.
    expect(shellOf(assembly({ squares: [1, 0, 0, 2] }))).toBe(shellOf());
    expect(shellOf()).not.toMatch(/<script|<text|<svg/);
  });

  it("escapes a hostile title and a hostile name wherever they are", () => {
    const bad = `"><script>alert(1)</script>&'`;
    const html = shellOf(
      assembly({
        title: bad,
        people: [{ name: bad, slot: 0, persona: null }],
      }),
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain('="">');
    expect(html.match(/<\/title>/g)).toHaveLength(1);
  });

  it("has no list where nobody is known, for a game with no log", () => {
    const html = shellOf({ ...assembly({ people: [] }), kinds: [] });
    expect(html).not.toContain("<ul>");
    expect(tag(html, "og:description")).toBe("Solved together on Crossy.");
  });
});
