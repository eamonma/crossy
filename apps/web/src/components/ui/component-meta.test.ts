// Every system component carries a metadata file an agent reads before using it
// (component-meta.ts). This suite holds the three lists together: the files TOKENS.md
// names under "Components", the *.meta.ts files on disk, and the exports of each
// component file. It also holds each entry complete: a reason and an alternative for
// every "when not to use".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ComponentMeta } from "./component-meta";

const metaModules = import.meta.glob<Record<string, unknown>>(
  "/src/**/*.meta.ts",
  { eager: true },
);
const componentModules = import.meta.glob<Record<string, unknown>>(
  "/src/**/*.tsx",
);

function isMeta(value: unknown): value is ComponentMeta {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { component?: unknown }).component === "string"
  );
}

/** Component file (repo-relative to apps/web) -> the metadata objects beside it. */
const found = new Map<string, ComponentMeta[]>();
for (const [path, mod] of Object.entries(metaModules)) {
  const file = path.replace(/^\//, "").replace(/\.meta\.ts$/, ".tsx");
  found.set(file, Object.values(mod).filter(isMeta));
}

/** The "Components" section of TOKENS.md: one bullet per file, then its components. */
function documented(): Map<string, string[]> {
  const doc = readFileSync(
    fileURLToPath(new URL("../../../TOKENS.md", import.meta.url)),
    "utf8",
  );
  const section = /^## Components\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(doc);
  const listed = new Map<string, string[]>();
  for (const line of (section?.[1] ?? "").split("\n")) {
    const bullet = /^- `(src\/[^`]+\.tsx)`: (.+)$/.exec(line);
    if (bullet === null) continue;
    const [, file, names] = bullet;
    listed.set(
      file!,
      [...names!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!),
    );
  }
  return listed;
}

const all = [...found].flatMap(([file, metas]) =>
  metas.map((meta) => ({ file, meta })),
);

describe("component metadata", () => {
  it("covers the owner-confirmed list of system components", () => {
    const names = all.map(({ meta }) => meta.component).sort();
    expect(names).toEqual(
      [
        "Avatar",
        "Badge",
        "Button",
        "CapsLabel",
        "Card",
        "Command",
        "CopyButton",
        "ChoiceCard",
        "Dialog",
        "Divider",
        "DropdownMenu",
        "InlineError",
        "Input",
        "Keycap",
        "Label",
        "ListRow",
        "Popover",
        "Segmented",
        "Select",
        "Separator",
        "Sheet",
        "Sidebar",
        "Skeleton",
        "Spinner",
        "Switch",
        "Tabs",
        "Textarea",
        "Toaster",
        "Tooltip",
      ].sort(),
    );
  });

  // Importing twenty component modules is slow on a loaded machine, so they load
  // together and the test takes a long timeout rather than the 5s default.
  it("names a real export of the component file beside each meta file", async () => {
    expect(all.length).toBeGreaterThan(0);
    const files = [...found.keys()];
    for (const file of files)
      expect(componentModules[`/${file}`], `${file} exists`).toBeDefined();
    const loaded = new Map(
      await Promise.all(
        files.map(
          async (file) =>
            [file, await componentModules[`/${file}`]!()] as const,
        ),
      ),
    );
    for (const { file, meta } of all) {
      expect(
        typeof loaded.get(file)![meta.component],
        `${file} exports ${meta.component}`,
      ).toBe("function");
    }
  }, 60_000);

  it("gives every 'when not to use' a reason and an alternative", () => {
    for (const { meta } of all) {
      for (const entry of meta.whenNotToUse) {
        for (const field of ["when", "why", "instead"] as const) {
          expect(entry[field].trim(), `${meta.component}: ${field}`).not.toBe(
            "",
          );
        }
      }
    }
  });

  it("carries one example per component, using the component", () => {
    for (const { meta } of all) {
      expect(meta.example, meta.component).toContain(`<${meta.component}`);
    }
  });

  it("matches the Components list in TOKENS.md, file for file and name for name", () => {
    const fromMeta = new Map(
      [...found].map(([file, metas]) => [
        file,
        metas.map((m) => m.component).sort(),
      ]),
    );
    const fromDoc = new Map(
      [...documented()].map(([file, names]) => [file, [...names].sort()]),
    );
    expect(fromDoc.size).toBeGreaterThan(0);
    expect(Object.fromEntries(fromDoc)).toEqual(Object.fromEntries(fromMeta));
  });
});
