// @vitest-environment happy-dom
// The Look step as a maker meets it: a look put on with one press, squares colored and letters lit, boards added and
// taken away, all of it by the keyboard too; and who has the step at all.
import { act as reactAct, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { Looks, apply, validate } from "@crossy/studio";
import type { Look } from "@crossy/protocol/studio";
import { TooltipProvider } from "@/components/ui/tooltip";
import { recordCanvases } from "../../art/drawn/canvas.test-util";
import { drawn, fakeServices, fakeStudio } from "../contracts/fakes";
import type { FrameSlots, StudioDocument } from "../contracts";
import type { StudioDevice } from "../device";
import { Editor } from "../editor/Editor";
import { InApp } from "../inApp.test-util";
import { createUnsavedStore } from "../storage/unsaved";
import type { OpenedPuzzle } from "../store/openPuzzle";
import LookStep from "./LookStep";

async function act(work: () => Promise<unknown>): Promise<void> {
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  flag.IS_REACT_ACT_ENVIRONMENT = true;
  await reactAct(async () => void (await work()));
  flag.IS_REACT_ACT_ENVIRONMENT = false;
}

const ROWS = ["CATCH", "O#E#A", "TENET", "A#T#S", "SEEMS"];
let host: HTMLElement;
let root: Root;
let store: ReturnType<typeof fakeStudio>;
let phone: boolean;
let ids: number;
/** Patterns are for an account with the feature `suggest-looks`. */
let mayDescribe: boolean;

beforeEach(() => {
  phone = false;
  ids = 0;
  mayDescribe = false;
  recordCanvases();
  for (const side of ["clientWidth", "clientHeight"] as const)
    Object.defineProperty(HTMLElement.prototype, side, {
      configurable: true,
      get: () => (phone ? 390 : 900),
    });
  vi.stubGlobal("matchMedia", (query: string) => ({
    // Less motion: an ending is there at once, and no test waits for one.
    matches:
      query.includes("reduced-motion") ||
      (query.includes("max-width: 767px") && phone),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function open(
  over: Partial<StudioDocument> = {},
  mayStart: boolean | null = true,
  Step: NonNullable<FrameSlots["LookStep"]> = LookStep,
): Promise<void> {
  store = fakeStudio({ ...drawn(ROWS), ...over });
  const notice = {
    elsewhere: false,
    copyId: null,
    account: null,
    asking: false,
  };
  const puzzle = {
    store,
    notice: { read: () => notice, subscribe: () => () => {} },
    leaving: () => {},
    hold: () => {},
  } as unknown as OpenedPuzzle;
  const session = {
    account: "ada",
    mayStart: mayStart === true,
    ...(mayDescribe && { mayDescribe: true as const }),
  };
  const device = {
    services: fakeServices(),
    storage: null,
    unsaved: createUnsavedStore(null),
    now: Date.now,
    newId: () => `made-${++ids}`,
    ...(mayStart !== null && {
      online: {
        session: { read: () => session, subscribe: () => () => {} },
      },
    }),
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
            slots={{ LookStep: Step }}
          />
        </TooltipProvider>
      </InApp>,
    ),
  );
}
const look = (): Look => store.read().document.look ?? Looks.BARE;
const all = (role: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(
    `[role="${role}"]${role === "button" ? ", button:not([role])" : ""}`,
  ),
];
function nameOf(el: HTMLElement): string {
  const said = el.cloneNode(true) as HTMLElement;
  said.querySelectorAll("[aria-hidden]").forEach((one) => one.remove());
  return el.getAttribute("aria-label") ?? said.textContent!.trim();
}
/** A look as a puzzle keeps it. */
const kept = (one: Look): Look =>
  apply(drawn(ROWS), { type: "setLook", look: one }).look!;
const named = (role: string, name: string | RegExp): HTMLElement => {
  const found = all(role).filter((el) =>
    typeof name === "string" ? nameOf(el) === name : name.test(nameOf(el)),
  );
  // The step's own stands over whatever else has the name.
  const one =
    found.find((el) => el.closest(".st-look, .st-bar, .sl-preview")) ??
    found[0];
  if (one === undefined)
    throw new Error(
      `no ${role} named ${name}: ${all(role).map(nameOf).join(" | ")}`,
    );
  return one;
};
const press = (role: string, name: string | RegExp) =>
  act(async () => named(role, name).click());
/** A menu opens as the button goes down, by the keyboard as well. */
const openMenu = (name: string) => key("Enter", named("button", name));
const grid = () =>
  document.querySelector<HTMLElement>('.st-look [role="grid"]')!;
const key = (
  name: string,
  on: Element = grid(),
  held: KeyboardEventInit = {},
) =>
  act(async () => {
    on.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
        ...held,
      }),
    );
  });
const type = (field: HTMLInputElement, text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const inLook = async (over: Partial<StudioDocument> = {}): Promise<void> => {
  await open(over);
  await press("radio", /^Look/);
};
/** What the square the keyboard is on is called. */
const square = (): string =>
  document
    .getElementById(grid().getAttribute("aria-activedescendant")!)!
    .getAttribute("aria-label")!;
const own = (k: number) => look().boards[k]!.own ?? {};

describe("who has the step", () => {
  it("is a maker with the feature, between Clues and Review", async () => {
    await open();
    const steps = document.querySelectorAll('[role="radio"][data-layout]');
    expect([...steps].map((el) => el.textContent)).toEqual(
      expect.arrayContaining(["Look"]),
    );
    const at = [...steps].map((el) => (el as HTMLElement).dataset["layout"]);
    expect(at).toEqual(["theme", "fill", "clues", "look", "review"]);
  });
  it("is nobody without it, signed in or not", async () => {
    await open({}, false);
    expect(document.querySelector('[data-layout="look"]')).toBeNull();
    await act(async () => root.render(null));
    await open({}, null);
    expect(document.querySelector('[data-layout="look"]')).toBeNull();
  });
  it("has a tab on a phone, in the row every panel is in", async () => {
    phone = true;
    await open();
    await press("tab", "Look");
    expect(grid()).not.toBeNull();
    expect(named("tab", "Look").getAttribute("aria-selected")).toBe("true");
    await press("tab", "Clues");
    expect(document.querySelector(".st-look")).toBeNull();
  });
});

describe("a step's key", () => {
  /** Of the commands a box lists, those that open a step: its name, and its key as the box says it. */
  const keysIn = (rows: string, caps: string): string[][] =>
    [...document.querySelectorAll(rows)].flatMap((row) => {
      const step = /(Theme|Fill|Clues|Look|Review) (?:layout|step)/.exec(
        row.textContent ?? "",
      );
      const said = row.querySelector(caps)?.textContent ?? "";
      return step === null ? [] : [[step[1]!, said.replace(/\W/g, "")]];
    });
  it.each([
    { who: "with Look", may: true, row: "Theme Fill Clues Look Review" },
    { who: "without it", may: false, row: "Theme Fill Clues Review" },
  ])(
    "is its place in the row a maker sees, $who",
    async ({ may, row: names }) => {
      const row = names.split(" ");
      const pressNumber = (n: number) =>
        key("x", document.body, { altKey: true, code: `Digit${n}` });
      const step = (name: string) =>
        named("radio", new RegExp(`^(Current layout: )?${name}`));
      const each = row.map((name, i) => [name, `Alt${i + 1}`]);
      await open({}, may);
      // Pressed, and in the step's tip.
      for (const [i, name] of row.entries()) {
        await pressNumber(i + 1);
        expect(step(name).getAttribute("aria-checked"), name).toBe("true");
        await act(async () => step(name).focus());
        expect(document.querySelector(".st-tip kbd")!.textContent).toBe(
          `Alt+${i + 1}`,
        );
        await act(async () => step(name).blur());
      }
      await pressNumber(row.length + 1);
      expect(step("Review").getAttribute("aria-checked")).toBe("true");
      // In the list of keys, in the same order.
      await key("/", document.body, { ctrlKey: true });
      // The box comes in a file of its own.
      await waitFor(() =>
        expect(keysIn(".st-keys li", ".sr-only")).toEqual(each),
      );
      await key("Escape", document.querySelector('[role="dialog"]')!);
      // Among the commands.
      await press("button", "Commands");
      expect(keysIn("[cmdk-item]", "[data-slot=command-shortcut]")).toEqual(
        each,
      );
    },
  );
});

describe("a look", () => {
  it("dresses the whole board with one press, and one Undo takes all of it back", async () => {
    await inLook();
    await press("radio", "Window Box");
    expect(look()).toEqual(kept(Looks.dress(undefined, "window-box")));
    expect(validate(store.read().document)).toEqual([]);
    await press("button", "Undo");
    expect(store.read().document.look).toBeUndefined();
  });
  it("comes in other colors on the board that is open, and comes off", async () => {
    await inLook({ look: Looks.dress(undefined, "current") });
    await press("button", "Solved");
    await press("radio", "Red");
    expect([own(0)["river/colors"], own(1)["river/colors"]]).toEqual([
      "water",
      "red",
    ]);
    await press("button", "No look");
    expect(store.read().document.look).toBeUndefined();
  });
});

describe("squares colored by hand", () => {
  it("take the picked color from the keyboard, say so, and lose it again", async () => {
    await inLook();
    await press("button", "Colour squares");
    expect(square()).toBe("1, C");
    await key("Enter");
    expect(own(0)["made1/open/0/0"]).toBe("#ffc9a3");
    expect(square()).toBe("1, C, coloured Peach");
    await key("ArrowRight");
    await key("ArrowDown");
    await press("radio", "Ink");
    await key(" ");
    expect(square()).toBe("black square, coloured Ink");
    expect(own(0)["made1/black/1/1"]).toBe("#1d1b18");
    await key(" ");
    expect(own(0)["made1/black/1/1"]).toBeUndefined();
  });
  it("say on the board people solve that color there is faint", async () => {
    await inLook();
    await press("button", "Colour squares");
    expect(document.querySelector(".sl-right")!.textContent).toContain(
      "While people solve, colour on open squares stays this faint",
    );
  });
});

describe("a pattern by hand", () => {
  const pattern = () => look().things.find(({ drawn }) => drawn === "pattern");
  const colors = (k = 0) =>
    own(k)[`${pattern()!.id}/colors`] as { day: string[]; night: string[] };
  const addPattern = async (): Promise<void> => {
    await openMenu("Add drawing");
    await press("menuitem", "Pattern");
  };
  const field = (label: string) =>
    document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  /** Pressed at a place on the grid, in squares. */
  const pressGrid = (x: number, y: number) =>
    act(async () => {
      grid().getBoundingClientRect = () => new DOMRect(0, 0, 500, 500);
      for (const name of ["pointerdown", "pointerup"])
        grid().dispatchEvent(
          new PointerEvent(name, {
            bubbles: true,
            button: 0,
            clientX: x * 100,
            clientY: y * 100,
            pointerType: "mouse",
          }),
        );
    });

  it("is offered to nobody without the feature", async () => {
    await inLook();
    await openMenu("Add drawing");
    expect(all("menuitem").map(nameOf)).not.toContain("Pattern");
  });
  it("goes on the black squares, and one Undo takes it off", async () => {
    mayDescribe = true;
    await inLook();
    await addPattern();
    expect(pattern()!.pattern!.parts).toHaveLength(1);
    expect(validate(store.read().document)).toEqual([]);
    await press("button", "Undo");
    expect(store.read().document.look).toBeUndefined();
  });
  it("has parts to recolor, name and take off", async () => {
    mayDescribe = true;
    await inLook();
    await addPattern();
    const before = colors();
    await type(field("Dots colour"), "#7755aa");
    expect(colors().day).toEqual([before.day[0], "#7755aa"]);
    await type(field("Background colour"), "#224466");
    expect(colors().day).toEqual(["#224466", "#7755aa"]);
    await type(field("Name of Dots"), "Peas");
    expect(pattern()!.pattern!.parts[0]!.name).toBe("Peas");
    await press("button", "Take Peas off");
    expect(pattern()!.pattern!.parts).toEqual([]);
    expect(pattern()).toBeDefined();
  });
  it("shows which part was pressed on the board", async () => {
    mayDescribe = true;
    await inLook();
    await addPattern();
    const picked = () =>
      [...document.querySelectorAll('[data-part][aria-current="true"]')].map(
        (row) => row.getAttribute("data-part")!.trim(),
      );
    expect(picked()).toEqual([]);
    // The square in the second row, second column is black: its middle has the dot, and its corner has none.
    await pressGrid(1.5, 1.5);
    expect(picked()).toEqual(["dots"]);
    await pressGrid(1.05, 1.05);
    expect(picked()).toEqual(["background"]);
  });
  it("is changed by anybody whose puzzle has one", async () => {
    await inLook({ look: Looks.putPattern(Looks.BARE, 0, "p", "Dots") });
    await press("button", /^Pattern/);
    expect(field("Dots colour").value).toBe("#f7c65b");
  });
});

describe("the letters", () => {
  const field = () =>
    document.querySelector<HTMLInputElement>(".sl-right .sl-field input")!;
  it("spell a typed line, and say which letters the grid lacks", async () => {
    await inLook();
    await press("button", "Solved");
    await press("button", /^Letters/);
    await type(field(), "hat");
    expect(own(1)["board/lit"]).toEqual({ line: "HAT" });
    expect(field().getAttribute("aria-invalid")).toBe("false");
    await type(field(), "hat zoo");
    expect(document.querySelector(".sl-right [role=status]")!.textContent).toBe(
      "Not enough O’s and Z’s in this grid".replace(
        "O’s and Z’s",
        "Z’s and O’s",
      ),
    );
    // It stops the puzzle being published, and the step says that something is left.
    expect(named("radio", /^Look/).getAttribute("aria-label")).toBe(
      "Look, 1 left",
    );
  });
  it("are pressed on the grid, one after another, and pressed again leave", async () => {
    await inLook();
    await press("button", "Solved");
    await press("button", /^Letters/);
    await key("Enter");
    await key("ArrowRight");
    await key("Enter");
    expect(own(1)["board/lit"]).toEqual({ squares: ["0/0", "0/1"] });
    expect(square()).toBe("A, shines");
    expect(field().value).toBe("CA");
    await key("Enter");
    expect(own(1)["board/lit"]).toEqual({ squares: ["0/0"] });
  });
  it("leave a board and come back", async () => {
    await inLook();
    await press("button", "Solved");
    await press("button", "Hide letters");
    expect(own(1)["board/hidden"]).toBe(true);
    await press("button", "Show letters");
    expect(store.read().document.look).toBeUndefined();
  });
});

describe("the boards", () => {
  const river = kept(Looks.dress(undefined, "current"));
  it("get another between two, which is taken away again with Delete", async () => {
    await inLook({ look: river });
    await press("button", /^Current floods/);
    await press("button", "Add board here");
    expect(look().boards.map(({ id }) => id)).toEqual([
      "solving",
      "made1",
      "solved",
    ]);
    expect(own(1)["river/state"]).toBeGreaterThan(0);
    await key("Delete");
    expect(look()).toEqual(river);
  });
  it("say what differs, and are made the same again", async () => {
    await inLook({ look: Looks.recolor(river, 1, "red") });
    await press("button", "Solved");
    await press("button", /^CurrentRed, flooded$/);
    await press("button", "Same colour as While solving");
    expect(look()).toEqual(river);
  });
  it("show the one that Undo changed", async () => {
    await inLook({ look: river });
    await press("button", "Solved");
    await act(async () =>
      document.querySelector<HTMLElement>(".sl-right [role=switch]")!.click(),
    );
    expect(own(1)["board/dark"]).toBe(1);
    await press("button", "While solving");
    await press("button", "Undo");
    expect(named("button", "Solved").getAttribute("aria-pressed")).toBe("true");
    expect(look()).toEqual(river);
  });
  it("take a time set by hand, and give it up", async () => {
    await inLook({ look: river });
    await press("button", /^Current floods/);
    const slide = document.querySelector<HTMLInputElement>(
      '.sl-right input[type="range"]',
    )!;
    await type(slide, "3");
    expect(look().boards[1]!.ms).toBe(3000);
    await press("button", "Usual times");
    expect(look()).toEqual(river);
  });
});

describe("in a browser whose scroll calls answer with a promise", () => {
  it("lets a drawing be added, something else be picked, and the step be left", async () => {
    const answers = vi.fn(() => Promise.resolve());
    const before = Element.prototype.scrollTo;
    Element.prototype.scrollTo = answers as unknown as typeof before;
    try {
      await inLook();
      await openMenu("Add drawing");
      await press("menuitem", "Bee");
      expect(look().things.map(({ drawn: what }) => what)).toEqual(["bee"]);
      await press("button", "Colour squares");
      expect(grid()).not.toBeNull();
      await press("radio", /^Fill/);
      expect(document.querySelector(".st-look")).toBeNull();
      await press("radio", /^Look/);
      expect(grid()).not.toBeNull();
      expect(answers).toHaveBeenCalled();
    } finally {
      Element.prototype.scrollTo = before;
    }
  });
});

describe("a fault in Look", () => {
  const faults = [
    {
      when: "as it is drawn",
      Step: () => {
        throw new Error("no board");
      },
    },
    {
      when: "once it is there",
      Step: () => {
        useEffect(() => {
          throw new Error("no board");
        }, []);
        return <p>A board</p>;
      },
    },
  ];
  beforeEach(() => void vi.spyOn(console, "error").mockReturnValue());
  it.each(faults)(
    "$when, is said in its place, and every other step is a press away",
    async ({ Step }) => {
      await open({}, true, Step);
      await press("radio", /^Look/);
      expect(document.querySelector(".st-look")!.textContent).toBe(
        "This part of the page didn’t load.Reload",
      );
      expect(named("radio", /^Look/).getAttribute("aria-checked")).toBe("true");
      await press("radio", /^Fill/);
      expect(document.querySelector(".st-look")).toBeNull();
      expect(
        document.querySelector('[data-panel="grid"] [role="grid"]'),
      ).not.toBeNull();
    },
  );
  it("as it goes, takes nothing with it, and Look opens again", async () => {
    let bad = true;
    await open({}, true, () => {
      useEffect(
        () => () => {
          if (bad) throw new Error("no board");
        },
        [],
      );
      return <p>A board</p>;
    });
    await press("radio", /^Look/);
    await press("radio", /^Fill/);
    expect(document.querySelector(".st-look")).toBeNull();
    expect(
      document.querySelector('[data-panel="grid"] [role="grid"]'),
    ).not.toBeNull();
    await press("radio", /^Look/);
    expect(document.querySelector(".st-look")!.textContent).toBe("A board");
    bad = false;
  });
  it("leaves a phone its tabs", async () => {
    phone = true;
    await open({}, true, faults[0]!.Step);
    await press("tab", "Look");
    expect(document.querySelector(".st-look")!.textContent).toContain(
      "This part of the page didn’t load.",
    );
    await press("tab", "Clues");
    expect(document.querySelector(".st-look")).toBeNull();
  });
});

describe("something over the grid", () => {
  it("is moved with the arrows, and made larger", async () => {
    await inLook({ look: Looks.dress(undefined, "window-box") });
    await press("button", "Flowers");
    const outline = named("button", "Move Flowers");
    await key("ArrowLeft", outline, { shiftKey: true });
    const frame = own(0)["flowers/frame"] as { x: number; w: number };
    expect(frame.x).toBe(-1);
    await key("+", named("button", "Move Flowers"));
    expect((own(0)["flowers/frame"] as { w: number }).w).toBe(frame.w + 0.25);
  });
});

describe("Review", () => {
  it("leads from what is wrong with a look to the board it is on", async () => {
    await open({
      look: Looks.setOn(Looks.BARE, 1, { "board/lit": { line: "ZOO" } }),
    });
    await press("radio", /^Review/);
    await press("button", /ZOO can’t light up/);
    expect(named("button", "Solved").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".sl-right h2")!.textContent).toBe("Letters");
  });
});

describe("the preview", () => {
  it("says when a room shows what stands outside the grid, and only where something does", async () => {
    const line = "Drawings outside the grid show when the puzzle is solved.";
    await inLook({ look: Looks.dress(undefined, "window-box") });
    await press("button", "Preview");
    const box = document.querySelector<HTMLElement>(".sl-preview")!;
    expect(box.textContent).toContain(line);
    await key("Escape", box);
    await press("radio", "Current");
    await press("button", "Preview");
    expect(document.querySelector(".sl-preview")!.textContent).not.toContain(
      line,
    );
  });

  it("is a page of its own, and Escape leaves it", async () => {
    await inLook({ look: Looks.dress(undefined, "current") });
    await press("button", "Preview");
    const box = document.querySelector<HTMLElement>(".sl-preview")!;
    expect(box.contains(document.activeElement)).toBe(true);
    // Nobody who solves has the letters yet.
    expect(box.querySelectorAll("[data-letters]")).toHaveLength(0);
    await key("Escape", box);
    expect(document.querySelector(".sl-preview")).toBeNull();
    expect(grid()).not.toBeNull();
  });
});
