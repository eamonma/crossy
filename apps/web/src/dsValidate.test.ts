// The design-system validator (scripts/ds-validate.ts) checks what only TOKENS.md and the
// *.meta.ts files know. This suite holds each rule against a small token doc and a small
// set of metadata, so no expectation here moves when the real tokens do. The fixtures are
// strings: a fixture file under src/ would itself be scanned.
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { Finding, MetaEntry } from "../scripts/ds-findings";
import { readSystem } from "../scripts/ds-system";
import { generate } from "../scripts/ds-theme";
import {
  applyBaseline,
  applySuppressions,
  dedupe,
  gitBase,
  loadMetas,
  run,
  validateSource,
  type Base,
  type Baseline,
  type LintInfo,
  type LintReport,
} from "../scripts/ds-validate";

const TOKENS = `---
color:
  primitives:
    sand:
      1: ["#fdfdfc", "#111110"]
      2: ["#f9f9f8", "#191918"]
      3: ["#f1f0ef", "#222221"]
      6: ["#dad9d6", "#3b3a37"]
      11: ["#63635e", "#b5b3ad"]
      12: ["#21201c", "#eeeeec"]
    gold:
      8: "#cbb99f"
      9: "#978365"
  roles:
    background: [sand-2, sand-1]
    fill-quiet: sand-3
    fill-hover: sand-3
    text: sand-12
    text-muted: sand-11
    border: sand-6
    focus-ring: gold-8
type:
  family:
    display: serif
  scale:
    caption: [0.75rem, 1rem, 0em]
    ui: [0.875rem, 1.25rem, 0em]
    body: [1rem, 1.5rem, 0em]
    lead: [1.25rem, 1.75rem, 0em]
    display: ["clamp(2rem, 4vw, 3rem)", 1, 0em]
radius:
  2: 4px
  3: 6px
shadow:
  sm: 0 1px 2px 0 rgb(30 27 20 / 0.05)
motion:
  duration:
    fast: 120ms
  ease:
    out: cubic-bezier(0.16, 1, 0.3, 1)
z:
  dialog: 100
deprecated:
  shadcn:
    muted: fill-quiet
    muted-foreground: text-muted
    border: border
    primary-foreground: "#ffffff"
  radius:
    1: radius-2
    lg: radius-3
  theme:
    font-heading: font-display
  root:
    eg-ease-out: ease-out
  text:
    2: ui
    4: lead
    display-lg: display
---

# Tokens

## Color roles

### Surfaces

- **background**: the page behind everything.
  Use: the app shell.

### Fills

- **fill-quiet**, **fill-hover**: the neutral tint.
  Use: hover backgrounds and chips.

### Text

- **text**: reading text.
  Use: body copy.
- **text-muted**: the second voice.
  Use: secondary lines and labels.
  Avoid: anything faint on a fill.

### Lines

- **border**: the hairline.
  Use: dividers.

### Focus

- **focus-ring**: keyboard focus.
  Use: the focus-visible ring.

## Type

- **text-lead** (20px): the one line a surface leads with.
  Use: the active clue.

## Motion

Choreography keeps its own clocks (\`--ease-sticker-*\`, \`--duration-loupe\`). Those
are not tokens.
`;

const system = readSystem(TOKENS);

const metas: MetaEntry[] = [
  {
    file: "apps/web/src/components/ui/button.meta.ts",
    meta: {
      component: "Button",
      whenNotToUse: [
        {
          when: 'Adding a second variant="default" to a view that already has one.',
          why: "Two primary actions compete.",
          instead: 'variant="secondary" for the other action.',
        },
      ],
      limits: {
        maxLabelChars: 10,
        maxPerView: { prop: "variant", value: "default", max: 1 },
      },
      replaces: ["button"],
      example: "",
    },
  },
  {
    file: "apps/web/src/ui/Chip.meta.ts",
    meta: {
      component: "Chip",
      whenNotToUse: [],
      allowedClasses: ["mt-2", "w-full"],
      allowedStyles: ["width"],
      example: "",
    },
  },
];

const FILE = "apps/web/src/ui/Thing.tsx";

function check(source: string, file = FILE, eslintOff = new Set<string>()) {
  return validateSource(file, source, system, metas, { eslintOff });
}
const of = (findings: Finding[], rule: string) =>
  findings.filter((f) => f.rule === rule);

describe("raw-color", () => {
  it("names the one role that resolves to the literal, with its job", () => {
    const [f, ...rest] = of(check(`const c = "#dad9d6";\n`), "raw-color");
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ file: FILE, line: 1, text: "#dad9d6" });
    expect(f!.message).toContain("border");
    expect(f!.message).toContain("Use: dividers.");
  });

  it("names the one role within the merge threshold", () => {
    const [f] = of(check(`const c = "rgb(98, 98, 93)";\n`), "raw-color");
    expect(f!.text).toBe("rgb(98, 98, 93)");
    expect(f!.message).toContain("text-muted");
    expect(f!.message).toContain("Avoid: anything faint on a fill.");
  });

  it("lists every match and picks none when several roles fit", () => {
    const [f] = of(check(`const c = "#f1f0ef";\n`), "raw-color");
    expect(f!.message).toContain("fill-quiet");
    expect(f!.message).toContain("fill-hover");
    expect(f!.message).toContain("choose by job");
    expect(f!.message).not.toContain("Use bg-");
  });

  it("matches in the dark theme under a dark: variant", () => {
    const [f] = of(
      check(`const c = "dark:bg-[#111110] bg-[#978365]";\n`),
      "raw-color",
    );
    expect(f!.text).toBe("#111110");
    expect(f!.message).toContain("background");
  });

  it("reports a literal no role is near, without a suggestion", () => {
    const [f] = of(check(`const c = "oklch(0.7 0.2 140)";\n`), "raw-color");
    expect(f!.message).toContain("No role");
  });

  it("passes roles, comments and entities", () => {
    const source = `// was #dad9d6\nconst c = "bg-fill-quiet &#123; #1";\n`;
    expect(of(check(source), "raw-color")).toEqual([]);
  });

  it("stays off where ESLint's twin rule is off or disabled", () => {
    const source = `const a = "#dad9d6";\n`;
    expect(
      of(check(source, FILE, new Set(["shadcn/no-raw-colors"])), "raw-color"),
    ).toEqual([]);
    const disabled = `/* eslint-disable shadcn/no-raw-colors -- brand */\nconst a = "#dad9d6";\n/* eslint-enable shadcn/no-raw-colors */\nconst b = "#dad9d6";\n`;
    expect(of(check(disabled), "raw-color").map((f) => f.line)).toEqual([4]);
    const nextLine = `// eslint-disable-next-line shadcn/no-raw-colors -- brand\nconst a = "#dad9d6";\n`;
    expect(of(check(nextLine), "raw-color")).toEqual([]);
  });
});

