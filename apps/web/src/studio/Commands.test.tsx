// @vitest-environment happy-dom
// The commands as a person meets them in an open puzzle: the menu on the grid, the toolbar, the bar
// beside an area, puzzle settings and the list of keys. What each command does is
// actions/gridActions.test.ts's.
import { act as reactAct } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { Copy } from "@crossy/copy/studio";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  drawing,
  drawn,
  fakePreferences,
  fakeServices,
  fakeStudio,
} from "./contracts/fakes";
import type {
  FrameSlots,
  PreferenceStore,
  SavedListProps,
  StudioDocument,
} from "./contracts";
import type { StudioDevice } from "./device";
import { Editor } from "./editor/Editor";
import type { OpenedPuzzle, PuzzleNotice } from "./store/openPuzzle";
import { InApp } from "./inApp.test-util";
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
/** A finger and no keyboard. */
let touch: boolean;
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
  touch = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches:
      (query.includes("max-width: 767px") && width < 768) ||
      (query === "(pointer: coarse)" && touch),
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

async function open(
  rows: readonly string[],
  over: Partial<StudioDocument> = {},
  slots: FrameSlots = {},
): Promise<void> {
  store = fakeStudio({ ...drawn(rows, { symmetry: "rotational" }), ...over });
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
      <InApp>
        <TooltipProvider>
          <Editor
            puzzle={puzzle}
            device={device}
            params={new URLSearchParams()}
            navigate={() => {}}
            slots={slots}
          />
        </TooltipProvider>
      </InApp>,
    ),
  );
  await act(async () => grid().focus());
}
let notice: PuzzleNotice = {
  elsewhere: false,
  copyId: null,
  account: null,
  asking: false,
};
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
    await waitFor(() => expect(document.activeElement).toBe(grid()));
  });

  it("shows a command's key only where there is a keyboard to press it on", async () => {
    await open(["CAT", "..."]);
    for (const finger of [false, true]) {
      touch = finger;
      await key("F10", { shiftKey: true });
      const menu = document.querySelector('[role="menu"]')!;
      expect(menu.textContent?.includes("Ctrl+K")).toBe(!finger);
      await press(/^All commands/, '[role="menuitem"]');
      await waitFor(() =>
        expect(named(/^Autofill grid/, "[cmdk-item]")).toBeDefined(),
      );
      const row = named(/^Autofill grid/, "[cmdk-item]")!;
      expect(row.textContent?.includes("Ctrl+")).toBe(!finger);
      await key("Escape");
      await waitFor(() =>
        expect(document.querySelector("[cmdk-item]")).toBeNull(),
      );
      await act(async () => grid().focus());
    }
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
    await waitFor(() =>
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
  const bar = () => named("Commands", '[role="toolbar"]');
  const about = () => bar()?.querySelector(".st-tools-name")?.textContent;
  it("names what is selected, with its first commands, and can be hidden and brought back", async () => {
    await open(["CAT", "..."]);
    expect(about()).toBe("1 AcrossCAT");
    expect(bar()?.textContent).toContain("Clear entry");
    expect(bar()?.textContent).toContain("Lock entry");
    await key("Enter");
    expect(about()).toBe("4 Across???");
    expect(bar()?.textContent).not.toContain("Lock entry");
    // An area's commands are here only when the bar beside it has no place to stand, as on a page
    // with no size.
    await key("ArrowRight", { shiftKey: true });
    expect(about()).toBe("2 squares selected");
    expect(bar()?.textContent).toContain("Clear");
    const size = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(0, 0, 1440, 848));
    await key("ArrowRight", { shiftKey: true });
    expect(about()).toBe("3 squares selected");
    expect(bar()?.textContent).not.toContain("Clear");
    size.mockRestore();
    await key("Escape");
    await press("Hide toolbar");
    expect(bar()).toBeUndefined();
    expect(preferences.read().showToolbar).toBe(false);
    await press("Commands");
    await press(/^Show toolbar/, "[cmdk-item]");
    await waitFor(() => expect(bar()).toBeDefined());
  });

  it("ends its commands with the menu a right click opens, for the same entry", async () => {
    await open(["CAT", "..."]);
    await press("More");
    const menu = named(/^Commands for 1 Across, C A T/, '[role="menu"]');
    expect(menu?.textContent).toContain("Write clue");
  });

  it("is one stop for Tab, and arrows go along it and choose nothing", async () => {
    await open(["CAT", "..."]);
    const stops = () =>
      [...bar()!.querySelectorAll<HTMLElement>("button")].filter(
        ({ tabIndex }) => tabIndex === 0,
      );
    expect(stops().map(({ textContent }) => textContent)).toEqual([
      "Clear entry",
    ]);
    await act(async () => named("Type letters", '[role="radio"]')!.focus());
    await key("ArrowRight");
    expect(document.activeElement?.textContent).toBe("Add black squares");
    expect(store.session.read().tool).toBe("select");
    await press("Add black squares", '[role="radio"]');
    expect(store.session.read().tool).toBe("blackSquares");
    await act(async () => grid().focus());
    await key("ArrowRight", { shiftKey: true });
    expect(stops()).toHaveLength(1);
  });

  it("is not on a phone", async () => {
    width = 390;
    await open(["CAT", "..."]);
    expect(document.querySelector(".st-tools")).toBeNull();
  });
});

