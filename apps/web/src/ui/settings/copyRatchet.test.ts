// The copy ratchet on the Settings UI (docs/design/copy-catalog.md, "The ratchet"): the repo's
// ESLint config fails on a user-facing string literal in a Settings component, so every word
// there comes from the catalog (@crossy/copy/web). Linted through the real eslint.config.js.
import { ESLint } from "eslint";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));
const eslint = new ESLint({ cwd: ROOT });

const SETTINGS_FILE = `${ROOT}apps/web/src/ui/settings/Probe.tsx`;
const SETTINGS_PAGE = `${ROOT}apps/web/src/ui/Settings.tsx`;
const OTHER_FILE = `${ROOT}apps/web/src/ui/Probe.tsx`;
const SETTINGS_TEST = `${ROOT}apps/web/src/ui/settings/Probe.test.tsx`;

/** The ratchet's findings for one snippet, as the lines it flags. */
async function flagged(
  body: string,
  filePath = SETTINGS_FILE,
): Promise<number[]> {
  const code = `declare const Copy: { t: string };\ndeclare const n: number;\nexport const x = (\n${body}\n);\n`;
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .filter((m) => m.message.includes("copy catalog"))
    .map((m) => m.line - 3);
}

describe("the Settings copy ratchet", () => {
  // Loading the config and the TypeScript parser is the slow part; pay it once, off the clock.
  beforeAll(async () => {
    await eslint.lintText("", { filePath: SETTINGS_FILE });
  }, 60_000);

  const literals: [string, string][] = [
    ["JSX text", "<p>Sign out</p>"],
    ["a string child", '<p>{"Sign out"}</p>'],
    ["aria-label", '<b aria-label="Close" />'],
    ["aria-label in braces", '<b aria-label={"Close"} />'],
    ["aria-label as a template", "<b aria-label={`Reaction ${n}`} />"],
    ["aria-description", '<b aria-description="More" />'],
    ["title", '<b title="Matches your device" />'],
    ["placeholder", '<input placeholder="Your name" />'],
    ["alt", '<img alt="Your avatar" />'],
    ["a component's title prop", '<Section title="Profile" />'],
    ["a component's ariaLabel prop", '<Segmented ariaLabel="Appearance" />'],
    ["a row's label", '<SettingRow label="Sign out" />'],
    ["a row's description", '<SettingRow description="Signs you out." />'],
    ["an option label", '[{ value: "light", label: "Light" }]'],
  ];
  for (const [what, snippet] of literals)
    it(`fails on ${what}`, async () => {
      expect(await flagged(snippet)).toEqual([1]);
    });

  it("fails on Settings.tsx too", async () => {
    expect(await flagged("<h1>Settings</h1>", SETTINGS_PAGE)).toEqual([1]);
  });

  it("passes catalog reads, punctuation, empty alt, and non-copy attributes", async () => {
    expect(
      await flagged(
        [
          "<div>",
          "  <p>{Copy.t}</p>",
          "  <b aria-label={Copy.t} title={Copy.t} />",
          "  <span aria-hidden> · </span>",
          '  <img alt="" />',
          '  <a id="profile" href="#profile" className="text-2" />',
          '  <button type="button" role="switch" />',
          "</div>",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("leaves other surfaces and tests alone", async () => {
    expect(await flagged("<p>Sign out</p>", OTHER_FILE)).toEqual([]);
    expect(await flagged("<p>Sign out</p>", SETTINGS_TEST)).toEqual([]);
  });

  it("keeps the REST fetch fence on Settings files (INV-11)", async () => {
    const code = 'export const go = () => fetch("/me");\n';
    const [result] = await eslint.lintText(code, { filePath: SETTINGS_FILE });
    expect(
      result?.messages.some((m) => m.message.includes("authedFetch")),
    ).toBe(true);
  });
});