describe("primitive-for-role", () => {
  it("names the role class when one role of the kind points at the primitive", () => {
    const [f, ...rest] = of(
      check(`<p className="hover:text-sand-11/80" />;\n`),
      "primitive-for-role",
    );
    expect(rest).toEqual([]);
    expect(f!.text).toBe("text-sand-11");
    expect(f!.message).toContain("text-text-muted");
    expect(f!.message).toContain("Use: secondary lines and labels.");
  });

  it("reads var() without a kind", () => {
    const [f] = of(
      check(`const s = { color: "var(--color-sand-6)" };\n`),
      "primitive-for-role",
    );
    expect(f!.message).toContain("var(--color-border)");
  });

  it("says nothing when no role, several roles or a role of another kind points at it", () => {
    const source = `<p className="bg-gold-9 bg-sand-3 text-sand-6 bg-sand-2" />;\n`;
    expect(of(check(source), "primitive-for-role")).toEqual([]);
  });

  it("holds a themed role to the theme the class applies in", () => {
    const [f] = of(
      check(`<p className="dark:bg-sand-1" />;\n`),
      "primitive-for-role",
    );
    expect(f!.message).toContain("bg-background");
  });

  it("suggests a role only where it fits the utility: focus for rings, lines for borders", () => {
    const found = of(
      check(
        `<p className="border-gold-8 divide-gold-8 focus-visible:ring-gold-8 outline-gold-8 ring-sand-6 border-sand-6" />;\n`,
      ),
      "primitive-for-role",
    );
    expect(found.map((f) => f.text)).toEqual([
      "ring-gold-8",
      "outline-gold-8",
      "border-sand-6",
    ]);
    expect(found[0]!.message).toContain("ring-focus-ring");
    expect(found[1]!.message).toContain("outline-focus-ring");
    expect(found[2]!.message).toContain("border-border");
  });

  it("leaves the system components alone", () => {
    const source = `<p className="text-sand-11" />;\n`;
    expect(
      of(
        check(source, "apps/web/src/components/ui/x.tsx"),
        "primitive-for-role",
      ),
    ).toEqual([]);
  });
});

describe("deprecated-token", () => {
  it("names the live token behind each alias", () => {
    const source = [
      `<p className="bg-muted text-muted-foreground" />;`,
      `<p className="rounded-lg rounded-t-1 font-heading" />;`,
      `const e = "var(--eg-ease-out)";`,
      `const b = "var(--border) var(--radius-lg)";`,
      `<p className="text-primary-foreground" />;`,
      ``,
    ].join("\n");
    const found = of(check(source), "deprecated-token");
    const fix = Object.fromEntries(found.map((f) => [f.text, f.message]));
    expect(Object.keys(fix).sort()).toEqual(
      [
        "bg-muted",
        "font-heading",
        "rounded-lg",
        "rounded-t-1",
        "text-muted-foreground",
        "text-primary-foreground",
        "var(--border)",
        "var(--eg-ease-out)",
        "var(--radius-lg)",
      ].sort(),
    );
    expect(fix["bg-muted"]).toContain("bg-fill-quiet");
    expect(fix["text-muted-foreground"]).toContain("text-text-muted");
    expect(fix["rounded-lg"]).toContain("rounded-3");
    expect(fix["rounded-t-1"]).toContain("rounded-t-2");
    expect(fix["font-heading"]).toContain("font-display");
    expect(fix["var(--eg-ease-out)"]).toContain("var(--ease-out)");
    expect(fix["var(--border)"]).toContain("var(--color-border)");
    expect(fix["var(--radius-lg)"]).toContain("var(--radius-3)");
    expect(fix["text-primary-foreground"]).toContain("#ffffff");
  });

  it("passes live names, and the system components", () => {
    const live = `<p className="border-border rounded-2 rounded-12 bg-fill-quiet" style={{ c: "var(--color-border)" }} />;\n`;
    expect(of(check(live), "deprecated-token")).toEqual([]);
    expect(
      of(
        check(
          `<p className="bg-muted" />;\n`,
          "apps/web/src/components/ui/x.tsx",
        ),
        "deprecated-token",
      ),
    ).toEqual([]);
  });
});

describe("deprecated-token: the old type steps", () => {
  it("names the role a numbered size resolves to, in classes and var()", () => {
    const source = [
      `<p className="text-2 md:text-4/7 sm:text-display-lg" />;`,
      `const s = { fontSize: "var(--text-4)" };`,
      ``,
    ].join("\n");
    const found = of(check(source), "deprecated-token");
    const fix = Object.fromEntries(found.map((f) => [f.text, f.message]));
    expect(Object.keys(fix).sort()).toEqual(
      ["text-2", "text-4", "text-display-lg", "var(--text-4)"].sort(),
    );
    expect(fix["text-2"]).toContain("text-ui");
    expect(fix["text-4"]).toContain("text-lead");
    expect(fix["text-display-lg"]).toContain("text-display");
    expect(fix["var(--text-4)"]).toContain("var(--text-lead)");
  });

  it("passes the roles, colour classes and the role's own parts", () => {
    const live = `<p className="text-ui text-lead/7 text-text-muted" style={{ lineHeight: "var(--text-lead--line-height)" }} />;\n`;
    expect(of(check(live), "deprecated-token")).toEqual([]);
  });

  it("reads var(--text-N) in a stylesheet", () => {
    const css = `.a {\n  font-size: calc(var(--text-2) * 2);\n}\n`;
    const [f, ...rest] = of(
      check(css, "apps/web/src/x/x.css"),
      "deprecated-token",
    );
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ line: 2, text: "var(--text-2)" });
    expect(f!.message).toContain("var(--text-ui)");
  });
});

describe("type-scale", () => {
  const sizes = (source: string, file = FILE, off = new Set<string>()) =>
    of(check(source, file, off), "type-scale");

  it("reports an arbitrary px or rem text size, with the roles and the nearest one", () => {
    const found = sizes(
      `<p className="text-[18px] md:text-[0.8125rem] text-[clamp(1rem,2vw,2rem)]" />;\n`,
    );
    expect(found.map((f) => f.text)).toEqual([
      "text-[18px]",
      "text-[0.8125rem]",
      "text-[clamp(1rem,2vw,2rem)]",
    ]);
    // 18px sits between body (16) and lead (20); a tie goes up. The role's line is quoted.
    expect(found[0]!.message).toContain(
      "Nearest: text-lead, or var(--text-lead) in CSS. text-lead: the one line a surface leads with. Use: the active clue.",
    );
    expect(found[1]!.message).toContain("text-ui");
    for (const f of found) {
      expect(f.message).toContain("text-caption (0.75rem)");
      expect(f.message).toContain("text-display (clamp(2rem, 4vw, 3rem))");
    }
  });

  it("reports a px or rem fontSize in a style object, and a bare number (React's px)", () => {
    const source = [
      `const a = { fontSize: 13 };`,
      `const b = { fontSize: "1.45rem", lineHeight: 1 };`,
      `<p style={{ fontSize: "12px" }} />;`,
      ``,
    ].join("\n");
    const found = sizes(source);
    expect(found.map((f) => [f.line, f.text])).toEqual([
      [1, "fontSize: 13"],
      [2, 'fontSize: "1.45rem"'],
      [3, 'fontSize: "12px"'],
    ]);
    expect(found[0]!.message).toContain("text-caption");
  });

  it("reports a px or rem font-size in a stylesheet, past comments", () => {
    const css = [
      `/* font-size: 99px; */`,
      `.a {`,
      `  font-size: 1.0625rem;`,
      `}`,
      `.b { font-size: var(--text-ui); }`,
      `.c { font-size: calc(var(--text-lead) * var(--cap-step, 1)); }`,
      `.d { font-size: 0.85em; }`,
      `.e { font-size: 11px }`,
      ``,
    ].join("\n");
    const found = sizes(css, "apps/web/src/x/x.css");
    expect(found.map((f) => [f.line, f.text])).toEqual([
      [3, "font-size: 1.0625rem"],
      [8, "font-size: 11px"],
    ]);
    expect(found[0]!.message).toContain("var(--text-body)");
  });

  it("passes roles, em sizes, colours, var(), computed sizes and SVG user units", () => {
    const source = [
      `<p className="text-ui text-[0.85em] text-[#fff] text-[var(--x)] text-text" />;`,
      `const a = { fontSize: "0.75em" };`,
      `const b = { fontSize: "var(--text-ui)" };`,
      `const c = { fontSize: size * 0.75 };`,
      `<text fontSize={9} />;`,
      ``,
    ].join("\n");
    expect(sizes(source)).toEqual([]);
  });

  it("stays off where ESLint's no-arbitrary-values is off or disabled (the projector view)", () => {
    const source = `<p style={{ fontSize: "clamp(0.9rem, 1.7vmin, 1.55rem)" }} className="text-[10px]" />;\n`;
    expect(sizes(source)).toHaveLength(2);
    expect(
      sizes(source, FILE, new Set(["shadcn/no-arbitrary-values"])),
    ).toEqual([]);
    const disabled = `// eslint-disable-next-line shadcn/no-arbitrary-values -- an emoji glyph\nconst a = { fontSize: "1.45rem" };\n`;
    expect(sizes(disabled)).toEqual([]);
  });
});

