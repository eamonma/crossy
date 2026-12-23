// @vitest-environment happy-dom
// Autofill on the page: the bar's words, what a key or a press does while the first search plays,
// where the focus goes, and what a screen reader hears. What is drawn is firstSearch's and
// replay's own tests'.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EndedRun, StudioStore } from "../contracts";
import {
  drawn,
  endedRun,
  fakeAutofill,
  fakePreferences,
  fakeServices,
  fakeStudio,
  workingRun,
} from "../contracts/fakes";
import type { FakeAutofill } from "../contracts/fakes/autofill";
import { AutofillBoard } from "./AutofillBoard";
import { conductorFor } from "./conductor";
import { recordedRun } from "./recorded/runs.test-util";
import { ReplayButton } from "./ReplayButton";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { pattern, chunks } = recordedRun("small");
const trace = { chunks: chunks.map(({ chunk }) => chunk) };
const LETTERS: [number, string][] = [
  [1, "A"],
  [2, "L"],
  [3, "E"],
];

let root: Root;
let page: HTMLDivElement;
/** The place under a phone's tabs. */
let under: HTMLDivElement;
let less = false;
let session: FakeAutofill;
let studio: StudioStore;
beforeEach(() => {
  less = false;
  vi.useFakeTimers();
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: less && query.includes("reduced-motion"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  // There is no canvas here to draw on.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  page = document.createElement("div");
  under = document.createElement("div");
  document.body.append(page, under);
  root = createRoot(page);
  session = fakeAutofill();
  studio = fakeStudio(drawn(pattern));
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  under.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const showFill = vi.fn();
function mount({ card = false, phone = false } = {}) {
  const services = fakeServices({
    autofill: session,
    preferences: fakePreferences(),
  });
  act(() =>
    root.render(
      <>
        <AutofillBoard
          studio={studio}
          services={services}
          form={phone ? "phone" : "desktop"}
          onShowFill={showFill}
          {...(phone && { messageIn: under })}
        />
        <button id="stop" type="button" onClick={session.stop}>
          Stop in a panel
        </button>
        {card && <ReplayButton autofill={session} />}
      </>,
    ),
  );
}
const place = vi.fn(() => {
  studio.run({
    type: "acceptAutofill",
    squares: LETTERS.map(([q]) => q),
    values: LETTERS.map(([, letter]) => letter),
    run: {
      at: "2026-12-21T00:00:00Z",
      engine: "test",
      seed: 1,
      wordLists: [],
      minScore: 50,
      ownWords: 0,
    },
  });
  session.run.set(over());
});
let first = false;
const over = (more: Partial<EndedRun> = {}) =>
  endedRun({
    first,
    trace,
    letters: new Map(LETTERS),
    replayable: true,
    ...more,
  });
const begin = (isFirst: boolean) =>
  act(() => {
    first = isFirst;
    place.mockClear();
    session.run.set(workingRun({ first, trace }));
  });
const end = () =>
  act(() => {
    session.run.set(over({ placed: false }));
    session.show(place);
  });
const press = (key: string, on: Element = document.body, more = {}) => {
  const e = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...more,
  });
  act(() => void on.dispatchEvent(e));
  return e;
};
const nameOf = (b: Element) => b.getAttribute("aria-label") ?? b.textContent;
const button = (name: string) =>
  [
    ...page.querySelectorAll("button"),
    ...under.querySelectorAll("button"),
  ].find((b) => nameOf(b) === name)!;
const click = (el: HTMLElement) =>
  act(() => {
    el.focus();
    el.click();
  });
const spoken = () =>
  [...page.querySelectorAll('.st-autofill [role="status"]')]
    .map((el) => el.textContent)
    .join("");

describe("the first search on the page", () => {
  it("says what it is doing, and nothing of how it ended until the letters are in", () => {
    mount();
    begin(true);
    expect(spoken()).toBe("Autofilling the grid…");
    end();
    expect(spoken()).toBe("Adding the letters…");
    expect(page.querySelector("canvas")).not.toBeNull();
    click(button("Skip animation"));
    expect(place).toHaveBeenCalledTimes(1);
    expect(spoken()).toBe(
      "Autofill filled 3 squares. Accept the words you want to keep.",
    );
    // Some of them accepted, then all: it still says how many it filled.
    const accept = (squares: number[]) =>
      act(() => studio.run({ type: "accept", squares }));
    accept([LETTERS[0]![0]]);
    expect(spoken()).toBe(
      "Autofill filled 3 squares. Accept the words you want to keep.",
    );
    accept(LETTERS.map(([q]) => q));
    expect(spoken()).toBe("Autofill filled 3 squares.");
  });

  it("is skipped by any key, which does nothing else", () => {
    mount();
    begin(true);
    end();
    const e = press("q");
    expect(place).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
    expect(studio.read().view.slices.letters.get(0)).toBeUndefined();
    // The next one is the grid's again.
    expect(press("q").defaultPrevented).toBe(false);
  });

  it("is not skipped by the key that started it, still held down", () => {
    mount();
    begin(true);
    end();
    const e = press("Enter", document.body, { metaKey: true, repeat: true });
    expect(e.defaultPrevented).toBe(true);
    expect(place).not.toHaveBeenCalled();
  });

  it("is not skipped by Tab or by a key that is held for another", () => {
    mount();
    begin(true);
    end();
    for (const key of ["Tab", "Shift", "Meta"])
      expect(press(key).defaultPrevented).toBe(false);
    expect(place).not.toHaveBeenCalled();
  });

  it("lets a shortcut do what it does, over the finished grid", () => {
    mount();
    begin(true);
    end();
    expect(press("z", document.body, { metaKey: true }).defaultPrevented).toBe(
      false,
    );
    expect(place).toHaveBeenCalledTimes(1);
  });

  it("ends at once when Stop is pressed anywhere, by a mouse or by a click alone", () => {
    mount();
    begin(true);
    end();
    click(page.querySelector("#stop")!);
    expect(place).toHaveBeenCalledTimes(1);
  });

  it("Escape stops a search that is still under way", () => {
    mount();
    begin(true);
    press("Escape");
    expect(session.asked).toContain("stop");
  });
});

describe("a run that did not fill the grid", () => {
  const result = {
    type: "result",
    requestId: "",
    squares: [],
    filled: 4,
    entries: 10,
    trouble: null,
    hardest: [],
    ms: 10,
  } as const;
  const close = (ending: "cannotBeFilled" | "ranOutOfTime") => {
    mount();
    begin(false);
    act(() => session.run.set(over({ ending, result: { ...result, ending } })));
  };

  it("says that it can't be filled, and leads to the fixes", () => {
    close("cannotBeFilled");
    expect(spoken()).toContain("can’t be filled");
    click(button("Show fixes"));
    expect(showFill).toHaveBeenCalledTimes(1);
  });

  it("says that it ran out of time, and can go on", () => {
    close("ranOutOfTime");
    expect(spoken()).toContain("ran out of time");
    click(button("Keep going for 20 seconds"));
    expect(session.asked).toContain("resume");
  });
});

describe("a replay on the page", () => {
  const filled = (options = {}) => {
    mount(options);
    begin(false);
    end();
  };

  it("takes the keyboard, speaks the step it is held on, and gives the keyboard back", () => {
    filled();
    click(button("Replay"));
    expect(document.activeElement).toBe(button("Pause"));
    expect(spoken()).toBe("Replay");
    click(button("Next step"));
    expect(spoken()).toMatch(/ is next, with /);
    expect(button("Play")).toBeDefined();
    click(button("End replay"));
    expect(document.activeElement).toBe(button("Replay"));
  });

  it("is ended by Escape and by a press on anything else, and not by its own controls", () => {
    filled();
    const again = () => click(button("Replay"));
    again();
    press(" ", button("Pause"));
    expect(button("End replay")).toBeDefined();
    press("Escape", button("Pause"));
    expect(button("End replay")).toBeUndefined();
    again();
    click(page.querySelector("#stop")!);
    expect(button("End replay")).toBeUndefined();
    // A shortcut ends it and does what it does.
    again();
    expect(press("z", document.body, { metaKey: true }).defaultPrevented).toBe(
      false,
    );
    expect(button("End replay")).toBeUndefined();
  });

  it("is held, stepped and searched by keys, and no other key reaches the grid", () => {
    filled();
    click(button("Replay"));
    const at = () =>
      Number(
        page.querySelector('[role="slider"]')!.getAttribute("aria-valuenow"),
      );
    press(" ");
    expect(button("Play")).toBeDefined();
    press("ArrowRight");
    press("ArrowRight");
    expect(at()).toBe(2);
    expect(spoken()).toMatch(/ goes in at /);
    press("ArrowLeft");
    expect(at()).toBe(1);
    press("ArrowRight", document.body, { shiftKey: true });
    expect(spoken()).toMatch(/ can.t be filled\.$/);
    press("End");
    expect(spoken()).toBe("Every entry is filled.");
    expect(button("Play again")).toBeDefined();
    press("Home");
    expect(at()).toBe(0);
    expect(press("q").defaultPrevented).toBe(true);
    expect(at()).toBe(0);
    expect(studio.read().view.slices.letters.get(LETTERS[0]![0])).toBe("A");
  });

  it("says why under the controls on a phone, once it is held", () => {
    filled({ phone: true });
    act(() => conductorFor(session)!.replay());
    expect(button("Pause")).toBeDefined();
    expect(under.querySelector("h2")!.textContent).toMatch(/left to fill/);
    expect(under.querySelector(".rp-why")).toBeNull();
    press("ArrowRight");
    expect(under.querySelector(".rp-why")).not.toBeNull();
    expect(
      under.querySelector('.rp-said [role="status"]')!.textContent,
    ).toMatch(/ is next, with /);
  });

  it("a later fill at work is said once: not in the bar while a panel says it", () => {
    mount();
    begin(false);
    act(() => void vi.advanceTimersByTime(300));
    expect(button("Stop autofill")).toBeDefined();
    act(() => conductorFor(session)!.saidElsewhere.set(1));
    expect(button("Stop autofill")).toBeUndefined();
  });

  it("is offered once: not in the bar while a panel offers it", () => {
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
      {} as DOMRect,
    ] as unknown as DOMRectList);
    filled({ card: true });
    const offers = [...page.querySelectorAll("button")].filter(
      (b) => b.textContent === "Replay",
    );
    expect(offers).toHaveLength(1);
    expect(offers[0]!.closest(".st-autofill")).toBeNull();
    click(offers[0]!);
    expect(document.activeElement).toBe(button("Pause"));
    press("Escape");
    act(() => void vi.advanceTimersByTime(100));
    expect(document.activeElement).toBe(offers[0]);
  });
});

