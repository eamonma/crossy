// The design-system validator (scripts/ds-validate.ts) checks what only TOKENS.md and the
// *.meta.ts files know. This suite holds each rule against a small token doc and a small
// set of metadata, so no expectation here moves when the real tokens do. The fixtures are
// strings: a fixture file under src/ would itself be scanned.
import {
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
import { generate } from "../scripts/ds-theme";
import {
  applyBaseline,
  dedupe,
  loadMetas,
  readSystem,
  run,
  validateSource,
  type Baseline,
  type Finding,
  type LintInfo,
  type LintReport,
  type MetaEntry,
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
      9: "#978365"
  roles:
    background: [sand-2, sand-1]
    fill-quiet: sand-3
    fill-hover: sand-3
    text: sand-12
    text-muted: sand-11
    border: sand-6
type:
  family:
    display: serif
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

  it("touches only the files in scope", () => {
    const before: Baseline = {
      [FILE]: { "raw-color": { "#dad9d6": 3 } },
      "apps/web/src/ui/Other.tsx": { replaces: { "<button>": 2 } },
    };
    const result = applyBaseline([at(1)], before, new Set([FILE]));
    expect(result.next).toEqual({
      [FILE]: { "raw-color": { "#dad9d6": 1 } },
      "apps/web/src/ui/Other.tsx": { replaces: { "<button>": 2 } },
    });
    expect(result.stale).toHaveLength(1);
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

  async function invoke(
    root: string,
    argv: string[],
    over: { stdin?: string; lint?: LintInfo } = {},
  ) {
    const out: string[] = [];
    const err: string[] = [];
    const linted: string[][] = [];
    const code = await run(argv, {
      root,
      stdin: over.stdin ?? "",
      lint: async (files) => {
        linted.push(files);
        return over.lint ?? noLint;
      },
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

  it("--hook touches only the edited file's baseline entries", async () => {
    const root = repo({
      [THING]: `const c = 1;\n`,
      [OTHER]: `const c = 1;\n`,
      [BASELINE]: json({
        [OTHER]: { "raw-color": { "#63635e": 1 } },
        [THING]: { "raw-color": { "#dad9d6": 1 } },
      }),
    });
    const { code } = await invoke(root, ["--hook"], {
      stdin: hookPayload(root, THING),
    });
    expect(code).toBe(0);
    expect(read(root, BASELINE)).toBe(
      json({ [OTHER]: { "raw-color": { "#63635e": 1 } } }),
    );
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