describe("focus-ring", () => {
  const rings = (source: string, file?: string) =>
    of(check(source, file), "focus-ring").map((f) => f.text);

  it("holds a ring in a class list, each class of it", () => {
    const [f] = of(
      check(`<b className="p-2 focus-visible:ring-2" />;\n`),
      "focus-ring",
    );
    expect(f!.message).toContain("focus-inset");
    expect(
      rings(
        `const A = "focus-visible:outline-none md:focus:border-gold-8 focus:text-text focus-inset";\n`,
      ),
    ).toEqual(["focus-visible:outline-none", "focus:border-gold-8"]);
  });

  it("holds a ring taken away, save from what only a script focuses", () => {
    expect(rings(`<b className={cn("outline-none", x)} />;\n`)).toEqual([
      "outline-none",
    ]);
    expect(
      rings(`<h2 tabIndex={-1} className={cn("outline-none", x)} />;\n`),
    ).toEqual([]);
  });

  it("leaves a system component its own", () => {
    expect(
      rings(
        `const A = "outline-none focus-visible:ring-2";\n`,
        "apps/web/src/components/ui/thing.tsx",
      ),
    ).toEqual([]);
  });
});

describe("unknown-token", () => {
  it("reports a token TOKENS.md does not define", () => {
    const source = [
      `const a = "var(--color-nope) var(--z-popover) var(--shadow-2xl)";`,
      `const b = "bg-sand-5 duration-(--duration-glacial)";`,
      ``,
    ].join("\n");
    expect(of(check(source), "unknown-token").map((f) => f.text)).toEqual([
      "var(--color-nope)",
      "var(--z-popover)",
      "var(--shadow-2xl)",
      "bg-sand-5",
      "--duration-glacial",
    ]);
  });

  it("passes defined tokens, other namespaces and the clocks listed as not tokens", () => {
    const source = `const a = "var(--color-sand-3) var(--z-dialog) var(--radius-lg) var(--sb-ease) var(--ease-sticker-pop) var(--duration-loupe) var(--shadow-sm, none)";\n`;
    expect(of(check(source), "unknown-token")).toEqual([]);
  });
});

describe("limit-label", () => {
  it("reports a literal label past maxLabelChars", () => {
    const source = `<Button>\n  <Icon /> Save every change\n</Button>;\n`;
    const [f, ...rest] = of(check(source), "limit-label");
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ line: 1, text: "Save every change" });
    expect(f!.message).toContain("17");
    expect(f!.message).toContain("10");
  });

  it("passes a short label and a label from the copy catalog", () => {
    const source = `<><Button>Save</Button><Button>{Copy.create.aVeryLongCatalogKeyIndeed}</Button><Other>Save every change</Other></>;\n`;
    expect(of(check(source), "limit-label")).toEqual([]);
  });
});

describe("limit-per-view", () => {
  const one = `<Button variant="default">A</Button>`;
  it("reports each instance past maxPerView, with the meta's why and instead", () => {
    const source = `<>\n${one}\n${one}\n${one}\n<Button variant="ghost">B</Button></>;\n`;
    const found = of(check(source), "limit-per-view");
    expect(found.map((f) => f.line)).toEqual([3, 4]);
    expect(found[0]!.text).toBe('Button variant="default"');
    expect(found[0]!.message).toContain("Two primary actions compete.");
    expect(found[0]!.message).toContain('variant="secondary"');
  });

  it("passes a file within the limit", () => {
    const source = `<>${one}<Button>B</Button><Button variant="ghost">C</Button></>;\n`;
    expect(of(check(source), "limit-per-view")).toEqual([]);
  });
});

describe("replaces", () => {
  it("reports the raw element at a call site", () => {
    const [f, ...rest] = of(
      check(`<div>\n<button type="button">x</button></div>;\n`),
      "replaces",
    );
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ line: 2, text: "<button>" });
    expect(f!.message).toContain("Button");
    expect(f!.message).toContain("button.meta.ts");
  });

  it("passes the component's own file and other elements", () => {
    expect(
      of(
        check(`<button />;\n`, "apps/web/src/components/ui/button.tsx"),
        "replaces",
      ),
    ).toEqual([]);
    expect(of(check(`<a href="/">x</a>;\n`), "replaces")).toEqual([]);
  });
});

describe("allowed-classes and allowed-styles", () => {
  it("reports what the metadata does not list", () => {
    const source = `<Chip className={cn("mt-2 p-4", on && "w-full bg-fill-quiet")} style={{ width: 1, height: 2 }} />;\n`;
    const found = check(source);
    expect(of(found, "allowed-classes").map((f) => f.text)).toEqual([
      "Chip p-4",
      "Chip bg-fill-quiet",
    ]);
    expect(of(found, "allowed-styles").map((f) => f.text)).toEqual([
      "Chip height",
    ]);
    expect(of(found, "allowed-classes")[0]!.message).toContain("mt-2, w-full");
  });

  it("passes listed values, and components whose metadata sets neither", () => {
    const source = `<><Chip className="mt-2 w-full" style={{ width: 1 }} /><Button className="p-4" style={{ height: 2 }}>x</Button></>;\n`;
    const found = check(source);
    expect(of(found, "allowed-classes")).toEqual([]);
    expect(of(found, "allowed-styles")).toEqual([]);
  });

  it("stays off where ESLint's no-restyle is off", () => {
    const source = `<Chip className="p-4" style={{ height: 2 }} />;\n`;
    const found = check(source, FILE, new Set(["shadcn/no-restyle"]));
    expect(of(found, "allowed-classes")).toEqual([]);
    expect(of(found, "allowed-styles")).toEqual([]);
  });
});

