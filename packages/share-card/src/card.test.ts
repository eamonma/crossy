// The completion card's contract (design/post-game/SHARE.md): the mask's geometry, the
// no-letters guarantee (INV-6 in spirit: the card spoils nothing), ground pairing, the
// solo ramp, the words arriving as data (docs/design/copy-catalog.md §8), and byte
// stability of a fixed fixture.
import { describe, expect, it } from "vitest";
import {
  completionBoardSvg,
  completionCardSvg,
  soloRampColor,
  BUDGETS,
  DARK_BOARD,
  LIGHT_BOARD,
  OWNER_TINT,
} from "./card";
import { BRAND, lockupSvg } from "./brand";
import { mixHex, parseHex } from "./color";
import type {
  OgCardData,
  ShareCardData,
  ShareCardSummaryWords,
  ShareCardWords,
} from "./types";

/** Explicit test words. The package holds no wording, so the words arrive here the way
 * the callers' do (web from @crossy/copy/web, the API from @crossy/copy/server). They are
 * the catalog's English today, so the committed snapshot holds the card byte for byte. */
const WORDS: ShareCardWords & ShareCardSummaryWords = {
  time: "Active time",
  solvers: "Solvers",
  squares: "Squares",
  sittings: "Sittings",
  sittingCount: ({ count }) => `${count} sittings`,
  firstSquare: "First square",
  lastSquare: "Last square",
  solvedBy: "Solved by",
  byline: ({ author, cols, rows }) => `by ${author} · ${cols}×${rows}`,
  size: ({ cols, rows }) => `${cols}×${rows}`,
  solverCount: ({ count }) => `${count} solvers`,
  squareCount: ({ count }) => `${count} squares`,
};

/** A 5x5 room: two blocks, three solvers, every white cell owned. */
function fixture(): OgCardData {
  const blocks = [4, 20];
  const ownersByCell: Record<number, number> = {};
  for (let cell = 0; cell < 25; cell += 1) {
    if (blocks.includes(cell)) continue;
    ownersByCell[cell] = cell % 3;
  }
  return {
    rows: 5,
    cols: 5,
    blocks,
    ownersByCell,
    solvers: [
      {
        name: "Ada",
        colorLight: "#8B68E8",
        colorDark: "#C0A8FF",
        title: { label: "The workhorse", detail: "11 squares filled" },
      },
      {
        name: "Brin",
        colorLight: "#F56C2A",
        colorDark: "#FF7C00",
        title: {
          label: "The closer",
          detail: "4 squares in the closing stretch",
        },
      },
      { name: "Cleo", colorLight: "#01887E", colorDark: "#16C2A5" },
    ],
    stats: {
      activeSeconds: 754,
      sittingCount: 2,
      solverCount: 3,
      squareCount: 23,
    },
    puzzle: { title: "Saturday Stumper", author: "E. Longo" },
    solvedOn: "Jul 17, 2026",
    words: WORDS,
  };
}

/** Every text run in the SVG (text and tspan content), XML-unescaped. */
function textRuns(svg: string): string[] {
  const runs: string[] = [];
  for (const m of svg.matchAll(/<(?:text|tspan)[^>]*>([^<]*)/g)) {
    const t = m[1]!.trim();
    if (t !== "") {
      runs.push(
        t
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&amp;/g, "&"),
      );
    }
  }
  return runs;
}

/** The board rect for a cell index: [x, y, fill]. */
function cellRect(
  svg: string,
  cell: number,
): { x: number; y: number; fill: string } {
  const m = new RegExp(
    `<rect data-cell="${cell}" x="([\\d.]+)" y="([\\d.]+)" width="[\\d.]+" height="[\\d.]+" fill="(#[0-9a-fA-F]{6})"/>`,
  ).exec(svg);
  expect(m, `cell ${cell} present`).not.toBeNull();
  return { x: Number(m![1]), y: Number(m![2]), fill: m![3]! };
}

