// @vitest-environment happy-dom
// The commands as a person meets them in an open puzzle: the menu on the grid, the toolbar, the bar
// beside an area, puzzle settings and the list of keys. What each command does is
// actions/gridActions.test.ts's.
import { act as reactAct } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandMenuProvider } from "../commands/CommandMenuProvider";
import { NavPrefsProvider } from "../ui/useNavPrefs";
import { ThemeProvider } from "../ui/useTheme";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  drawing,
  drawn,
  fakePreferences,
  fakeServices,
  fakeStudio,
} from "./contracts/fakes";
import type { PreferenceStore } from "./contracts";
import type { StudioDevice } from "./device";
import { Editor } from "./editor/Editor";
import type { OpenedPuzzle } from "./store/openPuzzle";
import { createUnsavedStore } from "./storage/unsaved";

/** `act`, on only while it runs: a menu finishes closing whenever it does, and that is no mistake. */
async function act(work: () => Promise<unknown>): Promise<void> {
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  flag.IS_REACT_ACT_ENVIRONMENT = true;
  await reactAct(async () => void (await work()));
  flag.IS_REACT_ACT_ENVIRONMENT = false;
}

let host: HTMLElement;
let root: Root;
let width: number;
let store: ReturnType<typeof fakeStudio>;
let preferences: PreferenceStore;

beforeEach(() => {
  width = 1440;
  preferences = fakePreferences();
  for (const [side, size] of [
    ["clientWidth", () => width],
    ["clientHeight", () => 848],
  ] as const)
    Object.defineProperty(HTMLElement.prototype, side, {
      configurable: true,
      get: size,
    });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width: 767px") && width < 768,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function open(rows: readonly string[]): Promise<void> {
  store = fakeStudio(drawn(rows, { symmetry: "rotational" }));
  const puzzle: OpenedPuzzle = {
    store,
    notice: {
      read: () => notice,
      subscribe: () => () => {},
    },
    editHere: () => {},
    look: () => {},
    hold: () => {},
    save: () => Promise.resolve(),
    leaving: () => {},
    restore: () => Promise.resolve(),
    close: () => {},
  };
  const device = {
    services: fakeServices({ preferences }),
    storage: null,
    unsaved: createUnsavedStore(null),
    now: Date.now,
    newId: () => "id",
  } as unknown as StudioDevice;
  await act(async () =>
    root.render(
      <ThemeProvider>
        <NavPrefsProvider>
          <CommandMenuProvider>
            <TooltipProvider>
              <Editor
                puzzle={puzzle}
                device={device}
                params={new URLSearchParams()}
                navigate={() => {}}
              />
            </TooltipProvider>
          </CommandMenuProvider>
        </NavPrefsProvider>
      </ThemeProvider>,
    ),
  );
  await act(async () => grid().focus());
}
let notice = { elsewhere: false, copyId: null, account: null };
const grid = () => document.querySelector<HTMLElement>('[role="grid"]')!;
const looks = () => drawing(store.read().document);
const key = (name: string, held: KeyboardEventInit = {}) =>
  act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
        ...held,
      }),
    );
  });
/** Command, on whatever this runs as. */
const mod = (name: string, held: KeyboardEventInit = {}) =>
  key(name, { ctrlKey: true, ...held });
const named = (name: string | RegExp, role: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(role)].find((element) => {
    const text =
      element.getAttribute("aria-label") ?? element.textContent ?? "";
    return typeof name === "string" ? text === name : name.test(text);
  });
const press = async (name: string | RegExp, role = "button"): Promise<void> => {
  const element = named(name, role);
  expect(element, String(name)).toBeDefined();
  await act(async () => element!.click());
};
const frame = () =>
  act(async () => void (await new Promise(requestAnimationFrame)));
const text = (): string => document.body.textContent ?? "";

describe("the menu on the grid", () => {
  it("opens at the cursor from the keyboard, says what it is about, and runs a command", async () => {
    await open(["CAT", "..."]);
    await key("F10", { shiftKey: true });
    expect(
      named(/^Commands for 1 Across, C A T/, '[role="menu"]'),
    ).toBeDefined();
    await press(/^Clear entry/, '[role="menuitem"]');
    expect(looks()).toEqual(["...", "..."]);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    // The grid has the keyboard again, so typing goes on.
    await vi.waitFor(() => expect(document.activeElement).toBe(grid()));
  });

  it("stays open on the crossing entry when it switches to it", async () => {
    await open(["CAT", "..."]);
    await key("F10", { shiftKey: true });
    await press("Switch to 1 Down", '[role="menuitem"]');
    expect(named(/^Commands for 1 Down/, '[role="menu"]')).toBeDefined();
    expect(named("Switch to 1 Across", '[role="menuitem"]')).toBeDefined();
  });

  it("ends with the way to every command", async () => {
    await open(["CAT", "..."]);
    await key("F10", { shiftKey: true });
    await press(/^All commands/, '[role="menuitem"]');
    await vi.waitFor(() =>
      expect(named(/^Autofill grid/, "[cmdk-item]")).toBeDefined(),
    );
  });
});