describe("one mistake, one diagnostic", () => {
  const finding: Finding = {
    file: FILE,
    line: 3,
    rule: "raw-color",
    text: "#dad9d6",
    message: "m",
  };
  const report = (over: Partial<LintReport>): LintReport => ({
    file: FILE,
    line: 3,
    ruleId: "shadcn/no-raw-colors",
    message: 'fill="#dad9d6" hardcodes a color.',
    active: false,
    ...over,
  });

  it("drops a finding ESLint already holds at the same file and line", () => {
    expect(dedupe([finding], [report({})])).toEqual({ kept: [], twinned: [] });
  });

  it("hands back the pair when ESLint's report is active, so the hook prints one", () => {
    const active = report({ active: true });
    expect(dedupe([finding], [active])).toEqual({
      kept: [],
      twinned: [{ finding, report: active }],
    });
  });

  it("keeps a finding on another line, about other text or from another plugin", () => {
    for (const other of [
      report({ line: 4 }),
      report({ message: 'fill="#000" hardcodes a color.' }),
      report({ ruleId: "no-restricted-syntax" }),
      report({ file: "apps/web/src/ui/Other.tsx" }),
    ])
      expect(dedupe([finding], [other]).kept).toEqual([finding]);
  });
});

describe("baseline keying", () => {
  const at = (line: number, text = "#dad9d6"): Finding => ({
    file: FILE,
    line,
    rule: "raw-color",
    text,
    message: "m",
  });
  const baseline: Baseline = { [FILE]: { "raw-color": { "#dad9d6": 1 } } };

  it("is by file, rule and text: a line shift creates nothing", () => {
    const result = applyBaseline([at(40)], baseline);
    expect(result.fresh).toEqual([]);
    expect(result.stale).toEqual([]);
    expect(result.next).toEqual(baseline);
  });

  it("fails a second instance of the same text because the count rose", () => {
    const result = applyBaseline([at(1), at(9)], baseline);
    expect(result.fresh.map((f) => f.line)).toEqual([1, 9]);
    expect(result.next).toEqual(baseline);
  });

  it("lowers counts to what is present and deletes zero entries", () => {
    const before: Baseline = {
      [FILE]: { "raw-color": { "#dad9d6": 3, "#000": 1 } },
      "apps/web/src/ui/Gone.tsx": { replaces: { "<button>": 2 } },
    };
    const result = applyBaseline([at(1), at(2)], before);
    expect(result.fresh).toEqual([]);
    expect(result.stale).toHaveLength(3);
    expect(result.next).toEqual({ [FILE]: { "raw-color": { "#dad9d6": 2 } } });
  });

  it("never baselines theme drift", () => {
    const drift: Finding = {
      file: "apps/web/src/tokens.generated.css",
      line: 1,
      rule: "theme-drift",
      text: "tokens.generated.css",
      message: "m",
    };
    const held: Baseline = {
      [drift.file]: { "theme-drift": { [drift.text]: 1 } },
    };
    expect(applyBaseline([drift], held).fresh).toEqual([drift]);
  });
});