describe("geometry: the mask decides the board (SHARE.md layout contract)", () => {
  it("portrait is 1080x1620 and og is 1200x630, viewBox included", () => {
    const d = fixture();
    const portrait = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    });
    expect(portrait.width).toBe(1080);
    expect(portrait.height).toBe(1620);
    expect(portrait.svg).toContain('viewBox="0 0 1080 1620"');
    const og = completionCardSvg(d, { ground: "light", variant: "og" });
    expect(og.width).toBe(1200);
    expect(og.height).toBe(630);
    expect(og.svg).toContain('viewBox="0 0 1200 630"');
  });

  it("draws every cell once, blocks in the game's cell-block tone, white cells washed (both variants)", () => {
    const d = fixture();
    for (const variant of ["portrait", "og"] as const) {
      const { svg } = completionCardSvg(d, { ground: "light", variant });
      expect(svg.match(/data-cell="/g)?.length).toBe(25);
      expect(cellRect(svg, 4).fill).toBe(LIGHT_BOARD.block);
      expect(cellRect(svg, 20).fill).toBe(LIGHT_BOARD.block);
      expect(cellRect(svg, 0).fill).not.toBe(LIGHT_BOARD.block);
    }
  });

  it("places cells row-major: cell 7 sits one row down, two columns across from cell 0", () => {
    const d = fixture();
    const { svg } = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    });
    const c0 = cellRect(svg, 0);
    const c1 = cellRect(svg, 1);
    const c7 = cellRect(svg, 7);
    const cell = c1.x - c0.x;
    expect(cell).toBeGreaterThan(0);
    expect(c7.x - c0.x).toBe(2 * cell);
    expect(c7.y - c0.y).toBe(cell);
  });

  it("the board has no rounded corners: no rx anywhere on a board cell", () => {
    const d = fixture();
    const { svg } = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    });
    expect(svg).not.toMatch(/data-cell="\d+"[^/]*rx=/);
  });
});

describe("the no-letters guarantee (INV-6 in spirit: the card spoils nothing)", () => {
  it("INV-6: every text run comes from an allowed field; adversarial data stays inert text", () => {
    const d: ShareCardData = {
      ...fixture(),
      solvers: [
        {
          name: `<script>alert("hi")</script>`,
          colorLight: "#8B68E8",
          colorDark: "#C0A8FF",
          title: { label: "The & wonder", detail: `"quoted" <detail>` },
        },
        { name: "Brin", colorLight: "#F56C2A", colorDark: "#FF7C00" },
      ],
      puzzle: { title: "A&W <Special>", author: "O'Neill" },
    };
    const { svg } = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    });
    // Still one well-formed document: no raw markup escaped its text node.
    expect(svg).not.toContain("<script>");
    // The complete set of rendered text, nothing else: chrome labels, stats, and the
    // caller's own display fields. No board letter can exist because none is ever
    // accepted as input; this pins that no OTHER string sneaks into a text node.
    const allowed = new Set([
      "Jul 17, 2026",
      "A&W <Special>",
      WORDS.byline({ author: "O'Neill", cols: 5, rows: 5 }),
      WORDS.time.toUpperCase(),
      WORDS.solvers.toUpperCase(),
      WORDS.squares.toUpperCase(),
      "12:34",
      WORDS.sittingCount({ count: 2 }),
      "3",
      "23",
      WORDS.solvedBy.toUpperCase(),
      // The hostile name, truncated at the credits budget like any other name.
      `<script>alert("` + "…",
      "The & wonder",
      `"quoted" <detail>`,
      "Brin",
    ]);
    for (const run of textRuns(svg)) {
      expect(
        allowed.has(run),
        `unexpected text run: ${JSON.stringify(run)}`,
      ).toBe(true);
    }
  });

  it("INV-6: the lockup is paths, not text, so branding needs no letters either", () => {
    const d = fixture();
    const { svg } = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    });
    expect(textRuns(svg)).not.toContain("Crossy");
  });
});

