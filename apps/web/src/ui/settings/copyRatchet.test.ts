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

// A prose literal: a capitalized word or two words with a space, as a string or template part.
const PROSE = "prose literal";
const PROSE_TEXT = "/(^[A-Z][a-z])|([A-Za-z] [A-Za-z])/";
const prose = new ESLint({
  cwd: ROOT,
  overrideConfig: {
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${PROSE_TEXT}]`, message: PROSE },
        {
          selector: `TemplateElement[value.raw=${PROSE_TEXT}]`,
          message: PROSE,
        },
      ],
    },
  },
});

/** The prose literals in a helper-shaped snippet, as the lines they sit on. */
async function proseIn(code: string): Promise<number[]> {
  const [result] = await prose.lintText(code, {
    filePath: `${ROOT}apps/web/src/ui/roomLines.ts`,
  });
  return (result?.messages ?? [])
    .filter((m) => m.message === PROSE)
    .map((m) => m.line);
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
          '  <a id="profile" href="#profile" className="text-ui" />',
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

  // Arrival and shell (19.3): every file whose words are all on the catalog.
  const arrivalAndShell = [
    "ui/Landing.tsx",
    "ui/AuthBar.tsx",
    "ui/GuestSignIn.tsx",
    "ui/ContinueAnotherWay.tsx",
    "ui/AuthConfirm.tsx",
    "ui/DisplayNameOnboarding.tsx",
    "ui/TopBar.tsx",
    "ui/primitives.tsx",
    "components/ui/sidebar.tsx",
    "components/ui/dialog.tsx",
    "components/ui/sheet.tsx",
  ];
  for (const file of arrivalAndShell)
    it(`fails on arrival and shell's ${file}`, async () => {
      const path = `${ROOT}apps/web/src/${file}`;
      expect(await flagged("<p>Continue another way</p>", path)).toEqual([1]);
      expect(await flagged('<b aria-label="Close" />', path)).toEqual([1]);
    });

  // The lobby (19.3): the shell's recent rooms, the home and puzzles panels, the new game page.
  const lobby = [
    "ui/AppShell.tsx",
    "ui/Home.tsx",
    "ui/CreateGame.tsx",
    "newGame/NewGamePage.tsx",
    "newGame/AddPuzzle.tsx",
    "newGame/Puzzles.tsx",
  ];
  for (const file of lobby)
    it(`fails on the lobby's ${file}`, async () => {
      const path = `${ROOT}apps/web/src/${file}`;
      expect(await flagged("<p>New game</p>", path)).toEqual([1]);
      expect(await flagged('<b aria-label="Open the room" />', path)).toEqual([
        1,
      ]);
    });

  // The room (19.3): its chrome (the room bar, the spectator's bar, the ended notice, presence,
  // reactions, Party mode) and its solving (clues, grid, keys, the check control and the vote).
  const roomChrome = [
    "LiveApp.tsx",
    "ui/GameToolbar.tsx",
    "ui/SpectateBanner.tsx",
    "ui/AbandonedNotice.tsx",
    "ui/SolvingNow.tsx",
    "party/tv/PartyTv.tsx",
    "reactions/ReactionTray.tsx",
    "reactions/ReactionHud.tsx",
    "ui/Clues.tsx",
    "ui/CrosswordGrid.tsx",
    "ui/Keyboard.tsx",
    "ui/checkVote/CheckVoteSurface.tsx",
    "ui/checkVote/HoldButton.tsx",
    "ui/checkVote/VoteChips.tsx",
    "ui/checkVote/VoteBoardOverlay.tsx",
  ];
  for (const file of roomChrome)
    it(`fails on the room's ${file}`, async () => {
      const path = `${ROOT}apps/web/src/${file}`;
      expect(await flagged("<p>Solving now</p>", path)).toEqual([1]);
      expect(await flagged('<b aria-label="Reaction ring" />', path)).toEqual([
        1,
      ]);
    });

  // The post-game (19.3): the completed panel's tabs, the analysis, the ribbon, the solved board,
  // and the share and copy buttons.
  const postGame = [
    "ui/PanelTabs.tsx",
    "ui/AnalysisPanel.tsx",
    "ui/MomentumRibbon.tsx",
    "ui/CompletedMosaic.tsx",
    "ui/ContributionMosaic.tsx",
    "ui/CopyButton.tsx",
    "share/ShareCardButton.tsx",
  ];
  for (const file of postGame)
    it(`fails on the post-game's ${file}`, async () => {
      const path = `${ROOT}apps/web/src/${file}`;
      expect(await flagged("<p>Solved together</p>", path)).toEqual([1]);
      expect(await flagged('<b aria-label="Panel view" />', path)).toEqual([1]);
    });

  // Surfaces not yet moved stay outside until they move. The completion overlay is demo only,
  // left for later with completionStats.ts.
  const notYet = ["ui/Completion.tsx", "components/ui/button.tsx"];
  for (const file of notYet)
    it(`leaves ${file} alone until its surface moves`, async () => {
      const path = `${ROOT}apps/web/src/${file}`;
      expect(await flagged("<p>Sign out</p>", path)).toEqual([]);
    });

  // The room's and the post-game's string-returning helpers, which the JSX selectors above never
  // see: no prose literal at all, so every line they return reads the catalog. The share card's
  // date (English month names, left for later) sits apart in share/shareDate.ts.
  const roomHelpers = [
    "ui/terminalRoom.ts",
    "ui/roster.ts",
    "ui/roomLines.ts",
    "ui/roomActions.ts",
    "ui/clueLines.ts",
    "ui/checkVote/voteView.ts",
    "ui/checkVote/useCheckVote.ts",
    "ui/analysisReadout.ts",
    "ui/titlesReadout.ts",
    "ui/sittingsReadout.ts",
    "share/shareCardData.ts",
  ];

  it("finds a prose literal in a helper", async () => {
    expect(
      await proseIn('export const a = "The host ended this game";'),
    ).toEqual([1]);
    expect(
      await proseIn("export const b = (n: number) => `${n} to fix`;"),
    ).toEqual([1]);
    expect(
      await proseIn('export const c = ["ongoing", "EXPIRED", "?", "#9698BA"];'),
    ).toEqual([]);
  });
  for (const file of roomHelpers)
    it(`finds no prose literal in the helper ${file}`, async () => {
      const [result] = await prose.lintFiles([`${ROOT}apps/web/src/${file}`]);
      expect(
        (result?.messages ?? []).filter((m) => m.message === PROSE),
      ).toEqual([]);
    });

  it("keeps the REST fetch fence on Settings files (INV-11)", async () => {
    const code = 'export const go = () => fetch("/me");\n';
    const [result] = await eslint.lintText(code, { filePath: SETTINGS_FILE });
    expect(
      result?.messages.some((m) => m.message.includes("authedFetch")),
    ).toBe(true);
  });
});