describe("the command", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0))
      rmSync(root, { recursive: true, force: true });
  });

  const BASELINE = "apps/web/ds-baseline.json";
  const THING = "apps/web/src/ui/Thing.tsx";
  const OTHER = "apps/web/src/ui/Other.tsx";

  function repo(files: Record<string, string>): string {
    const root = mkdtempSync(join(tmpdir(), "ds-validate-"));
    roots.push(root);
    const all = {
      "apps/web/TOKENS.md": TOKENS,
      "apps/web/src/tokens.generated.css": generate(TOKENS),
      ...files,
    };
    for (const [file, content] of Object.entries(all)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), content);
    }
    return root;
  }

  const noLint: LintInfo = { reports: [], off: () => false };
  const SUPPRESSIONS = "eslint-suppressions.json";
  const ARBITRARY = "shadcn/no-arbitrary-values";
  /** ESLint reports on THING, each an active no-arbitrary-values error unless overridden. */
  const lintOf = (...reports: Partial<LintReport>[]): LintInfo => ({
    off: () => false,
    reports: reports.map((over, i) => ({
      file: THING,
      line: i + 1,
      ruleId: ARBITRARY,
      message: '"p-[3px]" hardcodes an off-token value.',
      active: true,
      ...over,
    })),
  });
  /** The merge base as the command sees it: the files there, and what changed since. */
  const baseOf = (
    files: Record<string, string>,
    changed: string[] = [],
  ): Base => ({
    sha: "b".repeat(40),
    head: "a".repeat(40),
    changed: new Set(changed),
    read: (file) => files[file] ?? null,
  });

  async function invoke(
    root: string,
    argv: string[],
    over: {
      stdin?: string;
      lint?: LintInfo | (() => Promise<LintInfo>);
      base?: Base | null;
    } = {},
  ) {
    const out: string[] = [];
    const err: string[] = [];
    const linted: string[][] = [];
    const code = await run(argv, {
      root,
      stdin: over.stdin ?? "",
      lint: async (files) => {
        linted.push(files);
        return typeof over.lint === "function"
          ? over.lint()
          : (over.lint ?? noLint);
      },
      base: () => over.base ?? null,
      loadMetas: async () => metas,
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    });
    return { code, out: out.join("\n"), err: err.join("\n"), linted };
  }
  const read = (root: string, file: string) =>
    readFileSync(join(root, file), "utf8");
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  const hookPayload = (root: string, file: string) =>
    JSON.stringify({
      hook_event_name: "PostToolUse",
      tool_name: "Edit",
      tool_input: { file_path: join(root, file) },
    });

  it("--ci fails on a finding beyond the baseline, as file:line rule message", async () => {
    const root = repo({
      [THING]: `const a = 1;\nconst c = "#dad9d6";\n`,
      [BASELINE]: json({}),
    });
    const { code, err } = await invoke(root, ["--ci"]);
    expect(code).toBe(1);
    expect(err).toMatch(
      /^apps\/web\/src\/ui\/Thing\.tsx:2 raw-color .*border/m,
    );
  });

  it("--ci never writes, and a baseline entry that no longer occurs only warns", async () => {
    const baseline = json({
      [THING]: { "raw-color": { "#dad9d6": 2, "#000": 1 } },
      "apps/web/src/ui/Gone.tsx": { replaces: { "<button>": 1 } },
    });
    const root = repo({
      [THING]: `const c = "#dad9d6";\n`,
      [BASELINE]: baseline,
    });
    const { code, out, err } = await invoke(root, ["--ci"]);
    expect(code).toBe(0);
    expect(`${out}\n${err}`).toMatch(/warning/);
    expect(read(root, BASELINE)).toBe(baseline);

    const failing = repo({
      [THING]: `const c = "#dad9d6 #dad9d6 #dad9d6";\n`,
      [BASELINE]: baseline,
    });
    expect((await invoke(failing, ["--ci"])).code).toBe(1);
    expect(read(failing, BASELINE)).toBe(baseline);
  });

  it("a successful local run shrinks the baseline; a failing one leaves it", async () => {
    const baseline = json({
      [THING]: { "raw-color": { "#dad9d6": 2, "#000": 1 } },
    });
    const root = repo({
      [THING]: `const c = "#dad9d6";\n`,
      [BASELINE]: baseline,
    });
    expect((await invoke(root, [])).code).toBe(0);
    expect(read(root, BASELINE)).toBe(
      json({ [THING]: { "raw-color": { "#dad9d6": 1 } } }),
    );

    const failing = repo({
      [THING]: `const c = "#dad9d6"; const d = "#63635e";\n`,
      [BASELINE]: baseline,
    });
    expect((await invoke(failing, [])).code).toBe(1);
    expect(read(failing, BASELINE)).toBe(baseline);
  });

  it("--update records every current finding", async () => {
    const root = repo({ [THING]: `const c = "#dad9d6 #dad9d6";\n` });
    expect((await invoke(root, ["--update"])).code).toBe(0);
    expect(read(root, BASELINE)).toBe(
      json({ [THING]: { "raw-color": { "#dad9d6": 2 } } }),
    );
  });

  it("skips tests, and drops what ESLint holds at the same line", async () => {
    const root = repo({
      [THING]: `const c = "#dad9d6";\n`,
      "apps/web/src/ui/Thing.test.tsx": `const c = "#dad9d6";\n`,
      [BASELINE]: json({}),
      [SUPPRESSIONS]: json({
        [THING]: { "shadcn/no-raw-colors": { count: 1 } },
      }),
    });
    const lint: LintInfo = {
      off: () => false,
      reports: [
        {
          file: THING,
          line: 1,
          ruleId: "shadcn/no-raw-colors",
          message: '"#dad9d6" hardcodes a color.',
          active: true,
        },
      ],
    };
    const { code, linted } = await invoke(root, ["--ci"], { lint });
    expect(code).toBe(0);
    expect(linted).toEqual([[THING]]);
  });

  it("reads stylesheets, never lints them, and skips the generated theme", async () => {
    const CSS = "apps/web/src/ui/thing.css";
    const root = repo({
      [CSS]: `.a {\n  color: #dad9d6;\n  font-size: 13px;\n}\n`,
      [BASELINE]: json({}),
    });
    const { code, err, linted } = await invoke(root, ["--ci"]);
    expect(code).toBe(1);
    expect(err).toContain(`${CSS}:2 raw-color`);
    expect(err).toContain(`${CSS}:3 type-scale`);
    expect(err).not.toContain("tokens.generated.css");
    expect(linted).toEqual([]);

    const hook = await invoke(root, ["--hook"], {
      stdin: hookPayload(root, CSS),
    });
    expect(hook.code).toBe(2);
    expect(hook.err).toContain(`${CSS}:3 type-scale`);
  });

  describe("the drawings", () => {
    const MOON = "apps/web/src/art/moon.css";
    const css = `.moon { color: #dad9d6; }\n`;
    const listing = (why: string, path = "art/moon.css") =>
      TOKENS.replace("\n---\n", `\ndrawings:\n  ${path}: "${why}"\n---\n`);

    it("leave a listed stylesheet its paint, and --ci says aloud that it is new", async () => {
      const root = repo({
        "apps/web/TOKENS.md": listing("The moon over the board."),
        [MOON]: css,
      });
      const base = (markdown: string) =>
        baseOf({ "apps/web/TOKENS.md": markdown }, [MOON]);
      const added = await invoke(root, ["--ci"], { base: base(TOKENS) });
      expect(added.code).toBe(0);
      expect(added.out).toContain(
        "a new drawing, art/moon.css: The moon over the board.",
      );
      const kept = await invoke(root, ["--ci"], {
        base: base(listing("The moon.")),
      });
      expect(kept.code).toBe(0);
      expect(kept.out).not.toContain("a new drawing");
    });

    it.each([
      ["no reason", "", "art/moon.css"],
      ["a file that is not there", "The moon.", "art/gone.css"],
      ["a folder", "All of it.", "art"],
    ])("fail on %s", async (_, why, path) => {
      const root = repo({
        "apps/web/TOKENS.md": listing(why, path),
        [MOON]: ".moon { top: 0; }\n",
      });
      const { code, err } = await invoke(root, ["--ci"]);
      expect(code).toBe(1);
      expect(err).toContain(`drawings`);
      expect(err).toContain(path);
    });
  });

  it("theme drift is always an error and is never baselined", async () => {
    const root = repo({
      "apps/web/src/tokens.generated.css": "stale",
      [BASELINE]: json({
        "apps/web/src/tokens.generated.css": {
          "theme-drift": { "tokens.generated.css": 1 },
        },
      }),
    });
    for (const argv of [["--ci"], [], ["--update"]]) {
      const { code, err } = await invoke(root, argv);
      expect(code).toBe(1);
      expect(err).toMatch(/tokens\.generated\.css:1 theme-drift /);
    }
    expect(read(root, BASELINE)).not.toContain('"theme-drift": {}');
  });

  it("--hook exits 0 at once for a path that is not web source", async () => {
    const root = repo({ [THING]: `const c = "#dad9d6";\n` });
    for (const file of [
      "apps/api/src/server.ts",
      "apps/web/src/styles.css",
      "apps/web/scripts/ds-theme.ts",
      "apps/web/README.md",
      "../elsewhere/apps/web/src/ui/Thing.tsx",
    ]) {
      const result = await invoke(root, ["--hook"], {
        stdin: hookPayload(root, file),
      });
      expect(result).toMatchObject({ code: 0, out: "", err: "", linted: [] });
    }
    for (const stdin of ["", "not json", "{}"])
      expect((await invoke(root, ["--hook"], { stdin })).code).toBe(0);
  });

  it("--hook exits 2 with the edited file's new findings on stderr", async () => {
    const root = repo({
      [THING]: `const c = "#dad9d6";\n`,
      [OTHER]: `const c = "#63635e";\n`,
      [BASELINE]: json({}),
    });
    const { code, err, linted } = await invoke(root, ["--hook"], {
      stdin: hookPayload(root, THING),
    });
    expect(code).toBe(2);
    expect(err).toMatch(/Thing\.tsx:1 raw-color /);
    expect(err).not.toMatch(/Other\.tsx/);
    expect(linted).toEqual([[THING]]);
  });

  it("--hook prints an ESLint design-system error once, with the validator's fix", async () => {
    const root = repo({
      [THING]: `const c = "#dad9d6";\nconst d = "p-[3px]";\n`,
      [BASELINE]: json({}),
    });
    const lint: LintInfo = {
      off: () => false,
      reports: [
        {
          file: THING,
          line: 1,
          ruleId: "shadcn/no-raw-colors",
          message: '"#dad9d6" hardcodes a color.',
          active: true,
        },
        {
          file: THING,
          line: 2,
          ruleId: "shadcn/no-arbitrary-values",
          message: '"p-[3px]" hardcodes an off-token value.',
          active: true,
        },
        {
          file: THING,
          line: 2,
          ruleId: "no-unused-vars",
          message: "'d' is assigned a value but never used.",
          active: true,
        },
      ],
    };
    const { code, err } = await invoke(root, ["--hook"], {
      stdin: hookPayload(root, THING),
      lint,
    });
    expect(code).toBe(2);
    const lines = err.split("\n").filter((line) => line.includes("Thing.tsx:"));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/:1 raw-color .*border/);
    expect(lines[1]).toMatch(/:2 shadcn\/no-arbitrary-values /);
  });

  // -- Rule 1: the hook never writes.

  it("--hook leaves both baseline files byte-identical, with and without findings", async () => {
    const baseline = json({
      [OTHER]: { "raw-color": { "#63635e": 1 } },
      [THING]: { "raw-color": { "#dad9d6": 2 } },
    });
    const suppressions = json({ [THING]: { [ARBITRARY]: { count: 3 } } });
    for (const [source, lint, code] of [
      // Clean, with stale entries in both files.
      [`const c = 1;\n`, noLint, 0],
      // Held exactly.
      [`const c = "#dad9d6 #dad9d6";\n`, lintOf({}, {}, {}), 0],
      // Beyond both.
      [`const c = "#dad9d6 #dad9d6 #dad9d6";\n`, lintOf({}, {}, {}, {}), 2],
    ] as const) {
      const root = repo({
        [THING]: source,
        [OTHER]: `const c = 1;\n`,
        [BASELINE]: baseline,
        [SUPPRESSIONS]: suppressions,
      });
      const result = await invoke(root, ["--hook"], {
        stdin: hookPayload(root, THING),
        lint,
      });
      expect(result.code).toBe(code);
      expect(read(root, BASELINE)).toBe(baseline);
      expect(read(root, SUPPRESSIONS)).toBe(suppressions);
    }
  });

  it("--hook passes when a baselined line is removed in one edit and restored in the next", async () => {
    const source = `const c = "#dad9d6";\nconst d = "p-[3px]";\n`;
    const root = repo({
      [THING]: source,
      [BASELINE]: json({ [THING]: { "raw-color": { "#dad9d6": 1 } } }),
      [SUPPRESSIONS]: json({ [THING]: { [ARBITRARY]: { count: 1 } } }),
    });
    const stdin = hookPayload(root, THING);
    writeFileSync(join(root, THING), `const a = 1;\n`);
    expect((await invoke(root, ["--hook"], { stdin })).code).toBe(0);
    writeFileSync(join(root, THING), source);
    const restored = await invoke(root, ["--hook"], {
      stdin,
      lint: lintOf({ line: 2 }),
    });
    expect(restored).toMatchObject({ code: 0, err: "" });
  });

  // -- Rule 2: one verdict.

  it("--hook and --ci agree on whether a file passes", async () => {
    const held = json({ [THING]: { "raw-color": { "#dad9d6": 1 } } });
    const suppressed = json({ [THING]: { [ARBITRARY]: { count: 1 } } });
    const fixtures: [string, string, string, string, LintInfo, boolean][] = [
      ["clean", `const a = 1;\n`, json({}), json({}), noLint, true],
      [
        "a new finding",
        `const c = "#dad9d6";\n`,
        json({}),
        json({}),
        noLint,
        false,
      ],
      [
        "a baselined finding",
        `const c = "#dad9d6";\n`,
        held,
        json({}),
        noLint,
        true,
      ],
      [
        "a second instance of a baselined text",
        `const c = "#dad9d6";\nconst d = "#dad9d6";\n`,
        held,
        json({}),
        noLint,
        false,
      ],
      [
        "an ESLint-only finding",
        `const d = "p-[3px]";\n`,
        json({}),
        json({}),
        lintOf({}),
        false,
      ],
      [
        "an ESLint-only finding the suppressions hold",
        `const d = "p-[3px]";\n`,
        json({}),
        suppressed,
        lintOf({}),
        true,
      ],
      [
        "a second ESLint finding beyond the suppressions",
        `const d = "p-[3px]";\nconst e = "p-[3px]";\n`,
        json({}),
        suppressed,
        lintOf({}, {}),
        false,
      ],
      [
        "a finding ESLint also reports and the suppressions hold",
        `const c = "#dad9d6";\n`,
        json({}),
        json({ [THING]: { "shadcn/no-raw-colors": { count: 1 } } }),
        lintOf({
          ruleId: "shadcn/no-raw-colors",
          message: '"#dad9d6" hardcodes a color.',
        }),
        true,
      ],
    ];
    for (const [
      name,
      source,
      baseline,
      suppressions,
      lint,
      passes,
    ] of fixtures) {
      const root = repo({
        [THING]: source,
        [BASELINE]: baseline,
        [SUPPRESSIONS]: suppressions,
      });
      const hook = await invoke(root, ["--hook"], {
        stdin: hookPayload(root, THING),
        lint,
      });
      const ci = await invoke(root, ["--ci"], { lint });
      expect([name, hook.code === 0], hook.err).toEqual([name, passes]);
      expect([name, ci.code === 0], ci.err).toEqual([name, passes]);
      expect([hook.code, ci.code]).toEqual(passes ? [0, 0] : [2, 1]);
    }
  });

  // -- Rule 3: baselines only shrink.

  const TWICE = `const c = "#dad9d6";\nconst d = "#dad9d6";\n`;
  const one = { [THING]: { "raw-color": { "#dad9d6": 1 } } };
  const two = { [THING]: { "raw-color": { "#dad9d6": 2 } } };

  it("--ci fails when ds-baseline.json gained an entry since the merge base", async () => {
    const root = repo({ [THING]: TWICE, [BASELINE]: json(two) });
    const { code, err } = await invoke(root, ["--ci"], {
      base: baseOf({ [BASELINE]: json(one) }, [THING, BASELINE]),
    });
    expect(code).toBe(1);
    expect(err).toMatch(/raw-color "#dad9d6": 1 at the merge base, 2 now/);
    expect(err).toMatch(/"growthReason"/);
    expect(err).toMatch(/new non-empty value/);
    expect(err).toMatch(/read in review/);

    const added = repo({ [THING]: TWICE, [BASELINE]: json(two) });
    const fromNothing = await invoke(added, ["--ci"], {
      base: baseOf({}, [THING, BASELINE]),
    });
    expect(fromNothing.code).toBe(1);
  });

  it("--ci lets growth through only on a growthReason changed to a new non-empty value", async () => {
    const was = json({ growthReason: "the gold retune", ...one });
    for (const [reason, code] of [
      ["a new limit on Button made old labels wrong", 0],
      ["the gold retune", 1],
      ["", 1],
      ["  ", 1],
    ] as const) {
      const root = repo({
        [THING]: TWICE,
        [BASELINE]: json({ growthReason: reason, ...two }),
      });
      const result = await invoke(root, ["--ci"], {
        base: baseOf({ [BASELINE]: was }, [THING, BASELINE]),
      });
      expect([reason, result.code]).toEqual([reason, code]);
      if (code === 0) expect(result.out).toContain(reason);
    }
  });

  it("--ci does not count a rename as growth", async () => {
    const root = repo({
      [THING]: `const c = "#dad9d6";\nconst d = "p-[3px]";\n`,
      [BASELINE]: json(one),
      [SUPPRESSIONS]: json({ [THING]: { [ARBITRARY]: { count: 1 } } }),
    });
    const { code, err } = await invoke(root, ["--ci"], {
      lint: lintOf({ line: 2 }),
      base: baseOf(
        {
          [BASELINE]: json({ [OTHER]: { "raw-color": { "#dad9d6": 1 } } }),
          [SUPPRESSIONS]: json({ [OTHER]: { [ARBITRARY]: { count: 1 } } }),
        },
        [THING, OTHER, BASELINE, SUPPRESSIONS],
      ),
    });
    expect([code, err]).toEqual([0, ""]);
  });

  it("--ci fails when a rule's total in eslint-suppressions.json rose", async () => {
    const now = json({ [THING]: { [ARBITRARY]: { count: 2 } } });
    const was = json({ [THING]: { [ARBITRARY]: { count: 1 } } });
    const files = {
      [THING]: `const d = "p-[3px] p-[4px]";\n`,
      [BASELINE]: json({}),
      [SUPPRESSIONS]: now,
    };
    const lint = lintOf({}, { line: 1 });
    const grown = await invoke(repo(files), ["--ci"], {
      lint,
      base: baseOf({ [BASELINE]: json({}), [SUPPRESSIONS]: was }, [THING]),
    });
    expect(grown.code).toBe(1);
    expect(grown.err).toMatch(
      /shadcn\/no-arbitrary-values: 1 at the merge base, 2 now/,
    );
    expect(grown.err).toMatch(/"growthReason"/);

    const reasoned = await invoke(
      repo({
        ...files,
        [BASELINE]: json({ growthReason: "no-arbitrary-values now covers p-" }),
      }),
      ["--ci"],
      {
        lint,
        base: baseOf({ [BASELINE]: json({}), [SUPPRESSIONS]: was }, [THING]),
      },
    );
    expect(reasoned.code).toBe(0);
  });

  it("--ci skips the growth check, and says so, without a merge base or on main itself", async () => {
    const root = repo({ [THING]: TWICE, [BASELINE]: json(two) });
    const none = await invoke(root, ["--ci"], { base: null });
    expect(none.code).toBe(0);
    expect(none.out).toMatch(/growth check skipped/);

    const sha = "c".repeat(40);
    const onMain = await invoke(root, ["--ci"], {
      base: { ...baseOf({ [BASELINE]: json(one) }), sha, head: sha },
    });
    expect(onMain.code).toBe(0);
    expect(onMain.out).toMatch(/growth check skipped/);
  });

  it("--update keeps growthReason and says how growth gets through CI", async () => {
    const root = repo({
      [THING]: TWICE,
      [BASELINE]: json({ growthReason: "earlier", ...one }),
    });
    const { code, out } = await invoke(root, ["--update"]);
    expect(code).toBe(0);
    expect(out).toMatch(/growthReason/);
    expect(read(root, BASELINE)).toBe(
      json({ growthReason: "earlier", ...two }),
    );
    const help = await invoke(root, ["--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toMatch(/--update[\s\S]*growthReason/);
  });

  it("a local run that shrinks the baseline keeps growthReason", async () => {
    const root = repo({
      [THING]: `const c = "#dad9d6";\n`,
      [BASELINE]: json({ growthReason: "earlier", ...two }),
    });
    expect((await invoke(root, [])).code).toBe(0);
    expect(read(root, BASELINE)).toBe(
      json({ growthReason: "earlier", ...one }),
    );
  });

  // -- Rule 4: stale entries, strict where the change touched.

  it("--ci fails on a stale ds-baseline entry in a changed file, with the fix", async () => {
    const root = repo({
      [THING]: `const c = "#dad9d6";\n`,
      [BASELINE]: json(two),
    });
    const base = (changed: string[]) =>
      baseOf({ [BASELINE]: json(two) }, changed);
    const touched = await invoke(root, ["--ci"], { base: base([THING]) });
    expect(touched.code).toBe(1);
    expect(touched.err).toMatch(/Thing\.tsx raw-color "#dad9d6"/);
    expect(touched.err).toMatch(/`pnpm ds:validate`/);

    const untouched = await invoke(root, ["--ci"], { base: base([OTHER]) });
    expect(untouched.code).toBe(0);
    expect(untouched.out).toMatch(/warning: .*Thing\.tsx raw-color/);
    expect(read(root, BASELINE)).toBe(json(two));
  });

  it("--ci fails on a stale suppression in a changed file, with the fix", async () => {
    const suppressions = json({
      [THING]: { [ARBITRARY]: { count: 2 } },
      "apps/web/src/ui/Gone.tsx": { [ARBITRARY]: { count: 1 } },
    });
    const root = repo({
      [THING]: `const d = "p-[3px]";\n`,
      [BASELINE]: json({}),
      [SUPPRESSIONS]: suppressions,
    });
    const base = (changed: string[]) =>
      baseOf({ [BASELINE]: json({}), [SUPPRESSIONS]: suppressions }, changed);
    const touched = await invoke(root, ["--ci"], {
      lint: lintOf({}),
      base: base([THING]),
    });
    expect(touched.code).toBe(1);
    expect(touched.err).toMatch(/Thing\.tsx shadcn\/no-arbitrary-values/);
    expect(touched.err).not.toMatch(/Gone\.tsx/);
    expect(touched.err).toMatch(/eslint \. --prune-suppressions/);

    const untouched = await invoke(root, ["--ci"], {
      lint: lintOf({}),
      base: base([OTHER]),
    });
    expect(untouched.code).toBe(0);
    expect(untouched.out).toMatch(
      /warning: .*Thing\.tsx shadcn\/no-arbitrary-values/,
    );
    expect(untouched.out).toMatch(/warning: .*Gone\.tsx/);
    expect(read(root, SUPPRESSIONS)).toBe(suppressions);
  });

  // -- Rule 5: the hook fails open, CI fails closed.

  it("--ci fails on an unreadable baseline, a broken suppressions file or an ESLint crash", async () => {
    const source = { [THING]: `const a = 1;\n` };
    for (const files of [
      { [BASELINE]: "{ not json" },
      { [BASELINE]: json([1]) },
      { [BASELINE]: json({ [THING]: { "raw-color": { "#000": "one" } } }) },
      { [BASELINE]: json({ growthReason: 3 }) },
      { [BASELINE]: json({}), [SUPPRESSIONS]: "{ not json" },
      { [BASELINE]: json({}), [SUPPRESSIONS]: json({ [THING]: { x: 1 } }) },
    ]) {
      const { code, err } = await invoke(repo({ ...source, ...files }), [
        "--ci",
      ]);
      expect([Object.values(files)[0], code]).toEqual([
        Object.values(files)[0],
        1,
      ]);
      expect(err).toMatch(/ds:validate: could not run/);
    }
    const crashed = await invoke(
      repo({ ...source, [BASELINE]: json({}) }),
      ["--ci"],
      { lint: () => Promise.reject(new Error("config failed to load")) },
    );
    expect(crashed.code).toBe(1);
    expect(crashed.err).toMatch(/config failed to load/);

    const noTokens = repo({ ...source, [BASELINE]: json({}) });
    rmSync(join(noTokens, "apps/web/TOKENS.md"));
    expect((await invoke(noTokens, ["--ci"])).code).toBe(1);
  });

  it("--hook exits 0 with one skipped line when it cannot run", async () => {
    const broken = repo({
      [THING]: `const c = "#dad9d6";\n`,
      [BASELINE]: "{ not json",
    });
    const unreadable = await invoke(broken, ["--hook"], {
      stdin: hookPayload(broken, THING),
    });
    expect(unreadable.code).toBe(0);
    expect(unreadable.err).toMatch(/^ds:validate: skipped.*$/);

    const root = repo({
      [THING]: `const c = "#dad9d6";\n`,
      [BASELINE]: json({}),
    });
    const crashed = await invoke(root, ["--hook"], {
      stdin: hookPayload(root, THING),
      lint: () => Promise.reject(new Error("eslint crashed")),
    });
    expect(crashed.code).toBe(0);
    expect(crashed.err).toMatch(/^ds:validate: skipped.*eslint crashed.*$/);
  });

  it("--hook on TOKENS.md checks the generated theme", async () => {
    const root = repo({ "apps/web/src/tokens.generated.css": "stale" });
    const { code, err, linted } = await invoke(root, ["--hook"], {
      stdin: hookPayload(root, "apps/web/TOKENS.md"),
    });
    expect(code).toBe(2);
    expect(err).toMatch(/theme-drift/);
    expect(linted).toEqual([]);
  });
});