describe("the words arrive as data (copy-catalog.md §8: the card holds no wording of its own)", () => {
  /** Words no English card would ever paint, so any run the package wrote itself shows. */
  const MARKED: ShareCardWords & ShareCardSummaryWords = {
    time: "temps actif",
    solvers: "joueurs",
    squares: "cases",
    sittings: "séances",
    sittingCount: ({ count }) => `séances: ${count}`,
    firstSquare: "première case",
    lastSquare: "dernière case",
    solvedBy: "résolu par",
    byline: ({ author, cols, rows }) => `de ${author}, ${cols} sur ${rows}`,
    size: ({ cols, rows }) => `${cols} sur ${rows}`,
    solverCount: ({ count }) => `joueurs: ${count}`,
    squareCount: ({ count }) => `cases: ${count}`,
  };
  const marked = (over: Partial<OgCardData> = {}): OgCardData => ({
    ...fixture(),
    words: MARKED,
    ...over,
  });
  /** Runs that are the caller's own data or the card's numbers, never wording. */
  const DATA_RUNS = new Set([
    "Jul 17, 2026",
    "Saturday Stumper",
    "12:34",
    "2",
    "3",
    "23",
    "Ada",
    "Brin",
    "Cleo",
    "The workhorse",
    "11 squares filled",
    "The closer",
    "4 squares in the closing stretch",
  ]);

  it("every run on every variant is a supplied word, the caller's data, or a number", () => {
    const fillOrderByCell: Record<number, number> = { 0: 0, 24: 1 };
    const words = new Set([
      MARKED.time.toUpperCase(),
      MARKED.solvers.toUpperCase(),
      MARKED.squares.toUpperCase(),
      MARKED.sittings.toUpperCase(),
      MARKED.sittingCount({ count: 2 }),
      MARKED.firstSquare.toUpperCase(),
      MARKED.lastSquare.toUpperCase(),
      MARKED.solvedBy.toUpperCase(),
      MARKED.byline({ author: "E. Longo", cols: 5, rows: 5 }),
      MARKED.solverCount({ count: 3 }),
    ]);
    for (const variant of ["portrait", "og", "solo"] as const) {
      const { svg } = completionCardSvg(marked({ fillOrderByCell }), {
        ground: "light",
        variant,
      });
      for (const run of textRuns(svg)) {
        // The og statline flows its parts and separators through tspans.
        if (run === "·") continue;
        expect(
          words.has(run) || DATA_RUNS.has(run),
          `${variant} painted wording of its own: ${JSON.stringify(run)}`,
        ).toBe(true);
      }
    }
  });

  it("sets the labels in capitals itself, locale-invariant (INV-1: never toLocaleUpperCase)", () => {
    const runs = textRuns(
      completionCardSvg(marked(), { ground: "light", variant: "solo" }).svg,
    );
    expect(runs).toContain("PREMIÈRE CASE");
    expect(runs).toContain("DERNIÈRE CASE");
    expect(runs).toContain("SÉANCES");
    expect(runs).toContain("TEMPS ACTIF");
  });

  it("keeps its layout rules: the sittings line shows at 2 or more, the og third part falls back to squares", () => {
    const two = textRuns(
      completionCardSvg(marked(), { ground: "light", variant: "portrait" }).svg,
    );
    expect(two).toContain(MARKED.sittingCount({ count: 2 }));
    const once = marked({ stats: { ...fixture().stats, sittingCount: 1 } });
    expect(
      textRuns(
        completionCardSvg(once, { ground: "light", variant: "portrait" }).svg,
      ),
    ).not.toContain(MARKED.sittingCount({ count: 1 }));
    const og = textRuns(
      completionCardSvg(once, { ground: "light", variant: "og" }).svg,
    );
    expect(og).toContain(MARKED.solverCount({ count: 3 }));
    expect(og).toContain(MARKED.squareCount({ count: 23 }));
    const ogTwo = textRuns(
      completionCardSvg(marked(), { ground: "light", variant: "og" }).svg,
    );
    expect(ogTwo).toContain(MARKED.sittingCount({ count: 2 }));
    expect(ogTwo).not.toContain(MARKED.squareCount({ count: 23 }));
  });

  it("cuts the author to the variant's budget before the byline is worded, and shows the size alone without one", () => {
    const author = "A".repeat(BUDGETS.portraitAuthor + 5);
    const long = marked({ puzzle: { title: "T", author } });
    expect(
      textRuns(
        completionCardSvg(long, { ground: "light", variant: "portrait" }).svg,
      ),
    ).toContain(
      MARKED.byline({
        author: "A".repeat(BUDGETS.portraitAuthor - 1) + "…",
        cols: 5,
        rows: 5,
      }),
    );
    expect(
      textRuns(completionCardSvg(long, { ground: "light", variant: "og" }).svg),
    ).toContain(
      MARKED.byline({
        author: "A".repeat(BUDGETS.ogAuthor - 1) + "…",
        cols: 5,
        rows: 5,
      }),
    );
    const anonymous = marked({ puzzle: { title: "T", author: null } });
    expect(
      textRuns(
        completionCardSvg(anonymous, { ground: "light", variant: "portrait" })
          .svg,
      ),
    ).toContain(MARKED.size({ cols: 5, rows: 5 }));
  });

  it("the og variant demands the summary words in the type (only a caller that has them draws it)", () => {
    const { words, ...rest } = fixture();
    const portraitOnly: ShareCardData = {
      ...rest,
      words: {
        time: words.time,
        solvers: words.solvers,
        squares: words.squares,
        sittings: words.sittings,
        sittingCount: words.sittingCount,
        firstSquare: words.firstSquare,
        lastSquare: words.lastSquare,
        solvedBy: words.solvedBy,
        byline: words.byline,
        size: words.size,
      },
    };
    expect(
      completionCardSvg(portraitOnly, { ground: "light", variant: "portrait" })
        .width,
    ).toBe(1080);
    const og = { ground: "light", variant: "og" } as const;
    expect(() =>
      // @ts-expect-error the og summary needs solverCount and squareCount
      completionCardSvg(portraitOnly, og),
    ).toThrow();
  });
});