describe("a command's key", () => {
  it("runs from the grid, and says why when it can't", async () => {
    await open(["CAT", "DOG"]);
    await key("Backspace", { shiftKey: true });
    // Every letter of CAT is in a crossing entry that is filled.
    expect(looks()).toEqual(["CAT", "DOG"]);
    expect(text()).toContain("Crossing entries use every letter");
    await mod("L", { shiftKey: true });
    expect(store.read().view.slices.lockedEntries).toHaveLength(1);
  });

  it("a plain key on a button is the button's", async () => {
    await open(["CAT", "..."]);
    await act(async () => named("Lock entry", "button")!.focus());
    await key("Enter");
    expect(store.session.read().cursor).toBe(0);
    await act(async () => grid().focus());
    await key("Enter");
    expect(store.session.read().cursor).toBe(3);
  });
});

describe("the toolbar", () => {
  it("follows what is selected, and can be hidden and brought back", async () => {
    await open(["CAT", "..."]);
    const bar = () => named("Commands", '[role="toolbar"]');
    expect(bar()?.textContent).toContain("Write clue");
    await key("ArrowRight", { shiftKey: true });
    expect(bar()?.textContent).toContain("Lock");
    expect(bar()?.textContent).not.toContain("Write clue");
    await key("Escape");
    await press("Hide toolbar");
    expect(bar()).toBeUndefined();
    expect(preferences.read().showToolbar).toBe(false);
    await press("Commands");
    await press(/^Show toolbar/, "[cmdk-item]");
    await vi.waitFor(() => expect(bar()).toBeDefined());
  });

  it("is not on a phone", async () => {
    width = 390;
    await open(["CAT", "..."]);
    expect(document.querySelector(".st-tools")).toBeNull();
  });
});

describe("a selected area", () => {
  it("says what is in it and what clearing would take from outside it", async () => {
    await open(["CAT", "DOG"]);
    await key("ArrowRight", { shiftKey: true });
    const note = () => document.querySelector(".st-area-note")?.textContent;
    expect(note()).toBe(
      "2 lettersClearing also takes letters from CAT, CD and 1 more.",
    );
    await press("Lock");
    expect(note()).toBe("2 letters");
    await press("Deselect");
    expect(document.querySelector(".st-area")).toBeNull();
  });
});

describe("a lock in the way", () => {
  it("is named when a black square does not go in, and can be taken off there", async () => {
    await open(["...", "...", "..Z"]);
    await act(async () => store.run({ type: "lock", squares: [8] }));
    await key(".");
    expect(looks()).toEqual(["...", "...", "..Z"]);
    expect(text()).toContain(
      "The matching square in 5 Across is locked, so no black square went in.",
    );
    await press("Unlock", ".st-notice button");
    await key(".");
    expect(looks()).toEqual(["#..", "...", "..#"]);
  });
});

it("says a puzzle is open in another tab once that has lasted, so opening one never jumps", async () => {
  notice = { ...notice, elsewhere: true };
  await open(["CAT"]);
  expect(text()).not.toContain("This puzzle is open in another tab.");
  await act(() => new Promise((done) => setTimeout(done, 450)));
  expect(text()).toContain("This puzzle is open in another tab.");
  notice = { ...notice, elsewhere: false };
});

it("Undo moves the cursor to what it changed", async () => {
  await open(["...", "..."]);
  await key("x");
  await act(async () => store.session.set({ cursor: 5 }));
  await mod("z");
  expect(looks()).toEqual(["...", "..."]);
  expect(store.session.read().cursor).toBe(0);
});

describe("puzzle settings", () => {
  const type = async (label: string, value: string): Promise<void> => {
    const field = document.getElementById(
      [...document.querySelectorAll("label")].find(
        (l) => l.textContent === label,
      )!.htmlFor,
    ) as HTMLInputElement;
    await act(async () => {
      const proto = Object.getPrototypeOf(field) as object;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("warns before a smaller size cuts letters off, and is one step to undo", async () => {
    await open(["CATS", "D...", "O..Z", "G..."]);
    await act(async () => store.run({ type: "lock", squares: [11] }));
    await press("Commands");
    await press(/^Puzzle settings/, "[cmdk-item]");
    await vi.waitFor(() =>
      expect(named("Puzzle settings", "h2")).toBeDefined(),
    );
    await type("Columns", "3");
    expect(text()).toContain("This size cuts off 2 letters. 1 is locked.");
    await type("Byline", "A. Maker");
    await press("Save and cut");
    expect(looks()).toEqual(["CAT", "D..", "O..", "G.."]);
    expect(store.read().document.meta.byline).toBe("A. Maker");
    await act(async () => store.undo());
    expect(looks()).toEqual(["CATS", "D...", "O..Z", "G..."]);
    expect(store.read().document.meta.byline).toBe("");
  });
});

it("lists the Studio's own keys, the grid's and the commands'", async () => {
  await open(["CAT", "..."]);
  await mod("/");
  // The list is a file of its own, fetched when it is first opened.
  await vi.waitFor(async () => {
    await frame();
    expect(document.querySelector(".st-keys")).not.toBeNull();
  });
  const row = (does: string) =>
    [...document.querySelectorAll(".st-keys li")].find((li) =>
      li.textContent?.startsWith(does),
    )?.textContent;
  expect(row("Autofill grid")).toContain("Ctrl Enter");
  expect(row("Lock entry")).toContain("Ctrl Shift L");
  expect(row("Go to the first or last square")).toContain("Home, End");
  expect(row("Stop autofill")).toBeUndefined();
});