describe("the real metadata", () => {
  it("loads every *.meta.ts with the file it came from", async () => {
    const src = fileURLToPath(new URL(".", import.meta.url));
    const root = fileURLToPath(new URL("../../..", import.meta.url));
    const loaded = await loadMetas(src, root);
    const button = loaded.find((entry) => entry.meta.component === "Button");
    expect(button?.file).toBe("apps/web/src/components/ui/button.meta.ts");
    expect(button?.meta.limits?.maxPerView?.max).toBeGreaterThan(0);
  });
});

describe("suppressions", () => {
  const report = (ruleId: string, active = true): LintReport => ({
    file: FILE,
    line: 1,
    ruleId,
    message: "m",
    active,
  });

  it("hold a rule's reports up to the count, and none of them past it, as ESLint does", () => {
    const reports = [report("a"), report("a"), report("b"), report("c", false)];
    const result = applySuppressions(
      reports,
      { [FILE]: { a: { count: 2 }, b: { count: 0 }, c: { count: 1 } } },
      [FILE],
    );
    expect(result.reports.map((r) => r.active)).toEqual([
      false,
      false,
      true,
      false,
    ]);
    // A report a directive already holds does not use up the count.
    expect(result.stale).toEqual([
      { file: FILE, rule: "c", text: "", was: 1, now: 0 },
    ]);

    const past = applySuppressions(
      [report("a"), report("a"), report("a")],
      { [FILE]: { a: { count: 2 } } },
      [FILE],
    );
    expect(past.reports.map((r) => r.active)).toEqual([true, true, true]);
    expect(past.stale).toEqual([]);
  });
});