/** Clues the checks have nothing to say about. */
const CLUES: Record<string, string> = {
  CAT: "Purring pet",
  ORE: "Mine find",
  WED: "Tie the knot",
  COW: "Farm animal",
  ARE: "Exist",
  TED: "Talk series",
};
describe("Publish puzzle", () => {
  /** CAT over ORE over WED, and what reads down it, each with a clue. */
  const DONE = {
    answers: Object.fromEntries(
      ["CAT", "ORE", "WED", "COW", "ARE", "TED"].map((word) => [
        word,
        {
          clues: [
            {
              id: word,
              parts: [{ t: CLUES[word] }],
              source: "maker",
              accepted: true,
            },
          ],
          final: word,
        },
      ]),
    ) as unknown as StudioDocument["answers"],
    meta: { title: "Pets", byline: "" } as StudioDocument["meta"],
  };
  const filled = () =>
    named("Publish puzzle", "button")!.dataset["variant"] === "default";

  it("is the filled button once nothing is left, and leads to where a puzzle is published", async () => {
    await open(["CAT", "ORE", "WED"], DONE);
    expect(
      named("Review, nothing left", '[role="radio"][aria-checked="true"]'),
    ).toBeDefined();
    expect(filled()).toBe(true);
    await press("Publish puzzle");
    await waitFor(async () => {
      await frame();
      expect(document.activeElement?.closest("[data-panel]")).toBe(
        document.querySelector('[data-panel="problems"]'),
      );
    });
  });

  it("is filled with warnings left, which are not in the way and Review does not count", async () => {
    const { CAT, ...rest } = DONE.answers;
    const small = {
      ...CAT!,
      clues: [{ ...CAT!.clues[0]!, parts: [{ t: "small pet" }] }],
    };
    await open(["CAT", "ORE", "WED"], {
      ...DONE,
      answers: { ...rest, CAT: small },
    });
    expect(
      named("Review, nothing left", '[role="radio"][aria-checked="true"]'),
    ).toBeDefined();
    expect(filled()).toBe(true);
    const panel = document.querySelector('[data-panel="problems"]')!;
    expect(panel.textContent).toContain("Ready to publish");
    const row = [...panel.querySelectorAll("li")].find((li) =>
      li.textContent?.startsWith("1 clue has warnings."),
    )!;
    await act(async () => row.querySelector("button")!.click());
    await waitFor(async () => {
      await frame();
      expect(
        named("Warnings (1)", '[role="radio"][aria-checked="true"]'),
      ).toBeDefined();
    });
    // Opened again, Review reads every clue.
    await press(/^Review, /, '[role="radio"]');
    expect(
      named("All (6)", '[role="radio"][aria-checked="true"]'),
    ).toBeDefined();
  });

  it("only leads to Review once its foot can publish, and leaves the filled button to it", async () => {
    await open(["CAT", "ORE", "WED"], DONE, { ReviewFoot: () => null });
    expect(filled()).toBe(false);
    await press(/^Fill/, '[role="radio"]');
    expect(filled()).toBe(true);
    await press("Publish puzzle");
    expect(
      named(/^Review/, '[role="radio"][aria-checked="true"]'),
    ).toBeDefined();
    expect(filled()).toBe(false);
    expect(named("Publishing isn’t available yet.", "h2")).toBeUndefined();
    expect(text()).not.toContain("isn’t ready to publish");
  });

  it("is quiet while anything is left, and leads to it", async () => {
    await open(["CAT", "ORE", "WE."], DONE);
    expect(filled()).toBe(false);
    await press("Publish puzzle");
    expect(
      named(/^Review/, '[role="radio"][aria-checked="true"]'),
    ).toBeDefined();
  });
});