describe("ground pairing: each ground paints its own roster hex (SHARE.md)", () => {
  it("light tints Studio with colorLight; the dark hex appears nowhere", () => {
    const d = fixture();
    const { svg } = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    });
    expect(svg).toContain(mixHex(BRAND.studio, "#8B68E8", 0.8));
    expect(svg).toContain('fill="#8B68E8"'); // the credits chip wears the full hex
    expect(svg).not.toContain("#C0A8FF");
    expect(svg).not.toContain(mixHex(BRAND.observatory, "#C0A8FF", 0.8));
  });

  it("dark tints Observatory with colorDark; the light hex appears nowhere", () => {
    const d = fixture();
    const { svg } = completionCardSvg(d, {
      ground: "dark",
      variant: "portrait",
    });
    expect(svg).toContain(mixHex(BRAND.observatory, "#C0A8FF", 0.8));
    expect(svg).toContain('fill="#C0A8FF"');
    expect(svg).not.toContain("#8B68E8");
  });

  it("the card face follows the ground: Studio light, Observatory dark", () => {
    const d = fixture();
    const light = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    });
    const dark = completionCardSvg(d, { ground: "dark", variant: "portrait" });
    expect(light.svg).toContain(`fill="${BRAND.studio}"`);
    expect(dark.svg).toContain(`fill="${BRAND.observatory}"`);
  });
});

describe("truncation budgets (SHARE.md: no measurement, so budgets + ellipsis)", () => {
  it("ellipsizes an over-budget title, author, and name at their documented budgets", () => {
    const longTitle = "T".repeat(BUDGETS.portraitTitle + 10);
    const longAuthor = "A".repeat(BUDGETS.portraitAuthor + 10);
    const longName = "N".repeat(BUDGETS.creditName + 10);
    const d: ShareCardData = {
      ...fixture(),
      puzzle: { title: longTitle, author: longAuthor },
      solvers: [
        {
          name: longName,
          colorLight: "#8B68E8",
          colorDark: "#C0A8FF",
          title: { label: "The workhorse" },
        },
        { name: "Brin", colorLight: "#F56C2A", colorDark: "#FF7C00" },
      ],
    };
    const runs = textRuns(
      completionCardSvg(d, { ground: "light", variant: "portrait" }).svg,
    );
    expect(runs).toContain("T".repeat(BUDGETS.portraitTitle - 1) + "…");
    expect(runs).toContain(
      WORDS.byline({
        author: "A".repeat(BUDGETS.portraitAuthor - 1) + "…",
        cols: 5,
        rows: 5,
      }),
    );
    expect(runs).toContain("N".repeat(BUDGETS.creditName - 1) + "…");
    expect(runs).not.toContain(longTitle);
  });
});

