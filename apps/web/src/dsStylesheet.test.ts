// What the design-system validator says of a stylesheet (scripts/ds-stylesheet.ts), held against a small
// token doc, so no expectation here moves when the real tokens do.
import { describe, expect, it } from "vitest";
import { validateStylesheet } from "../scripts/ds-stylesheet";
import { readSystem } from "../scripts/ds-system";

const TOKENS = `---
color:
  primitives:
    sand:
      3: ["#f1f0ef", "#222221"]
      11: ["#63635e", "#b5b3ad"]
    gold:
      8: "#cbb99f"
  roles:
    fill-quiet: sand-3
    text-muted: sand-11
    focus-ring: gold-8
type:
  weight:
    regular: 400
    semibold: 600
  scale:
    ui: [0.875rem, 1.25rem, 0em]
    body: [1rem, 1.5rem, 0em]
spacing:
  1: 4px
  2: 8px
  4: 16px
radius:
  2: 4px
  3: 6px
  pill: 999px
z:
  dropdown: 50
  dialog: 100
drawings:
  art/moon.css: The moon over the board.
---

# Tokens
`;

const metas = [
  { file: "apps/web/src/components/ui/button.meta.ts", component: "Button" },
  { file: "apps/web/src/components/ui/input.meta.ts", component: "Input" },
  {
    file: "apps/web/src/components/ui/dropdown-menu.meta.ts",
    component: "DropdownMenu",
  },
].map(({ file, component }) => ({
  file,
  meta: { component, whenNotToUse: [], example: "" },
}));

const system = readSystem(TOKENS);
const check = (css: string, file = "ui/thing.css") =>
  validateStylesheet(`apps/web/src/${file}`, css, system, metas);
const only = (rule: string, css: string, file?: string) =>
  check(css, file).filter((f) => f.rule === rule);
const texts = (rule: string, css: string, file?: string) =>
  only(rule, css, file).map((f) => f.text);

describe("what is right in a stylesheet", () => {
  it("has nothing to say of a page laid out in tokens", () => {
    expect(
      check(`
        .page { display: grid; gap: var(--spacing-4); padding: 0 var(--spacing-2) 2px; z-index: 2; }
        .page > .name {
          color: var(--color-text-muted);
          font-size: var(--text-ui);
          font-weight: var(--font-weight-semibold);
          line-height: var(--text-ui--line-height);
          border-radius: var(--radius-3) 50%;
        }
        @media (min-width: 48rem) { .page { margin-inline: auto; } }
      `),
    ).toEqual([]);
  });

  it("does not read a comment, a mask's alpha or an address as a colour", () => {
    expect(
      check(`
        /* #ff0000, 13px */
        .fade { mask-image: linear-gradient(#000, transparent); clip-path: url(#abc); }
      `),
    ).toEqual([]);
  });
});

describe("line-height", () => {
  it("names the token when a type size's own line is typed again", () => {
    const [f] = only(
      "line-height",
      `.a {\n  font-size: var(--text-ui);\n  line-height: 1.25rem;\n}`,
    );
    expect(f).toMatchObject({ line: 3, text: "line-height: 1.25rem" });
    expect(f!.message).toContain("var(--text-ui--line-height)");
    expect(f!.message).toContain("text-ui");
  });

  it("asks for the line of a type size that comes without one", () => {
    const [f] = only("line-height", `.a { font-size: var(--text-body); }`);
    expect(f!.text).toBe("font-size: var(--text-body)");
    expect(f!.message).toContain("var(--text-body--line-height)");
  });

  it("holds any other number, and lets one line of one glyph be", () => {
    expect(texts("line-height", `.a { line-height: 1.3; }`)).toEqual([
      "line-height: 1.3",
    ]);
    expect(texts("line-height", `.a { line-height: 1; }`)).toEqual([]);
  });
});

