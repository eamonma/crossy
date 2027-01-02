// Every keydown handler in the web app is accounted for here: either its keys are in the shortcut
// catalog (and probed, in catalog.test.ts, where the handler is a pure function), or it is a
// widget's own keys (a radio group's arrows, a slider's Home and End), which belong to the widget
// and its ARIA role rather than to the list. A new keydown handler anywhere in src fails this test
// until it is placed in one or the other, so the list cannot quietly fall behind the code.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { covers, type Scope } from "./catalog";

const SRC = join(__dirname, "..");

type Entry =
  | {
      /** The catalog lists these keys in this scope. */
      readonly catalog: readonly { scope: Scope; keys: readonly string[] }[];
    }
  | { readonly widget: string };

const HANDLERS: Record<string, Entry> = {
  "LiveApp.tsx": {
    // keyEffect and reactionKeyDown, probed with every key in catalog.test.ts.
    catalog: [{ scope: "board", keys: ["ArrowLeft", "Tab", " ", "a", "/"] }],
  },
  "App.tsx": {
    // The demo boards' copy of the live board's handler: the same two transforms.
    catalog: [{ scope: "board", keys: ["ArrowLeft", "Tab", " ", "a", "/"] }],
  },
  "demo/RebusLab.tsx": {
    // The rebus entry's bench: the live board's own two transforms (rebusKeys, keyEffect).
    catalog: [
      { scope: "board", keys: ["Escape", "Insert", "Enter", "ArrowLeft", "a"] },
    ],
  },
  "demo/WordLoupeLab.tsx": {
    widget: "A design bench behind ?demo, never in the product.",
  },
  "commands/CommandMenu.tsx": {
    // The ⌘K chord (isCommandMenuKey, probed), and Backspace on an empty search leaving a page,
    // which is the menu's own field.
    catalog: [{ scope: "anywhere", keys: ["k"] }],
  },
  "components/ui/sidebar.tsx": {
    catalog: [{ scope: "anywhere", keys: ["b"] }],
  },
  "solveLayout/SolveFrame.tsx": {
    // isHideKey, probed in catalog.test.ts: the clues, out of sight and back.
    catalog: [{ scope: "board", keys: ["\\"] }],
  },
  "around/useStepBack.tsx": {
    catalog: [{ scope: "board", keys: ["-"] }],
  },
  "solveLayout/BoardLine.tsx": {
    widget:
      "The line beside the board, a separator: its arrows move it, Enter is the usual size, and Escape lets go of it mid-drag.",
  },
  "solveLayout/PlacePictures.tsx": {
    widget: "Where the clues go, a radio group: arrows move the choice.",
  },
  "ui/OverPuzzle.tsx": {
    widget:
      "Escape closes the sidebar where it has opened over a puzzle in the Studio, as it closes a dialog.",
  },
  "shortcuts/useChord.ts": {
    // The one chord it is given: the shell gives it Settings', probed in catalog.test.ts.
    catalog: [{ scope: "anywhere", keys: [","] }],
  },
  "shortcuts/ShortcutsDialog.tsx": {
    catalog: [{ scope: "anywhere", keys: ["/"] }],
  },
  "endgame/useEndgameKeys.ts": {
    // endgameKeyAction, probed with every key in catalog.test.ts.
    catalog: [{ scope: "endgame", keys: [" ", "ArrowRight", "j", "Escape"] }],
  },
  "endgame/EndgameBoard.tsx": {
    catalog: [{ scope: "endgame", keys: ["ArrowUp", "Enter", " "] }],
  },
  "endgame/EndgameList.tsx": {
    catalog: [{ scope: "endgame", keys: ["ArrowDown", "ArrowUp", "j", "k"] }],
  },
  "endgame/CluePage.tsx": {
    widget:
      "The clue list's own rows: arrows, Home and End move, Escape closes, while focus is in it.",
  },
  "endgame/personalities/Personalities.tsx": {
    widget:
      "Everyone's rows under a finished board: Escape closes them, and is left alone where they are not on the page.",
  },
  "endgame/useLogScroll.ts": {
    widget:
      "The finished room's log is a scroll box: Page Up, Page Down, Home and End are the browser's own, and are only heard to tell a person's scroll from the layout's.",
  },
  "endgame/titles/TitlesReveal.tsx": {
    widget:
      "The titles reveal's stage while Play again plays it: Escape steps out of it, on this page only. The finish's ceremony takes no key.",
  },
  "endgame/titles/Marquee.tsx": {
    widget:
      "The Marquee's +N disclosure on a phone: Escape closes the titles it opened, as any disclosure's own key.",
  },
  "endgame/titles/pageHold.ts": {
    widget:
      "The finish's titles ceremony holding the page: every key stops there until it is over, so none reaches the room.",
  },
  "endgame/EndgameBar.tsx": {
    widget: "The Story scrubber, a slider: its arrows step it.",
  },
  "art/ending/EndingProvider.tsx": {
    widget:
      "What a solved puzzle ends with, while it plays: Escape skips it, and no other key reaches the room until the finish goes on. Its button says that it can be skipped.",
  },
  "studio/clues/ClueField.tsx": {
    widget:
      "The Studio's clue field: italic, and the puzzle's own undo and redo in place of the browser's.",
  },
  "asks/useHomeAsks.ts": {
    widget:
      "When a key was last pressed, never which: a card that arrives on home waits for the page to be still.",
  },
  "studio/clues/ClueList.tsx": {
    widget: "The Studio's clue list: arrows move between entries.",
  },
  "studio/clues/AboutAnswer.tsx": {
    widget: "How an answer is written, a text field: Enter keeps it.",
  },
  "studio/clues/EntryPage.tsx": {
    widget:
      "An entry's page in the Studio: Enter moves on, and its own chords mark a clue final, start a draft and show the definition, drawn beside their buttons.",
  },
  "studio/motion/AutofillBoard.tsx": {
    widget:
      "Autofill's animation in the Studio, while it is watched: any key skips it, and Escape stops a search that is still under way.",
  },
  "studio/motion/replay/useReplayInput.ts": {
    widget:
      "A replay of an autofill run in the Studio: Space plays and pauses, the arrows step (Shift to the next word that doesn't work), Home and End go to its ends, and Escape ends it. The controls are drawn under the grid.",
  },
  "studio/panels/FillWords.tsx": {
    widget:
      "The Studio's words that fit an entry: arrows move between them, and Enter in the field above uses the first.",
  },
  "studio/panels/ThemeEntry.tsx": {
    widget:
      "A theme entry that is open: Enter keeps how it is written, Escape leaves that as it was, and then closes the entry.",
  },
  "ui/MomentumRibbon.tsx": {
    widget: "The replay scrubber, a slider: arrows, Home and End seek.",
  },
  "ui/PanelTabs.tsx": {
    widget: "A tab list: arrows move between tabs.",
  },
  "slop/AskForm.tsx": {
    widget:
      "The words' own field in a waiting room: one line, where Enter asks.",
  },
  "slop/poster/Cast.tsx": {
    widget:
      "The words' own field on the poster: one line, where Enter goes on.",
  },
  "slop/poster/WidePoster.tsx": {
    widget: "The poster's plate, where Escape goes back to the words.",
  },
  "slop/PatternBoard.tsx": {
    widget:
      "A waiting room's empty crossword: the arrows move the square to start on.",
  },
  "slop/snake/SnakeBoard.tsx": {
    widget:
      "Snake on a waiting room's empty crossword: the arrows and W, A, S, D steer.",
  },
  "newGame/AddPuzzle.tsx": {
    widget:
      "The words for a new puzzle, for somebody who has none: Enter goes on to Slop.",
  },
  "newGame/Puzzles.tsx": {
    widget:
      "Every puzzle, a radio group with a search over it: Enter takes the puzzle it is on, Escape clears the search and then closes on the puzzle that was chosen before.",
  },
  "crews/CrewNameForm.tsx": {
    widget: "The field for a crew's name: Escape leaves the name as it was.",
  },
  "crews/floor/CrewFloor.tsx": {
    widget:
      "A crew's solved puzzles, one in the tab order: arrows move to the one beside it, plus and minus come closer and go back, and Escape puts back the one held up and then leaves the whole screen.",
  },
  "crews/latest/Strip.tsx": {
    widget:
      "A crew's latest solved puzzles in a row, one in the tab order: left and right move to the next, Home and End to the first and the last.",
  },
  "demo/CrewFloorLab.tsx": {
    widget: "A design bench behind ?demo, never in the product.",
  },
  "crews/HomeInvitations.tsx": {
    widget:
      "Home notes when any key was last pressed, so an invitation that arrives never moves the page under a hand. It takes no key.",
  },
  "components/ui/segmented.tsx": {
    widget: "Segmented, a radio group: arrows move the choice.",
  },
  "ui/settings/ProfileSection.tsx": {
    widget: "The name field: Enter saves, Escape cancels.",
  },
  "ui/checkVote/HoldButton.tsx": {
    widget: "A hold-to-confirm button: Enter and Space hold, Escape lets go.",
  },
  "studio/board/StudioBoard.tsx": {
    widget:
      "The Studio's grid (packages/studio-desk). This list is what a solver sees, and nothing here may name the Studio, so the Studio lists its own keys.",
  },
  "studio/editor/Editor.tsx": {
    widget:
      "The Studio's commands (studio/actions/registry.ts): each lists its own key, and the Studio's command menu shows it.",
  },
  "studio/menu/Toolbar.tsx": {
    widget:
      "The Studio's row of commands, a toolbar: arrows, Home and End move along it.",
  },
  "studio/menu/AreaBar.tsx": {
    widget:
      "The bar beside a selected area watches Shift, which stretches the area, to be out of its way. It takes no key.",
  },
  "studio/editor/Workspace.tsx": {
    widget:
      "The Studio's panels: a line's arrows size them, M on a panel's name moves it, Delete closes it, Escape restores a maximized one, and a row of tabs has its arrows.",
  },
  "studio/editor/PhoneTabs.tsx": {
    widget:
      "The Studio's tabs on a phone, a tab list: arrows move between tabs.",
  },
  "studio/editor/MoveWithKeys.tsx": {
    widget:
      "Moving a panel without dragging: arrows step through the places, Escape leaves it where it was.",
  },
  "studio/editor/onDesk.ts": {
    widget: "A panel or a line being dragged: Escape calls it off.",
  },
  "studio/editor/TopBar.tsx": {
    widget:
      "The Studio's bar: the layouts are a radio group, and the title field has Enter and Escape.",
  },
  "studio/editor/ToolSwitch.tsx": {
    widget: "Type letters or Add black squares, a radio group.",
  },
  "studio/look/LookStep.tsx": {
    widget:
      "The Look step: on the grid arrows move, Enter or Space acts on the square, Space elsewhere plays the ending, Delete takes off what is picked, and Escape lets go.",
  },
  "studio/look/LookCards.tsx": {
    widget:
      "The looks, and the colors of one: each a radio group with its arrows.",
  },
  "studio/look/Strip.tsx": {
    widget: "The time between two boards, a slider: left and right.",
  },
  "studio/look/Preview.tsx": {
    widget: "The preview, a dialog: Escape closes it and Tab stays in it.",
  },
  "studio/look/board/Handles.tsx": {
    widget:
      "The outline of a drawing: arrows move it, plus and minus change its size.",
  },
  "studio/look/board/LookBoard.tsx": {
    widget: "The Look step's grid, which hands its keys to LookStep.",
  },
  "studio/look/panels/StepPanel.tsx": {
    widget: "When something happens in an ending, a slider: left and right.",
  },
  "studio/look/panels/ThingPanel.tsx": {
    widget: "The paints, a radio group with its arrows.",
  },
  "studio/look/panels/controls.tsx": {
    widget: "A row of choices, a radio group with its arrows.",
  },
  "party/tv/Footlights.tsx": {
    widget:
      "The party screen's row of controls, a toolbar: any key raises it, Left and Right move the lit key, Enter presses it, Escape puts the row (or its question) away.",
  },
  "party/remote/CodeSquares.tsx": {
    widget: "Show on a TV's code field: Enter sends what is typed.",
  },
  "party/sound/usePartySound.ts": {
    widget:
      "The party screen's sound: any first key opens its audio. It consumes no key.",
  },
};

const KEYDOWN = /addEventListener\(\s*["']keydown["']|onKeyDown=\{/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("every keydown handler is in the catalog or named as a widget's own", () => {
  const found = sources(SRC)
    .filter((path) => KEYDOWN.test(readFileSync(path, "utf8")))
    .map((path) => relative(SRC, path).split("\\").join("/"))
    .sort();

  it("knows every file that handles keydown", () => {
    for (const file of found)
      expect(HANDLERS[file], `${file} handles keydown`).toBeDefined();
  });

  it("names no file that no longer handles keydown", () => {
    expect(Object.keys(HANDLERS).sort()).toEqual(found);
  });

  it("finds each catalog handler's keys in the catalog", () => {
    for (const [file, entry] of Object.entries(HANDLERS)) {
      if (!("catalog" in entry)) continue;
      for (const { scope, keys } of entry.catalog)
        for (const key of keys) {
          const mod = scope === "anywhere";
          expect(
            covers(scope, key, { mod, shift: mod }),
            `${file}: ${key}`,
          ).toBe(true);
        }
    }
  });
});