describe("the credits seat everyone a room can hold (PERSONALITIES.md: everyone who placed a square)", () => {
  const room = (n: number): OgCardData => ({
    ...fixture(),
    rows: 15,
    cols: 15,
    solvers: Array.from({ length: n }, (_, i) => ({
      name: `Solver ${i + 1}`,
      colorLight: "#8B68E8",
      colorDark: "#C0A8FF",
      title: { label: `a wanderer ${i + 1}` },
    })),
  });
  /** The y of every credit's flowed line. */
  const lines = (svg: string): { y: number; size: number }[] =>
    [
      ...svg.matchAll(
        /<text x="[\d.]+" y="([\d.]+)" font-size="([\d.]+)"><tspan[^>]*>Solver /g,
      ),
    ].map((m) => ({ y: Number(m[1]), size: Number(m[2]) }));

  it.each([2, 4, 8, 12])("a room of %i, on every size", (n) => {
    for (const variant of ["portrait", "og"] as const) {
      const card = completionCardSvg(room(n), { ground: "light", variant });
      const runs = textRuns(card.svg);
      for (let i = 1; i <= n; i += 1) {
        expect(runs, variant).toContain(`Solver ${i}`);
        expect(runs, variant).toContain(`a wanderer ${i}`);
      }
      const margin = variant === "og" ? 60 : 72;
      for (const { y } of lines(card.svg))
        expect(y).toBeLessThanOrEqual(card.height - margin);
    }
  });

  it("og lines tighten only past what fits, and never touch", () => {
    const at = (n: number) =>
      lines(completionCardSvg(room(n), { ground: "light", variant: "og" }).svg);
    expect(at(5)[1]!.y - at(5)[0]!.y).toBe(38);
    expect(at(5)[0]!.size).toBe(22);
    const twelve = at(12);
    expect(twelve[1]!.y - twelve[0]!.y).toBeGreaterThan(twelve[0]!.size);
    expect(twelve[0]!.size).toBeGreaterThanOrEqual(16);
  });

  it("credits with no line under them stand closer, and the board takes the room", () => {
    const side = (d: OgCardData): number =>
      cellRect(
        completionCardSvg(d, { ground: "light", variant: "portrait" }).svg,
        1,
      ).x -
      cellRect(
        completionCardSvg(d, { ground: "light", variant: "portrait" }).svg,
        0,
      ).x;
    const plain = room(8);
    const lined = {
      ...plain,
      solvers: plain.solvers.map((s) => ({
        ...s,
        title: { label: "a wanderer", detail: "In every row." },
      })),
    };
    expect(side(plain)).toBeGreaterThan(side(lined));
  });
});

describe("the solo ramp (fill order, gold only where the brand allows it)", () => {
  it("is componentwise monotone toward gold as order advances (pale first, gold last)", () => {
    for (const ground of ["light", "dark"] as const) {
      const gold = parseHex(BRAND.gold)!;
      const from = parseHex(soloRampColor(0, ground))!;
      let prev = from;
      for (const t of [0.25, 0.5, 0.75, 1]) {
        const cur = parseHex(soloRampColor(t, ground))!;
        for (let ch = 0; ch < 3; ch += 1) {
          // Each channel moves from the pale end toward gold and never doubles back.
          const toward = gold[ch]! - from[ch]!;
          const step = cur[ch]! - prev[ch]!;
          expect(step * toward).toBeGreaterThanOrEqual(0);
        }
        prev = cur;
      }
      // The last square lands exactly on the brand gold.
      expect(soloRampColor(1, ground)).toBe(BRAND.gold.toLowerCase());
    }
  });

  it("paints the solo mosaic by fill order and shows the ramp key, no credits", () => {
    const base = fixture();
    const fillOrderByCell: Record<number, number> = {};
    let k = 0;
    for (let cell = 0; cell < 25; cell += 1) {
      if (base.blocks.includes(cell)) continue;
      fillOrderByCell[cell] = k / 22;
      k += 1;
    }
    const d: ShareCardData = { ...base, fillOrderByCell };
    const { svg } = completionCardSvg(d, { ground: "light", variant: "solo" });
    expect(cellRect(svg, 0).fill).toBe(soloRampColor(0, "light"));
    expect(cellRect(svg, 24).fill).toBe(soloRampColor(1, "light"));
    const runs = textRuns(svg);
    expect(runs).toContain(WORDS.firstSquare.toUpperCase());
    expect(runs).toContain(WORDS.lastSquare.toUpperCase());
    expect(runs).not.toContain(WORDS.solvedBy.toUpperCase());
    expect(runs).not.toContain("Ada");
  });
});