describe("the values that have a token", () => {
  it.each([
    ["font-weight", "font-weight: 600", "var(--font-weight-semibold)"],
    ["font-weight", "font-weight: bold", "var(--font-weight-semibold)"],
    ["font-weight", "font-weight: 450", "var(--font-weight-regular)"],
    ["spacing", "padding-left: 1rem", "var(--spacing-4)"],
    ["spacing", "margin: -8px", "calc(-1 * var(--spacing-2))"],
    ["radius", "border-radius: 999px", "var(--radius-pill)"],
    ["z-index", "z-index: 9999", "var(--z-dialog)"],
  ])("%s: %s has %s", (rule, declaration, token) => {
    const found = only(rule, `.a { ${declaration}; }`);
    expect(found).toHaveLength(1);
    expect(found[0]!.text).toBe(declaration);
    expect(found[0]!.message).toContain(token);
  });

  it("says each number of one value, with the steps either side of one off the scale", () => {
    const found = only("spacing", `.a { padding: 8px 13px; }`);
    expect(found.map((f) => f.text)).toEqual(["padding: 8px", "padding: 13px"]);
    expect(found[1]!.message).toContain("var(--spacing-2) (8px)");
    expect(found[1]!.message).toContain("var(--spacing-4) (16px)");
  });

  it("leaves a nudge of three pixels, a share and a sum", () => {
    expect(
      check(`.a { gap: 3px; margin: 10% auto; padding: calc(50% - 12px); }`),
    ).toEqual([]);
  });
});

describe("raw-color", () => {
  it("names the role a literal is, and knows a colour by its name", () => {
    const found = only(
      "raw-color",
      `.a { color: #63635e; background: hotpink url(red.png); }`,
    );
    expect(found.map((f) => f.text)).toEqual(["#63635e", "hotpink"]);
    expect(found[0]!.message).toContain("text-muted");
  });

  it("does not take a name that only holds a colour's for one", () => {
    expect(
      check(`.a { animation-name: red; color: var(--tan); grid-area: gold; }`),
    ).toEqual([]);
  });
});

describe("unknown-token", () => {
  it("holds a token nobody defines, and lets a sheet's own name be", () => {
    expect(
      texts(
        "unknown-token",
        `.a { --color-mine: var(--color-text-muted); color: var(--color-mine); fill: var(--color-lost); }`,
      ),
    ).toEqual(["var(--color-lost)"]);
  });
});

describe("focus-ring", () => {
  it("holds a ring written by hand, whatever draws it", () => {
    const found = only(
      "focus-ring",
      `.a:focus-visible { outline: 3px solid blue; }
       .b:has(:focus-visible) { box-shadow: 0 0 0 2px var(--color-focus-ring); }`,
    );
    expect(found.map((f) => f.text)).toEqual([
      ":focus-visible { outline }",
      ":focus-visible { box-shadow }",
    ]);
    expect(found[0]!.message).toContain("outline-offset: -2px");
    expect(found[0]!.message).toContain("focus-host");
  });

  it("lets a control say where its ring stands", () => {
    expect(check(`.a { outline-offset: -2px; }`)).toEqual([]);
  });

  it("holds a ring taken away", () => {
    expect(texts("focus-ring", `.a { outline: none; }`)).toEqual([
      "{ outline: none }",
    ]);
  });
});

describe("shared-part", () => {
  it("holds a stylesheet that restyles a part, and names the part", () => {
    const css = `.foot > button { height: 2.75rem; }
      .foot [data-slot="dropdown-menu-item"] { padding-block: var(--spacing-1); }`;
    const found = only("shared-part", css);
    expect(found.map((f) => f.text)).toEqual([
      "button { height }",
      '[data-slot="dropdown-menu-item"] { padding-block }',
    ]);
    expect(found[0]!.message).toContain("<Button>");
    expect(found[0]!.message).toContain("components/ui/button.meta.ts");
    expect(found[1]!.message).toContain("<DropdownMenu>");
  });

  it("sees through nesting, a list and :is()", () => {
    expect(
      texts(
        "shared-part",
        `.foot { & > button { &:hover { color: inherit; } } }
         .a, .b :is([data-slot="button"], .c)::after { content: ""; }`,
      ),
    ).toEqual(["button { color }", '[data-slot="button"]::after { content }']);
  });

  it("lets a page place a part, and style a control with a class of its own", () => {
    expect(
      check(`.foot > button { margin-left: auto; width: 100%; grid-area: end; }
             .foot > button.key { height: 3rem; }
             .foot > button > .mark { opacity: 0.5; }`),
    ).toEqual([]);
  });
});

describe("a drawing", () => {
  const css = `.moon { color: #fe0; padding: 13px; font-weight: 650; z-index: 40; line-height: 1.1; }`;

  it("keeps its own colours and measures", () => {
    expect(check(css, "art/moon.css")).toEqual([]);
    expect(check(css).length).toBeGreaterThan(4);
  });

  it("is still held on controls and on the type scale", () => {
    expect(
      check(
        `.moon button { background: none; } .moon:focus-visible { outline: 1px solid; } .moon p { font-size: 13px; }`,
        "art/moon.css",
      ).map((f) => f.rule),
    ).toEqual(["shared-part", "focus-ring", "type-scale"]);
  });
});