describe("the places the frame keeps", () => {
  const list = () => document.querySelector<HTMLElement>(".st-saved-list");
  const panel = (id: string) =>
    document.querySelector<HTMLElement>(`[data-panel="${id}"]`)!;
  const foot = () => panel("problems").querySelector(".sw-foot")?.textContent;
  const slots: FrameSlots = {
    ReviewFoot: () => <p>The foot</p>,
    SavedList: ({ onClose }: SavedListProps) => (
      <button onClick={onClose}>The list</button>
    ),
  };

  it("leave no trace while nothing is in them", async () => {
    await open(["CAT", "..."]);
    expect(document.querySelector(".st-saved")).toBeNull();
    await press(/^Review/, '[role="radio"]');
    // The puzzle can be exported whoever has it, and there is nothing else.
    expect(foot()).toBe(Copy.studioFiles.export.show);
  });

  it("the foot of Errors and warnings holds what is given", async () => {
    await open(["CAT", "..."], {}, slots);
    await press(/^Review/, '[role="radio"]');
    expect(foot()).toBe(`The foot${Copy.studioFiles.export.show}`);
  });

  it("the saved line opens a list in the place of the one beside the grid, and closes it", async () => {
    await open(["CAT", "..."], {}, slots);
    const at = (element: HTMLElement) => {
      const { left, top, width: w, height } = element.style;
      return [left, top, w, height].join();
    };
    const [was, gridWas] = [at(panel("todo")), at(panel("grid"))];
    const line = () => document.querySelector<HTMLElement>(".st-saved")!;
    await act(async () => line().click());
    expect(at(list()!)).toBe(was);
    expect(at(panel("grid"))).toBe(gridWas);
    expect(panel("todo").hidden).toBe(true);
    expect(document.activeElement).toBe(list());
    await key("Escape");
    expect(list()).toBeNull();
    expect(panel("todo").hidden).toBe(false);
    expect(document.activeElement).toBe(line());
    // A step is another thing asked for its place.
    await act(async () => line().click());
    await press(/^Review/, '[role="radio"]');
    expect(list()).toBeNull();
    expect(panel("problems").hidden).toBe(false);
    // The step it is open over is one too.
    await act(async () => line().click());
    expect(list()).not.toBeNull();
    await press(/^Review/, '[role="radio"]');
    expect(list()).toBeNull();
  });

  it("the saved line stays while its list is open, though the puzzle can't be edited then", async () => {
    await open(["CAT", "..."], {}, slots);
    const line = () => document.querySelector<HTMLElement>(".st-saved");
    await act(async () => line()!.click());
    // As while the grid shows another version.
    await act(async () => store.setEditable(false));
    expect(line()?.ariaExpanded ?? line()?.getAttribute("aria-expanded")).toBe(
      "true",
    );
    await act(async () => line()!.click());
    expect(list()).toBeNull();
    expect(line()).toBeNull();
    await act(async () => store.setEditable(true));
    expect(line()).not.toBeNull();
  });

  it("the line about a clash can open the list, from any layout and while one is edited", async () => {
    notice = {
      ...notice,
      account: {
        status: { status: "saved" },
        clashes: 1,
        there: true,
        held: null,
      },
    };
    const ClashWays: FrameSlots["ClashWays"] = ({ openSavedList }) => (
      <button onClick={openSavedList}>Way out</button>
    );
    await open(["CAT", "..."], {}, { ...slots, ClashWays });
    const banner = named("Way out", "button")!.closest(".st-banner")!;
    expect(banner.textContent).toContain("another device");
    await press("Commands");
    await press(/^Edit layout/, "[cmdk-item]");
    await waitFor(() => expect(named("Done", "button")).toBeDefined());
    await press("Way out");
    expect(list()).not.toBeNull();
    expect(named("Done", "button")).toBeUndefined();
    // It opens it, and never closes it.
    await press("Way out");
    expect(list()).not.toBeNull();
    notice = { ...notice, account: null };
  });

  it("on a phone it has the place of the tab in front, until another is chosen", async () => {
    width = 390;
    await open(["CAT", "..."], {}, slots);
    await press("Fill", '[role="tab"]');
    const at = panel("fill").style.top;
    await act(async () =>
      document.querySelector<HTMLElement>(".st-saved")!.click(),
    );
    expect(list()!.style.top).toBe(at);
    expect(panel("fill").hidden).toBe(true);
    await press("Theme", '[role="tab"]');
    expect(list()).toBeNull();
  });
});

describe("a selected area", () => {
  it("says what clearing would take from outside it", async () => {
    await open(["CAT", "DOG"]);
    await key("ArrowRight", { shiftKey: true });
    const note = () => document.querySelector(".st-area-note")?.textContent;
    expect(note()).toBe("Clearing also takes letters from CAT, CD and 1 more.");
    await press("Lock");
    // Locked letters stay, so there is nothing to say.
    expect(note()).toBeUndefined();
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
  vi.useFakeTimers();
  try {
    notice = { ...notice, elsewhere: true };
    await open(["CAT"]);
    expect(text()).not.toContain("This puzzle is open in another tab.");
    await act(async () => void (await vi.advanceTimersByTimeAsync(450)));
    expect(text()).toContain("This puzzle is open in another tab.");
  } finally {
    notice = { ...notice, elsewhere: false };
    vi.useRealTimers();
  }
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
    await waitFor(() => expect(named("Puzzle settings", "h2")).toBeDefined());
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
  await waitFor(async () => {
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
  expect(row("Open Settings")).toContain("Ctrl Shift ,");
  expect(row("Stop autofill")).toBeUndefined();
});
