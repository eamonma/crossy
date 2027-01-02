// @vitest-environment happy-dom
// The Studio as a person meets it: a puzzle made, typed in, left and found again; panels moved and
// closed without a mouse; and the plain words when something is not there. Storage is a real
// IndexedDB, in memory.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountUnreachable } from "./contracts";
import { fakeServices } from "./contracts/fakes";
import type { StudioDevice } from "./device";
import Studio from "./Studio";
import { createDeviceRepository } from "./storage/deviceRepository";
import { fakeLocks, tabRow } from "./storage/testTabs";
import { InApp } from "./inApp.test-util";
import { createUnsavedStore } from "./storage/unsaved";

/** `act`, on only while it runs: a save lands whenever it lands, and that is not a mistake here. */
async function doing(work: () => Promise<unknown>): Promise<void> {
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  flag.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => void (await work()));
  flag.IS_REACT_ACT_ENVIRONMENT = false;
}

let host: HTMLElement;
let root: Root;
let device: StudioDevice;
let at: string;
let width: number;

function makeDevice(indexedDB: IDBFactory | null): StudioDevice {
  let ids = 0;
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  } as unknown as Storage;
  const channel = tabRow()();
  const newId = (): string => `p${++ids}`;
  return {
    repository: createDeviceRepository({
      indexedDB,
      now: Date.now,
      newId,
      channel,
    }),
    services: fakeServices(),
    channel,
    locks: fakeLocks(),
    storage,
    unsaved: createUnsavedStore(storage),
    now: Date.now,
    newId,
  };
}

