// @vitest-environment happy-dom
// Printing from a room, without a printer: what is put on the page when a browser says that it is about to
// print, which style, and the options before the Print button. How the pages look, and how many there are,
// is held in a real browser (e2e/src/printRoom.spec.ts).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { PuzzleFrom } from "@crossy/protocol";
import { show } from "../crews/crews.test-util";
import type { Screen } from "../crews/crews.test-util";
import { puzzleOfView } from "../domain/puzzleView";
import { roomCommands } from "../ui/roomCommands";
import { RoomPanel } from "../ui/GameToolbar";
import { sheetCount } from "./layOut";
import { PAPERS } from "./plan";
import type { Plan } from "./plan";
import { PrintOptions, paperNear } from "./PrintOptions";
import { pageByline } from "./PrintedPages";
import { RoomPrint } from "./RoomPrint";
import { STYLE_KEY } from "./styles";

const clue = (number: number, text: string) => ({ number, text });
const puzzle = puzzleOfView({
  rows: 3,
  cols: 3,
  blocks: [4],
  circles: [0],
  shadedCircles: [8],
  clues: {
    across: [clue(1, "Feline"), clue(3, "Canine")],
    down: [clue(1, "Chewed morsel"), clue(2, "Label")],
  },
});
const words = {
  title: "Small Hours",
  byline: "Ada Vale · The Synthetic Times",
  copyright: "© 2026 The Synthetic Times",
  link: null,
};
let screen: Screen | null = null;
const printed: string[] = [];
beforeEach(() => {
  // The page these tests run in says that it supports whatever it is asked.
  vi.stubGlobal("CSS", { supports: () => false });
  printed.length = 0;
  window.localStorage.clear();
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { load: () => Promise.resolve([]) },
  });
  // As a browser does: it says so, takes the page, and says when it is done.
  vi.stubGlobal("print", () => {
    window.dispatchEvent(new Event("beforeprint"));
    printed.push(document.querySelector(".print-root")?.outerHTML ?? "");
    window.dispatchEvent(new Event("afterprint"));
  });
});
afterEach(async () => {
  await screen?.close();
  screen = null;
  vi.unstubAllGlobals();
});
const root = (): HTMLElement => {
  const holder = document.createElement("div");
  holder.innerHTML = printed.at(-1)!;
  return holder;
};
const tiles = (): string =>
  root().querySelector("[data-mark=block]")!.getAttribute("rx") === null
    ? "everyday"
    : "little ink";

describe("the browser's own Print command", () => {
  it("prints every clue on the everyday page, for A4 and for Letter, and leaves nothing behind", async () => {
    window.localStorage.setItem(STYLE_KEY, "little-ink");
    screen = await show(<RoomPrint puzzle={puzzle} words={words} />);
    expect(document.querySelector(".print-root")).toBeNull();
    await act(async () => window.print());
    const papers = [...root().querySelectorAll(".print-paper")];
    expect(papers.map((one) => one.getAttribute("data-paper"))).toEqual([
      "a4",
      "letter",
    ]);
    for (const paper of papers) {
      expect(
        [...paper.querySelectorAll(".pp-clue")].map((one) => one.textContent),
      ).toEqual(["1Feline", "3Canine", "1Chewed morsel", "2Label"]);
      expect(paper.textContent).toContain("Ada Vale · The Synthetic Times");
      expect(paper.textContent).toContain("© 2026 The Synthetic Times");
      expect(paper.querySelectorAll("[data-mark=circle]")).toHaveLength(1);
      expect(paper.querySelectorAll("[data-mark=shade]")).toHaveLength(1);
      expect(paper.querySelector(".pp-code")).toBeNull();
    }
    expect(tiles()).toBe("everyday");
    expect(document.querySelector(".print-root")).toBeNull();
    expect(document.documentElement.dataset["printing"]).toBeUndefined();
  });
});

describe("where the browser keeps the edges of the paper for itself, as on an iPhone", () => {
  it("one page is made for what is left of either paper, and the options show the same page", async () => {
    vi.stubGlobal("CSS", {
      supports: (name: string) => name === "-webkit-touch-callout",
    });
    screen = await show(
      <>
        <RoomPrint puzzle={puzzle} words={words} />
        <PrintOptions
          puzzle={puzzle}
          words={words}
          open
          onOpenChange={() => {}}
          returnTo={() => null}
        />
      </>,
    );
    const shown = document.querySelector("[role=img] .pp-sheet")!;
    const copy = shown.cloneNode(true);
    await screen.press("Print 1 sheet");
    const pages = [...root().querySelectorAll(".print-paper")];
    expect(pages.map((one) => one.getAttribute("data-paper"))).toEqual([
      "inside",
    ]);
    expect(pages[0]!.firstElementChild!.isEqualNode(copy)).toBe(true);
    // A sheet is as wide as what is left, and no taller for its width than Letter leaves, the shorter paper.
    const { width, height } = PAPERS.inside;
    expect(height / width).toBeLessThan(230 / 187.3);
  });
});

