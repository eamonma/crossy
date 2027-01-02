// @vitest-environment happy-dom
// A file on its way into the Studio, as a maker meets it: what opens at once, what is said first, and why a
// file does not open. What is made of each file is packages/studio-formats'.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/studio";
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import { writeFile } from "@crossy/studio-formats";
import type { StudioDocument } from "../contracts";
import { drawing, drawn } from "../contracts/fakes";
import { useOpenFile } from "./useOpenFile";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const words = Copy.studioFiles.opening;
let host: HTMLElement;
let root: Root;
let opened: StudioDocument[];

function Page() {
  const { choose, boxes } = useOpenFile({
    newId: (() => {
      let n = 0;
      return () => `id${n++}`;
    })(),
    onOpen: async (document) => void opened.push(document),
  });
  return (
    <>
      <button onClick={choose}>Open</button>
      {boxes}
    </>
  );
}
beforeEach(async () => {
  opened = [];
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<Page />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

const IPUZ = {
  version: "http://ipuz.org/v2",
  kind: ["http://ipuz.org/crossword#1"],
  title: "Small Hours",
  author: "Ada Vale",
  dimensions: { width: 3, height: 1 },
  puzzle: [[1, 0, 0]],
  solution: [["C", "A", "T"]],
  clues: { Across: [[1, "Pet"]], Down: [] },
};
const ipuz = (over: object = {}): File =>
  new File([JSON.stringify({ ...IPUZ, ...over })], "small-hours.ipuz");
/** What a browser does with files that are chosen. */
async function give(...files: File[]): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(
    async () =>
      void input.dispatchEvent(new Event("change", { bubbles: true })),
  );
}
const until = (check: () => void): Promise<void> =>
  vi.waitFor(
    async () => {
      await act(async () => {});
      check();
    },
    { timeout: 10_000 },
  );
const box = (): string =>
  document.querySelector('[role="dialog"]')?.textContent ?? "";
const press = (name: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLElement>("button")]
      .find((one) => one.textContent === name)!
      .click(),
  );

describe("a file that comes in whole", () => {
  it.each(["puz", "ipuz", "crossy"] as const)(
    "%s opens at once, with nothing said",
    async (kind) => {
      const made = {
        ...drawn(["CAT"], { title: "Pets" }),
        answers: {
          CAT: {
            clues: [
              {
                id: "c",
                parts: [{ t: "Pet" }],
                source: "maker" as const,
                accepted: true,
              },
            ],
          },
        },
      };
      await give(new File([writeFile(made, kind).slice()], `pets.${kind}`));
      await until(() => expect(opened).toHaveLength(1));
      expect(box()).toBe("");
      expect(drawing(opened[0]!)).toEqual(["CAT"]);
    },
  );

  it("a rating that another program gave is kept, so nothing is said of the rating", async () => {
    await give(ipuz({ difficulty: "Hard" }));
    await until(() => expect(opened).toHaveLength(1));
    expect(opened[0]!.kept?.fields).toEqual({ difficulty: "Hard" });
  });
});

describe("a file that does not", () => {
  it("says what there is no place for before the puzzle opens, and whose the puzzle is", async () => {
    await give(ipuz({ puzzle: [[7, 0, 0]], clues: { Across: [[7, "Pet"]] } }));
    await until(() => expect(box()).toContain(words.lostTitle));
    expect(box()).toContain(words.title({ title: "Small Hours" }));
    expect(box()).toContain("3 × 1 · Ada Vale");
    expect(
      [...document.querySelectorAll("[data-news] li")].map(
        (li) => li.textContent,
      ),
    ).toEqual([words.lost.numbers]);
    expect(opened).toEqual([]);
    await press(words.go);
    expect(opened).toHaveLength(1);
  });

  it("says where a clue without an answer goes, and it is there", async () => {
    await give(ipuz({ solution: [["C", 0, "T"]] }));
    await until(() => expect(box()).toContain(words.notes({ count: 1 })));
    expect(document.querySelectorAll("[data-news] li")).toHaveLength(0);
    await press(words.go);
    expect(opened[0]!.notes).toBe(
      `${words.notesHead({ file: "small-hours.ipuz" })}\n1 Across: Pet`,
    );
  });

  it("can be left alone", async () => {
    await give(ipuz({ solution: [["C", 0, "T"]] }));
    await until(() => expect(box()).not.toBe(""));
    await press(Copy.studio.create.cancel);
    expect(box()).toBe("");
    expect(opened).toEqual([]);
  });
});

describe("a file that does not open", () => {
  const big = () => {
    const file = new File(["x"], "big.puz");
    Object.defineProperty(file, "size", { value: PUZZLE_FILE_MAX_BYTES + 1 });
    return file;
  };
  it.each([
    [() => new File(["%PDF-1.7"], "scan.pdf"), words.notAPuzzle],
    [() => ipuz({ solution: [[0, 0, 0]] }), words.noAnswers],
    [
      () => new File(['{"file":"crossy-studio-9"}'], "later.crossy"),
      words.newer,
    ],
    [
      () => ipuz({ dimensions: { width: 51, height: 1 } }),
      words.oversizeGrid({ size: 50 }),
    ],
    [
      big,
      "The file is too big to be a crossword. Choose the puzzle’s own file.",
    ],
  ])("says why, and leads to another (%#)", async (file, why) => {
    const made = file();
    await give(made);
    await until(() => expect(box()).toContain(why));
    expect(box()).toContain(words.cannot({ file: made.name }));
    const picked = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => {});
    await press(words.another);
    expect(picked).toHaveBeenCalledOnce();
    picked.mockRestore();
    expect(box()).toBe("");
    expect(opened).toEqual([]);
  });

  it("opens one at a time", async () => {
    await give(ipuz(), ipuz());
    await until(() => expect(box()).toContain(words.oneAtATime));
    expect(opened).toEqual([]);
  });
});