beforeEach(() => {
  at = "/studio";
  width = 1440;
  device = makeDevice(new IDBFactory());
  // happy-dom lays nothing out: give the room a size.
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
  await doing(async () => root.unmount());
  host.remove();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function show(): Promise<void> {
  const id = at.split("/")[2];
  await doing(async () =>
    root.render(
      <InApp>
        <Studio
          puzzleId={id === "new" ? undefined : id}
          starting={id === "new"}
          params={new URLSearchParams()}
          device={device}
          navigate={(to) => {
            at = to;
            void show();
          }}
        />
      </InApp>,
    ),
  );
}
/** Leave the page and come back to it, as a reload does. */
async function reload(): Promise<void> {
  await doing(async () => root.unmount());
  root = createRoot(host);
  await show();
}

/** Wait for this to hold, however slow the machine: every wait here is for a state. */
const until = (check: () => void): Promise<void> =>
  vi.waitFor(
    async () => {
      await doing(async () => {});
      check();
    },
    { timeout: 15_000 },
  );

const named = (name: string | RegExp, role = "*"): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(role)].find((element) => {
    const label = element.getAttribute("aria-label") ?? element.textContent;
    return typeof name === "string"
      ? label?.trim() === name
      : name.test(label ?? "");
  });
async function find(name: string | RegExp, role = "button, a, [role]") {
  let found: HTMLElement | undefined;
  await until(() => {
    found = named(name, role);
    expect(found, String(name)).toBeDefined();
  });
  return found!;
}
const press = async (name: string | RegExp, role?: string): Promise<void> => {
  const element = await find(name, role);
  await doing(async () => element.click());
};
const key = async (
  pressed: string,
  held: KeyboardEventInit = {},
): Promise<void> => {
  await doing(async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: pressed,
        bubbles: true,
        cancelable: true,
        ...held,
      }),
    );
  });
};
const type = async (name: string, value: string): Promise<void> => {
  const field = document.getElementById(
    [...document.querySelectorAll("label")].find((l) => l.textContent === name)!
      .htmlFor,
  ) as HTMLInputElement;
  const proto = Object.getPrototypeOf(field) as object;
  await doing(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const panel = (id: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[data-panel="${id}"]`)!;
const text = (): string => document.body.textContent ?? "";

/** The letters in the grid, in order. */
const reads = (letters: string): Promise<void> =>
  until(() => {
    expect(document.querySelector('[data-layer="letters"]')?.textContent).toBe(
      letters,
    );
  });

/** The box that makes a puzzle of any size, from the page a new one is started on. */
async function anySize(): Promise<void> {
  await find(/^(New puzzle|Create puzzle)$/, "button");
  if (named("New puzzle", "button") !== undefined) await press("New puzzle");
  await press("Another size", "button");
}
async function newPuzzle(theme = ""): Promise<void> {
  await show();
  await anySize();
  if (theme !== "") await type("Theme entries (optional)", theme);
  await press("Create puzzle", '[role="dialog"] button');
  await find(/crossword|grid/i, '[role="grid"]');
  await until(() => expect(text()).toContain("Saved"));
}

describe("the first page", () => {
  it("makes one, and finds it again with what was typed and its title", async () => {
    await newPuzzle();
    expect(at).toBe("/studio/p1");
    document.querySelector<HTMLElement>('[role="grid"]')!.focus();
    await key("c");
    await key("a");
    await key("t");
    const title = document.querySelector<HTMLInputElement>(".st-title-field")!;
    await doing(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(title, "Pets");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await reload();
    await reads("CAT");
    await press("Studio", ".st-root button");
    await find(/Pets.*1% filled/, "li");
  });

  it("deletes with Undo, and keeps what was deleted", async () => {
    await newPuzzle();
    await press("Studio", ".st-root button");
    const menu = await find("Options for Untitled");
    await doing(async () => {
      menu.focus();
      menu.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    await press("Delete", '[role="menuitem"]');
    await find("Untitled was deleted.", ".toast-card span");
    await press(/Show 1 deleted puzzle/);
    await find("Restore Untitled");
    await press("Undo", ".toast-action");
    await find("Untitled", "a");
    expect(named("Restore Untitled")).toBeUndefined();
  });

  it("asks for a size that fits before it makes one", async () => {
    await show();
    await anySize();
    await type("Columns", "40");
    expect(text()).toContain("Use a number from 3 to 25.");
    const create = (await find(
      "Create puzzle",
      '[role="dialog"] button',
    )) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    await type("Columns", "7");
    expect(create.disabled).toBe(false);
  });

  it("says plainly when the browser keeps nothing", async () => {
    device = makeDevice(null);
    await show();
    await find("This browser isn’t saving puzzles.", "h2");
  });

  it("holds the page's frame while a puzzle comes, says so once it is slow, and lets the maker leave", async () => {
    await newPuzzle();
    const { repository } = device;
    let arrive = (): void => {};
    const slow = new Promise<void>((resolve) => (arrive = resolve));
    device = {
      ...device,
      repository: {
        ...repository,
        open: (id) => slow.then(() => repository.open(id)),
      },
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await reload();
      expect(document.querySelector(".st-editor > .st-bar")).not.toBeNull();
      const line = () => named("Opening the puzzle…", "p")!;
      // A screen reader hears it at once.
      expect(line().closest('[role="status"]')).not.toBeNull();
      expect(line().className).toBe("sr-only");
      await doing(async () => void vi.advanceTimersByTime(2_900));
      expect(line().className).toBe("sr-only");
      await doing(async () => void vi.advanceTimersByTime(200));
      expect(line().className).not.toBe("sr-only");
    } finally {
      vi.useRealTimers();
    }
    arrive();
    await find(/crossword|grid/i, '[role="grid"]');
    expect(named("Opening the puzzle…", "p")).toBeUndefined();

    device.repository = {
      ...repository,
      open: () => new Promise(() => {}),
    };
    await reload();
    await press("Studio", ".st-root button");
    expect(at).toBe("/studio");
  });

  it("says a deleted puzzle was deleted at its own address, and brings it back there", async () => {
    await newPuzzle();
    await device.repository.remove("p1");
    await reload();
    await find("This puzzle was deleted.", "h1");
    expect(text()).not.toContain("in this browser");
    await press("Restore puzzle");
    await find(/crossword|grid/i, '[role="grid"]');
    expect(at).toBe("/studio/p1");
    expect(await device.repository.listDeleted()).toEqual([]);
  });

  it("says why a deleted puzzle could not be restored, and leaves the way to the others", async () => {
    await newPuzzle();
    await device.repository.remove("p1");
    device = {
      ...device,
      repository: {
        ...device.repository,
        restore: () => Promise.reject(new AccountUnreachable()),
      },
    };
    await reload();
    await press("Restore puzzle");
    await find(/^Your account can’t be reached/, '[role="alert"]');
    await press("Studio", ".st-root button");
    expect(at).toBe("/studio");
  });

  it("says plainly when a puzzle is not here", async () => {
    at = "/studio/lost";
    await show();
    await find("This puzzle isn’t in this browser.", "h1");
    await press("Studio", ".st-root button");
    expect(at).toBe("/studio");
  });
});

/** A step, by its name in the bar and whatever it has left. */
const step = (name: string): RegExp => new RegExp(`^${name}(,|$)`);
const goTo = (name: string): Promise<void> =>
  press(step(name), '[data-layout][role="radio"]');
const useLayout = async (name: string): Promise<void> => {
  const menu = document.querySelector<HTMLElement>("[data-more-layouts]")!;
  await doing(async () => {
    menu.focus();
    menu.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
  await press(name, '[role="menuitemradio"]');
};
const gridAt = (): string => {
  const { left, top, width: w, height: h } = panel("grid").style;
  return [left, top, w, h].join();
};

describe("the frame", () => {
  it("opens a new puzzle on Theme, with theme entries or without", async () => {
    await newPuzzle();
    await find("Theme", '[role="radio"][aria-checked="true"]');
    expect(panel("themeEntries").hidden).toBe(false);
    await press("Studio", ".st-root button");
    await newPuzzle("lighthouse\nsea glass");
    await find("Theme, 2 left", '[role="radio"][aria-checked="true"]');
    expect(panel("themeEntries").hidden).toBe(false);
    expect(panel("themeEntries").textContent).toContain("Build a grid");
    expect(parseInt(panel("grid").style.width)).toBeGreaterThan(700);
  });

  it("names every step with what it has left, and holds the grid still through all four", async () => {
    await newPuzzle();
    const row = await find("Steps", '[role="radiogroup"]');
    const said = () =>
      [...row.querySelectorAll('[role="radio"]')].map((one) =>
        one.getAttribute("aria-label"),
      );
    // Theme has no count: this puzzle has no theme entries.
    expect(said()).toEqual([
      "Theme",
      "Fill, 30 left",
      "Clues, 30 left",
      "Review, 2 left",
    ]);
    const at = gridAt();
    for (const [name, list, front] of [
      ["Theme", "themeEntries", "fill"],
      ["Fill", "todo", "fill"],
      ["Clues", "todo", "clues"],
      ["Review", "problems", "clues"],
    ] as const) {
      await goTo(name);
      expect(panel(list).hidden, name).toBe(false);
      expect(panel(front).hidden, name).toBe(false);
      expect(gridAt(), name).toBe(at);
    }
  });

  it("reads the clues through in Review, writes one where a row leads, and reads on when pressed again", async () => {
    await newPuzzle();
    document.querySelector<HTMLElement>('[role="grid"]')!.focus();
    for (const letter of "abcdefghijklmno") await key(letter);
    await goTo("Review");
    await until(() =>
      expect(panel("clues").querySelector(".sc-views")).not.toBeNull(),
    );
    const chosen = () =>
      panel("clues").querySelector('.sc-views [aria-checked="true"]')
        ?.textContent;
    expect(chosen()).toBe("Review");
    const row = [...panel("problems").querySelectorAll("li")].find((li) =>
      /need(s)? (a )?clue/.test(li.textContent ?? ""),
    )!;
    await doing(async () => row.querySelector("button")!.click());
    expect(chosen()).toBe("Write");
    await goTo("Review");
    expect(chosen()).toBe("Review");
  });

  it("opens a step with Option or Alt and its number, and a plain number is a letter", async () => {
    await newPuzzle();
    document.querySelector<HTMLElement>('[role="grid"]')!.focus();
    // What Option and 3 type on a Mac.
    await key("£", { altKey: true, code: "Digit3" });
    await find(step("Clues"), '[role="radio"][aria-checked="true"]');
    await key("2", { code: "Digit2" });
    await find(step("Clues"), '[role="radio"][aria-checked="true"]');
    await reads("2");
  });

  it("shows the layout chosen from the menu, and its panels by name", async () => {
    await newPuzzle();
    await useLayout("All fill tools");
    for (const id of ["grid", "statistics", "fill", "todo", "wordList"])
      expect(panel(id).hidden, id).toBe(false);
    expect(panel("themeEntries").hidden).toBe(true);
    expect(panel("statistics").textContent).toContain("Word count30");
  });

  it("moves a panel with the keyboard alone, and Undo puts it back", async () => {
    await newPuzzle();
    await goTo("Fill");
    const element = panel("todo");
    const before = element.style.left;
    (await find("To do panel")).focus();
    await key("m");
    await find("Move To do", '[role="group"]');
    await key("End");
    await press("Move here");
    expect(panel("todo").style.left).not.toBe(before);
    // Never moved in the page, so nothing in it is lost.
    expect(panel("todo")).toBe(element);
    expect(document.activeElement).toBe(await find("To do panel"));
    await find("Fill, 30 left, changed", '[role="radio"]');
    await key("z", { ctrlKey: true });
    expect(panel("todo").style.left).toBe(before);
  });

  it("closes a panel from its name, and says how to get it back", async () => {
    await newPuzzle();
    await goTo("Fill");
    (await find("To do panel")).focus();
    await key("Delete");
    expect(panel("todo").hidden).toBe(true);
    await find("To do panel closed.", "span");
    await press("Undo", ".st-notice button");
    expect(panel("todo").hidden).toBe(false);
  });

  it("opens a panel's menu by a click or a right click", async () => {
    await newPuzzle();
    await goTo("Fill");
    await press("To do panel");
    await press("Maximize panel", '[role="menuitem"]');
    expect(panel("grid").hidden).toBe(true);
    await key("Escape");
    expect(panel("grid").hidden).toBe(false);
    const handle = await find("To do panel");
    await doing(async () =>
      handle.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
      ),
    );
    await press("Collapse panel", '[role="menuitem"]');
    await press("Expand To do");
    expect(panel("todo").hidden).toBe(false);
  });

  it("sizes from a line with arrows, never past the grid's minimum", async () => {
    await newPuzzle();
    const line = await find("Width of Fill", '[role="separator"]');
    line.focus();
    const now = () => Number(line.getAttribute("aria-valuenow"));
    const start = now();
    await key("ArrowLeft", { shiftKey: true });
    expect(now()).toBeGreaterThan(start);
    await key("End");
    expect(now()).toBe(Number(line.getAttribute("aria-valuemax")));
    expect(parseInt(panel("grid").style.width)).toBeGreaterThanOrEqual(300);
    // As wide in every step.
    const at = gridAt();
    await goTo("Review");
    expect(gridAt()).toBe(at);
  });

  it("F6 goes from the grid round the panels", async () => {
    await newPuzzle();
    await goTo("Fill");
    document.querySelector<HTMLElement>('[role="grid"]')!.focus();
    await key("F6");
    expect(document.activeElement?.getAttribute("data-handle")).toBe("fill");
    await key("F6");
    expect(document.activeElement).toBe(await find("To do panel"));
    await key("F6");
    expect(document.activeElement!.getAttribute("role") === "grid").toBe(true);
  });

  it("lists every command, with why one cannot run", async () => {
    await newPuzzle();
    await press("Commands");
    const row = await find(/^Undo/, "[cmdk-item]");
    expect(row.textContent).toContain("Nothing to undo");
    await press(/^Show Statistics/, "[cmdk-item]");
    await until(() => expect(panel("statistics").hidden).toBe(false));
  });

  it("Publish puzzle opens Review while errors are left, even with its list folded away", async () => {
    await newPuzzle();
    await goTo("Review");
    await press("Errors and warnings panel");
    await press("Collapse panel", '[role="menuitem"]');
    await goTo("Fill");
    await press("Publish puzzle");
    await find(step("Review"), '[role="radio"][aria-checked="true"]');
    expect(panel("problems").hidden).toBe(false);
    expect(panel("problems").textContent).toContain("The puzzle needs a title");
    // The list says so. Nothing says it a second time, over what else is at the foot of the grid.
    await find("Not ready to publish", "h2");
    expect(document.querySelector(".st-notice-card")).toBeNull();
    await find(/^Not ready to publish\. \d+ things to do first\.$/, ".sr-only");
  });

  it("keeps a message that offers something behind one that does not", async () => {
    await newPuzzle();
    await goTo("Fill");
    (await find("To do panel")).focus();
    await key("Delete");
    await find("To do panel closed.", ".st-notice span");
    await key("z", { ctrlKey: true, shiftKey: true });
    await find("Nothing to redo", ".st-notice span");
    expect(document.querySelectorAll(".st-notice-card")).toHaveLength(1);
    await press("Close message", ".st-notice button");
    await press("Undo", ".st-notice button");
    expect(panel("todo").hidden).toBe(false);
    expect(document.querySelector(".st-notice-card")).toBeNull();
  });

  it("on a phone: the grid with tabs under it, and nothing to move", async () => {
    width = 390;
    await newPuzzle();
    expect(document.querySelectorAll('[role="separator"]')).toHaveLength(0);
    expect(named("Fill panel")).toBeUndefined();
    await press("Keyboard", '[role="tab"]');
    await press("C", ".key");
    await reads("C");
    await press("Commands");
    await press(/^Show Statistics/, "[cmdk-item]");
    await until(() => expect(panel("statistics").hidden).toBe(false));
    await press("Theme", '[role="tab"]');
    expect(panel("themeEntries").hidden).toBe(false);
    expect(panel("grid").hidden).toBe(false);
  });

  it("in a narrow window: F6 leaves the grid, which takes Tab, and comes back", async () => {
    width = 390;
    await newPuzzle();
    document.querySelector<HTMLElement>('[role="grid"]')!.focus();
    await key("F6");
    const tab = document.activeElement!;
    expect(tab.closest(".st-phone-tabs")).not.toBeNull();
    expect(tab.getAttribute("aria-selected")).toBe("true");
    await key("F6", { shiftKey: true });
    expect(document.activeElement!.getAttribute("role")).toBe("grid");
  });

  it("on a phone: a field under the grid gets the room over the system keyboard, and gives it back", async () => {
    width = 390;
    const view = Object.assign(new EventTarget(), {
      height: 848,
      scale: 1,
      offsetTop: 0,
    });
    vi.stubGlobal("visualViewport", view);
    const keyboard = (height: number): Promise<void> =>
      doing(async () => {
        view.height = 848 - height;
        view.dispatchEvent(new Event("resize"));
      });
    await newPuzzle();
    const editor = document.querySelector<HTMLElement>(".st-editor")!;
    const typing = (): boolean => "typing" in editor.dataset;
    const grid = (): number => parseFloat(panel("grid").style.height);
    const whole = grid();
    // The puzzle's title is at the top, over any keyboard: nothing makes way.
    await doing(async () =>
      document.querySelector<HTMLElement>(".st-title-field")!.focus(),
    );
    await keyboard(330);
    expect(typing()).toBe(false);
    await keyboard(0);

    await press("Theme", '[role="tab"]');
    const field = panel("themeEntries").querySelector("input")!;
    await doing(async () => field.focus());
    await keyboard(330);
    expect(typing()).toBe(true);
    expect(editor.style.getPropertyValue("--st-room")).toBe("518px");
    expect(grid()).toBe(78);
    expect(document.querySelector(".st-phone-tabs")).toBeNull();
    // Put away with the field still in hand, as Android's back button does.
    await keyboard(0);
    expect(typing()).toBe(false);
    expect(grid()).toBe(whole);
    await find("Theme", '[role="tab"]');
  });

  it("on a phone: the clues have the room, with a strip of the grid over them", async () => {
    width = 390;
    await newPuzzle();
    await press("Clues", '[role="tab"]');
    expect(panel("grid").style.height).toBe("130px");
    await press("Fill", '[role="tab"]');
    expect(panel("grid").style.height).toBe("390px");
  });

  it("on a phone: every tool has a tab, whatever layout the puzzle was last in", async () => {
    await newPuzzle();
    const tabs = (): (string | null)[] =>
      [...document.querySelectorAll('.st-phone-tabs [role="tab"]')].map(
        (tab) => tab.textContent,
      );
    const all = [
      "Keyboard",
      "Theme",
      "Fill",
      "To do",
      "Clues",
      "Review",
      "Word list",
      "Stats",
    ];
    for (const layout of ["Fill", "Review"]) {
      width = 1440;
      await reload();
      await goTo(layout);
      width = 390;
      await reload();
      await find("Keyboard", '[role="tab"]');
      expect(tabs()).toEqual(all);
    }
    // A layout does nothing on a phone, so no command offers one.
    await press("Commands");
    await find(/^Show Statistics/, "[cmdk-item]");
    expect(named(/^Use the Fill layout/, "[cmdk-item]")).toBeUndefined();
    expect(named(/^Edit layout/, "[cmdk-item]")).toBeUndefined();
  });
});