describe("the print options", () => {
  const close = vi.fn();
  const options = (over: Partial<typeof words> = {}) => (
    <>
      <RoomPrint puzzle={puzzle} words={{ ...words, ...over }} />
      <PrintOptions
        puzzle={puzzle}
        words={{ ...words, ...over }}
        open
        onOpenChange={close}
        returnTo={() => null}
      />
    </>
  );
  const radio = (name: string): HTMLInputElement =>
    [...document.querySelectorAll<HTMLInputElement>("input[type=radio]")].find(
      (one) => one.closest("label")!.textContent!.startsWith(name),
    )!;
  const { style } = Copy.print;

  it("the button says how many sheets, prints the chosen style, and the style is kept on this browser", async () => {
    screen = await show(options());
    expect(radio(style.everyday.name).checked).toBe(true);
    expect(document.querySelectorAll("input[type=radio]")).toHaveLength(2);
    await act(async () => radio(style.littleInk.name).click());
    // The preview is what prints.
    const preview = document.querySelector("[role=img]")!;
    expect(preview.getAttribute("aria-label")).toBe(
      "Preview of the printed page",
    );
    const shown = preview.querySelector(".pp-sheet")!.cloneNode(true);
    await screen.press("Print 1 sheet");
    expect(tiles()).toBe("little ink");
    expect(
      root()
        .querySelector("[data-paper=letter] > .pp-sheet")!
        .isEqualNode(shown),
    ).toBe(true);
    expect(close).toHaveBeenCalledWith(false);
    // The browser's own command is the everyday page still.
    await act(async () => window.print());
    expect(tiles()).toBe("everyday");
    await screen.close();
    screen = await show(options());
    expect(radio(style.littleInk.name).checked).toBe(true);
  });

  it("says nothing of a number that is true of one paper only", () => {
    const of = (sheets: number, runs = false): Plan => ({
      paper: PAPERS.a4,
      pt: 10,
      sheets: Array.from({ length: sheets }, () => ({
        columns: [],
        header: null,
        grid: null,
        aside: null,
        copyright: null,
        runs,
      })),
    });
    expect(sheetCount([of(2), of(2)])).toBe(2);
    expect(sheetCount([of(3), of(4)])).toBeNull();
    // One clue longer than a sheet: only the browser knows where it breaks.
    expect(sheetCount([of(2, true), of(2, true)])).toBeNull();
  });

  it("the preview is on the paper the person is likely to have", () => {
    expect(paperNear(["en-US"])).toBe("letter");
    expect(paperNear(["en-CA", "fr-FR"])).toBe("letter");
    expect(paperNear(["en-GB", "en-US"])).toBe("a4");
    expect(paperNear(["de"])).toBe("a4");
    expect(paperNear(["", "not a language"])).toBe("a4");
  });
});

describe("who is offered Print", () => {
  const panel = (onPrint?: () => void) => (
    <RoomPanel
      title="Small Hours"
      author={null}
      status="ongoing"
      checkCount={0}
      timer={null}
      shareUrl={null}
      inviteCode={null}
      link={undefined}
      onPrint={onPrint}
    />
  );
  it("a room that offers none has no row for it, in the menu or among the commands", async () => {
    screen = await show(panel());
    expect(screen.text()).not.toContain(Copy.print.show);
    const commands = (print?: () => void) =>
      roomCommands({
        heading: "Small Hours",
        actions: null,
        hostHere: false,
        canEnd: false,
        link: null,
        inviteCode: null,
        canSystemShare: false,
        on: {
          confirmCheck: vi.fn(),
          proposeCheck: vi.fn(),
          endGame: vi.fn(),
          copy: vi.fn(),
          share: vi.fn(),
          print,
        },
      }).map((one) => one.id);
    expect(commands()).not.toContain("room.print");
    expect(commands(vi.fn())).toContain("room.print");
  });
  it("a press on the row opens the options", async () => {
    const onPrint = vi.fn();
    screen = await show(panel(onPrint));
    await screen.press(Copy.print.show);
    expect(onPrint).toHaveBeenCalledTimes(1);
  });

  it("the page names the maker and the publisher, as far as anybody said", () => {
    const from = (publisher: string | null): PuzzleFrom => ({
      kind: "publisher",
      publisher,
      addedByYou: true,
    });
    expect(pageByline("Ada Vale", from("The Synthetic Times"))).toBe(
      "Ada Vale · The Synthetic Times",
    );
    expect(pageByline(null, from("The Synthetic Times"))).toBe(
      "The Synthetic Times",
    );
    expect(pageByline("Ada Vale", null)).toBe("Ada Vale");
    expect(pageByline(null, from(null))).toBeNull();
  });
});