describe("on a phone", () => {
  const takes = () =>
    under.querySelector("[data-autofill-bar]")!.getAttribute("data-takes");
  const sizes = () =>
    page.querySelector<HTMLElement>(".st-autofill-grid")!.style.transform;

  it("says it under the tabs, whole while there is something to watch, and the grid stays put", () => {
    mount({ phone: true });
    expect(page.querySelector("[data-autofill-bar]")).toBeNull();
    expect(takes()).toBeNull();
    begin(true);
    expect(takes()).toBe("place");
    end();
    act(() => conductorFor(session)!.skip());
    expect(takes()).toBe("line");
    expect(under.textContent).toContain("Autofill filled 3 squares.");
    expect(sizes()).toBe("");
  });

  it("gives the keys back when the maker goes on to the grid or another tab", () => {
    mount({ phone: true });
    begin(false);
    end();
    expect(takes()).toBe("line");
    const grid = page.appendChild(document.createElement("div"));
    grid.dataset["panel"] = "grid";
    act(
      () =>
        void grid.dispatchEvent(new Event("pointerdown", { bubbles: true })),
    );
    expect(takes()).toBeNull();
  });
});

describe("with less motion asked for", () => {
  it("draws nothing, and lists what autofill did", () => {
    less = true;
    mount();
    begin(true);
    expect(page.querySelector("canvas")).toBeNull();
    act(() => void vi.advanceTimersByTime(300));
    expect(spoken()).toBe("Autofilling the grid…");
    end();
    expect(place).toHaveBeenCalledTimes(1);
    click(button("Show steps"));
    const steps = page.querySelectorAll('[aria-label="What autofill did"] li');
    expect(steps.length).toBeGreaterThan(5);
    expect([...steps].at(-1)!.textContent).toBe("Every entry is filled.");
    click(button("Hide steps"));
    expect(page.querySelector('[aria-label="What autofill did"]')).toBeNull();
    // A replay is steps too, and waits to be asked for each.
    click(button("Replay"));
    expect(button("Play")).toBeDefined();
    click(button("Next step"));
    expect(spoken()).toMatch(/ is next, with /);
  });
});
