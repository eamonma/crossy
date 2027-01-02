// @vitest-environment happy-dom
// Taking a puzzle out of the Studio, as a maker meets it: what each kind of file is said to be without, the
// file that is saved, and the pages with and without the answers. What is in each file is
// packages/studio-formats'.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { Copy } from "@crossy/copy/studio";
import { derive } from "@crossy/studio";
import { drawn } from "../contracts/fakes";
import type { StudioDocument } from "../contracts";
import { ExportDialog } from "./ExportDialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const words = Copy.studioFiles;
const clue = (id: string, t: string, s?: "i"[]) => ({
  id,
  parts: [s === undefined ? { t } : { t, s }],
  source: "maker" as const,
  accepted: true,
});
const PLAIN: StudioDocument = {
  ...drawn(["AB", "C#"], { title: "Small Hours" }),
  answers: {
    AB: { clues: [clue("c1", "Sailor")] },
    AC: { clues: [clue("c2", "Cooler")] },
  },
};
const RICH: StudioDocument = {
  ...PLAIN,
  notes: "Ask Bo",
  grid: {
    ...PLAIN.grid,
    squares: PLAIN.grid.squares.map((square, i) =>
      i === 0 && square.kind === "open" ? { ...square, shade: "gray" } : square,
    ),
  },
  answers: {
    ...PLAIN.answers,
    AB: { clues: [clue("c1", "Sailor", ["i"]), clue("c3", "Another go")] },
  },
};

let host: HTMLElement;
let root: Root;
let saved: { name: string; blob: Blob } | null;
let open: boolean;
beforeEach(() => {
  saved = null;
  vi.stubGlobal("CSS", { supports: () => false });
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { load: () => Promise.resolve([]) },
  });
  let blob: Blob | null = null;
  vi.spyOn(URL, "createObjectURL").mockImplementation((file) => {
    blob = file as Blob;
    return "blob:saved";
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved = { name: this.download, blob: blob! };
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function show(made: StudioDocument): Promise<void> {
  open = true;
  const draw = (): void =>
    root.render(
      <ExportDialog
        open={open}
        onOpenChange={(next) => {
          open = next;
          draw();
        }}
        puzzle={() => ({ document: made, view: derive(made) })}
      />,
    );
  await act(async () => draw());
}
const news = (): string =>
  document.querySelector("[data-news]")?.textContent ?? "";
const press = (name: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLElement>("button")]
      .find((one) => one.textContent === name)!
      .click(),
  );
const choose = (name: string) =>
  act(async () =>
    [...document.querySelectorAll("label")]
      .find((one) => one.textContent!.startsWith(name))!
      .querySelector("input")!
      .click(),
  );

describe("what each kind of file is said to be without", () => {
  it("is nothing at all for a plain puzzle, whatever the kind", async () => {
    await show(PLAIN);
    expect(news()).toBe("");
    for (const kind of ["ipuz", "pdf", "crossy"] as const) {
      await choose(words.export[kind].name);
      expect(news()).toBe("");
    }
  });

  it("is listed for a .puz file alone, and what is the maker's alone is said in words of its own", async () => {
    await show(RICH);
    const yours = words.yours.both({ count: 1 });
    expect(news()).toContain(words.lost.title);
    expect(
      [...document.querySelectorAll("[data-news] li")].map(
        (li) => li.textContent,
      ),
    ).toEqual([
      words.lost.shades({ count: 1 }),
      words.lost.styles({ count: 1 }),
    ]);
    expect(news()).toContain(yours);
    await choose(words.export.ipuz.name);
    expect(news()).toBe(yours);
    await choose(words.export.crossy.name);
    expect(news()).toBe("");
  });

  it("says that a grid is not finished, since other apps may not open one", async () => {
    await show(drawn(["AB", "C."]));
    expect(news()).toContain(words.unfinished.squares({ count: 1 }));
  });

  it("says that a grid with bars cannot be a .puz file, and offers none", async () => {
    const barred = drawn(["AB", "CD"]);
    barred.grid.squares[0] = {
      ...barred.grid.squares[0]!,
      barRight: true,
    } as never;
    await show(barred);
    expect(news()).toBe(words.lost.bars);
    const button = [...document.querySelectorAll("button")].find(
      (one) => one.textContent === words.export.puz.go,
    );
    expect(button!.disabled).toBe(true);
  });
});

describe("the file", () => {
  it.each(["puz", "ipuz", "crossy"] as const)(
    "%s is saved under the puzzle's title, and the dialog closes",
    async (kind) => {
      await show(PLAIN);
      await choose(words.export[kind].name);
      await press(words.export[kind].go);
      expect(saved!.name).toBe(`Small Hours.${kind}`);
      expect(saved!.blob.size).toBeGreaterThan(50);
      expect(open).toBe(false);
    },
  );
});

describe("the pages", () => {
  const sheets = () => [...document.querySelectorAll(".po-pages .pp-sheet")];
  const letters = (sheet: Element) =>
    [...sheet.querySelectorAll("[data-mark=letter]")].map(
      (one) => one.textContent,
    );

  it("are the puzzle with no letter in it, and the answers after it when they are asked for", async () => {
    await show(RICH);
    await choose(words.export.pdf.name);
    await press(words.export.pdf.go);
    expect(open).toBe(false);
    await waitFor(async () => {
      await act(async () => {});
      expect(sheets()).toHaveLength(1);
    });
    expect(letters(sheets()[0]!)).toEqual([]);
    expect(sheets()[0]!.textContent).toContain("Sailor");
    expect(document.body.textContent).not.toContain("Another go");
    await act(async () =>
      document.querySelector<HTMLElement>('[role="switch"]')!.click(),
    );
    await waitFor(async () => {
      await act(async () => {});
      expect(sheets()).toHaveLength(2);
    });
    expect(letters(sheets()[1]!).join("")).toBe("ABC");
    expect(sheets()[1]!.textContent).toContain("1AB");
  });
});