describe("the merge base, read from git", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0))
      rmSync(root, { recursive: true, force: true });
  });
  const git = (root: string, ...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  function repository(): string {
    const root = mkdtempSync(join(tmpdir(), "ds-validate-git-"));
    roots.push(root);
    git(root, "init", "-q", "-b", "main");
    writeFileSync(join(root, "a.txt"), "one\n");
    writeFileSync(join(root, "b.txt"), "one\n");
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "base");
    return root;
  }

  it("finds the base, its files and every file changed since, committed or not", () => {
    const root = repository();
    const main = git(root, "rev-parse", "HEAD");
    git(root, "update-ref", "refs/remotes/origin/main", main);
    git(root, "checkout", "-q", "-b", "work");
    writeFileSync(join(root, "a.txt"), "two\n");
    git(root, "mv", "b.txt", "c.txt");
    git(root, "commit", "-q", "-am", "work");
    writeFileSync(join(root, "a.txt"), "three\n");
    writeFileSync(join(root, "new file.txt"), "new\n");

    const base = gitBase(root);
    expect(base?.sha).toBe(main);
    expect(base?.head).toBe(git(root, "rev-parse", "HEAD"));
    expect([...base!.changed].sort()).toEqual([
      "a.txt",
      "b.txt",
      "c.txt",
      "new file.txt",
    ]);
    expect(base!.read("a.txt")).toBe("one\n");
    expect(base!.read("c.txt")).toBeNull();
  });

  it("is HEAD itself with nothing changed on a clean main", () => {
    const root = repository();
    const main = git(root, "rev-parse", "HEAD");
    git(root, "update-ref", "refs/remotes/origin/main", main);
    const base = gitBase(root);
    expect(base).toMatchObject({ sha: main, head: main });
    expect(base!.changed.size).toBe(0);
  });

  it("is null without origin/main, without a shared history or outside a repository", () => {
    const root = repository();
    expect(gitBase(root)).toBeNull();

    git(root, "checkout", "-q", "--orphan", "other");
    git(root, "commit", "-q", "--allow-empty", "-m", "unrelated");
    git(root, "update-ref", "refs/remotes/origin/main", "main");
    expect(gitBase(root)).toBeNull();

    const bare = mkdtempSync(join(tmpdir(), "ds-validate-git-"));
    roots.push(bare);
    expect(gitBase(bare)).toBeNull();
  });
});