describe("the board-only render (the share page's replay hero, SHARE.md S3)", () => {
  it("emits a standalone viewBox exactly the board box with the full row-major mask and zero text nodes (INV-6: no letter-shaped field exists, and the board draws no text at all)", () => {
    const d = fixture();
    const board = completionBoardSvg(d, { ground: "light" });
    // 5 cols x 40px cell, no padding: the frame straddles the board edge from the
    // inside (the play grid's registration), so nothing spills or clips.
    expect(board.svg).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 [\d.]+ [\d.]+">/,
    );
    expect(board.width).toBe(5 * 40);
    expect(board.height).toBe(board.width); // 5x5 stays square
    expect(board.svg.match(/data-cell="/g)?.length).toBe(25);
    expect(board.svg).not.toContain("<text");
    expect(cellRect(board.svg, 4).fill).toBe(LIGHT_BOARD.block);
    // The frame rect: inset by half its stroke (40px cell -> 2.22 frame, 1.11 inset),
    // width the board minus one full stroke. Inside-registered, like the game board.
    expect(board.svg).toContain(
      `<rect x="1.11" y="1.11" width="197.78" height="197.78" fill="none" stroke="${LIGHT_BOARD.frame}" stroke-width="2.22"/>`,
    );
  });

  it("agrees with the card's mosaic: the identical OWNER_TINT wash per cell, per ground", () => {
    const d = fixture();
    const light = completionBoardSvg(d, { ground: "light" }).svg;
    expect(cellRect(light, 0).fill).toBe(
      mixHex(BRAND.studio, "#8B68E8", OWNER_TINT),
    );
    const card = completionCardSvg(d, {
      ground: "light",
      variant: "portrait",
    }).svg;
    expect(cellRect(light, 7).fill).toBe(cellRect(card, 7).fill);
    const dark = completionBoardSvg(d, { ground: "dark" }).svg;
    expect(cellRect(dark, 0).fill).toBe(
      mixHex(BRAND.observatory, "#C0A8FF", OWNER_TINT),
    );
    // Dark board chrome: blocks sink to the DARK_BOARD tone, not ink.
    expect(cellRect(dark, 4).fill).toBe(DARK_BOARD.block);
  });

  it("stamps the caller's class on open cells only; a block is chrome and never carries one", () => {
    const d = fixture();
    const { svg } = completionBoardSvg(d, {
      ground: "light",
      cellClassOf: (cell) => (cell === 4 || cell === 0 ? "rv k0" : undefined),
    });
    // Cell 0 (open) wears the class, after the fill so geometry parsing is untouched.
    expect(svg).toMatch(/<rect data-cell="0" [^>]*class="rv k0"\/>/);
    // Cell 4 is a block: even though the caller offered a class, none is stamped.
    expect(svg).not.toMatch(/<rect data-cell="4" [^>]*class=/);
    // An open cell the caller skipped stays classless.
    expect(svg).not.toMatch(/<rect data-cell="1" [^>]*class=/);
  });

  it("fillOrder painting is the solo gold ramp: pale first, brand gold last, no roster hex", () => {
    const base = fixture();
    const fillOrderByCell: Record<number, number> = {};
    let k = 0;
    for (let cell = 0; cell < 25; cell += 1) {
      if (base.blocks.includes(cell)) continue;
      fillOrderByCell[cell] = k / 22;
      k += 1;
    }
    const d: ShareCardData = { ...base, fillOrderByCell };
    const { svg } = completionBoardSvg(d, {
      ground: "light",
      painting: "fillOrder",
    });
    expect(cellRect(svg, 0).fill).toBe(soloRampColor(0, "light"));
    expect(cellRect(svg, 24).fill).toBe(soloRampColor(1, "light"));
    expect(svg).not.toContain(mixHex(BRAND.studio, "#8B68E8", OWNER_TINT));
  });
});

describe("the lockup's mark is Crosstopher asleep (brand.md: the record of a finished game, everyone gone home)", () => {
  // The asleep lockup's mark as generate.py emits it (docs/design/logo/asleep/lockup-*.svg): the
  // 32 box drawn at 24, the gold cell, (dark) the moonlit copy, then him.
  const ASLEEP = {
    light:
      '<g transform="scale(0.75)">' +
      '<rect x="13.7" y="6.5" width="18" height="18" rx="3.06" transform="rotate(4 22.7 15.5)" fill="#D9A43A"/>' +
      '<rect x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#17161A"/>' +
      "</g>",
    dark:
      '<g transform="scale(0.75)">' +
      '<rect x="13.7" y="6.5" width="18" height="18" rx="3.06" transform="rotate(4 22.7 15.5)" fill="#D9A43A"/>' +
      '<rect x="0.4747" y="4.2468" width="23.2" height="23.2" rx="3.944" transform="rotate(-6.2 12.0747 15.8468)" fill="#EDEAE2"/>' +
      '<rect x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#0C0B10"/>' +
      "</g>",
  } as const;
  /** The retired 3x3 grid mark's tells: its grid lines (light) and its bone plates (dark). */
  const GRID_LINES = "M8 0v24M16 0v24M0 8h24M0 16h24";
  const GRID_PLATE = '<rect width="7.375" height="7.375"';

  it("draws the asleep mark, light and dark, verbatim from the generator, and never the grid mark", () => {
    for (const ground of ["light", "dark"] as const) {
      const { svg } = lockupSvg(0, 0, 24, ground);
      expect(svg, ground).toContain(ASLEEP[ground]);
      expect(svg, ground).not.toContain(GRID_LINES);
      expect(svg, ground).not.toContain(GRID_PLATE);
    }
  });

  it("keeps the lockup's band: mark 24, gap 6, the wordmark after it, and the same width", () => {
    const { svg, width } = lockupSvg(10, 20, 48, "light");
    expect(width).toBeCloseTo((24 + 6 + 53.0415) * 2, 6);
    expect(svg.startsWith('<g transform="translate(10 20) scale(2)">')).toBe(
      true,
    );
    expect(svg.indexOf(ASLEEP.light)).toBeLessThan(
      svg.indexOf('<g transform="translate(30 0)">'),
    );
  });

  it("every variant's header carries it, on its own ground", () => {
    const d = fixture();
    for (const variant of ["portrait", "og", "solo"] as const) {
      for (const ground of ["light", "dark"] as const) {
        const { svg } = completionCardSvg(d, { ground, variant });
        expect(svg, `${variant}-${ground}`).toContain(ASLEEP[ground]);
        expect(svg, `${variant}-${ground}`).not.toContain(GRID_LINES);
        expect(svg, `${variant}-${ground}`).not.toContain(GRID_PLATE);
      }
    }
  });
});

describe("snapshot stability (a fixed fixture renders the same bytes forever)", () => {
  it("is a pure function: same data, same SVG, byte for byte", () => {
    const d = fixture();
    const a = completionCardSvg(d, { ground: "light", variant: "portrait" });
    const b = completionCardSvg(d, { ground: "light", variant: "portrait" });
    expect(a.svg).toBe(b.svg);
  });

  it("matches the committed snapshot for the fixed fixture (all three variants)", () => {
    const d = fixture();
    for (const variant of ["portrait", "og", "solo"] as const) {
      for (const ground of ["light", "dark"] as const) {
        expect(completionCardSvg(d, { ground, variant }).svg).toMatchSnapshot(
          `${variant}-${ground}`,
        );
      }
    }
  });

  it("matches the committed snapshot for the board-only render (both grounds)", () => {
    const d = fixture();
    for (const ground of ["light", "dark"] as const) {
      expect(completionBoardSvg(d, { ground }).svg).toMatchSnapshot(
        `board-only-${ground}`,
      );
    }
  });
});