// The script every agent edit runs. A stand-in checkout carries a fake tsx, so these
// hold the shell around the validator, not the validator.
describe("the hook script", () => {
  const HOOK = fileURLToPath(
    new URL("../../../.claude/hooks/ds-validate.sh", import.meta.url),
  );
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0))
      rmSync(root, { recursive: true, force: true });
  });
  /** A checkout whose validator is `tsx`, a shell script; none when `tsx` is null. */
  function checkout(tsx: string | null): string {
    const root = mkdtempSync(join(tmpdir(), "ds-validate-hook-"));
    roots.push(root);
    mkdirSync(join(root, "apps/web/src/ui"), { recursive: true });
    mkdirSync(join(root, "apps/api/src"), { recursive: true });
    if (tsx !== null) {
      const bin = join(root, "apps/web/node_modules/.bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "tsx"), `#!/bin/sh\n${tsx}\n`);
      chmodSync(join(bin, "tsx"), 0o755);
    }
    return root;
  }
  function hook(root: string, file: string, limit = "30") {
    const started = Date.now();
    const result = spawnSync("sh", [HOOK], {
      input: JSON.stringify({ tool_input: { file_path: join(root, file) } }),
      encoding: "utf8",
      env: { ...process.env, DS_VALIDATE_HOOK_LIMIT: limit },
    });
    return {
      code: result.status,
      err: result.stderr,
      ms: Date.now() - started,
    };
  }
  const WEB = "apps/web/src/ui/Thing.tsx";
  const FAILS = `cat >/dev/null; echo "a finding" >&2; exit 2`;

  it("exits 0 without starting the validator for a file that is not web source", () => {
    const root = checkout(FAILS);
    for (const file of [
      "apps/api/src/server.ts",
      "apps/web/src/assets/mark.svg",
      "apps/web/README.md",
      "README.md",
    ])
      expect(hook(root, file)).toMatchObject({ code: 0, err: "" });
  });

  it("passes the validator's findings and its exit 2 through", () => {
    const result = hook(checkout(FAILS), WEB);
    expect(result).toMatchObject({ code: 2, err: "a finding\n" });
    // A stylesheet is web source: the type rules read it.
    expect(hook(checkout(FAILS), "apps/web/src/styles.css")).toMatchObject({
      code: 2,
      err: "a finding\n",
    });
    expect(hook(checkout(`cat >/dev/null; exit 0`), WEB)).toMatchObject({
      code: 0,
      err: "",
    });
  });

  it("exits 0 with one skipped line when the validator passes the time limit", () => {
    const result = hook(checkout(`exec sleep 30`), WEB, "1");
    expect(result.code).toBe(0);
    expect(result.err).toMatch(/^ds:validate: skipped.*1s.*\n$/);
    expect(result.ms).toBeLessThan(10_000);
  });

  it("exits 0 with one skipped line when the validator crashes or is not installed", () => {
    const crashed = hook(checkout(`echo boom >&2; exit 1`), WEB);
    expect(crashed.code).toBe(0);
    expect(crashed.err).toMatch(/ds:validate: skipped/);

    const bare = hook(checkout(null), WEB);
    expect(bare.code).toBe(0);
    expect(bare.err).toMatch(/^ds:validate: skipped.*\n$/);
  });
});
