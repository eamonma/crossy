// A maker's picture on the board: what is drawn, in which order, what lets it through, and that whatever
// goes wrong with one leaves the plain grid.
//
// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { ArtLayer } from "@crossy/protocol";
import type { BoardLayer, DrawnLayer } from "@crossy/protocol/boards";
import { computeLayout } from "../domain/layout";
import type { Puzzle } from "../domain/types";
import { CrosswordGrid } from "../ui/CrosswordGrid";
import type { PresenceEntry } from "../ui/CrosswordGrid";
import { MePanel } from "../ui/GameToolbar";
import { BoardArtProvider } from "./BoardArt";
import { recordCanvases } from "./drawn/canvas.test-util";
import { PLAIN_GRID_KEY, setPlainGrid } from "./plainGrid";

const [cols, rows, blocks] = [4, 3, new Set([3, 8])];
const layout = computeLayout(cols, rows, blocks);
const layer = (over: Partial<ArtLayer> = {}): ArtLayer => ({
  picture: "a1".repeat(32),
  alt: "Pipes across a brick wall",
  frame: { x: -0.5, y: -0.25, w: 5, h: 3.5 },
  ...over,
});
const puzzleWith = (art?: readonly BoardLayer[]): Puzzle => ({
  cols,
  rows,
  blocks,
  numbers: layout.numbers,
  acrossClues: layout.acrossClues,
  downClues: layout.downClues,
  circles: new Set(),
  wrong: new Set([9]),
  ...(art !== undefined && { art }),
});
const friend: PresenceEntry = {
  userId: "ana",
  initial: "A",
  avatarUrl: null,
  color: "#16C2A5",
  ink: "#000000",
  direction: "across",
};
const noop = (): void => {};

let root: Root;
let host: HTMLElement;
let decode: () => Promise<void>;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  setPlainGrid(false);
  decode = () => Promise.resolve();
  let made = 0;
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      naturalWidth = 1;
      naturalHeight = 1;
      decode = () => decode();
    },
  );
  URL.createObjectURL = () => `blob:picture-${(made += 1)}`;
  URL.revokeObjectURL = vi.fn();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const png = () =>
  new Response(new Blob([new Uint8Array([1])], { type: "image/png" }));
async function draw(
  puzzle: Puzzle,
  read = vi.fn((hash: string) => {
    void hash;
    return Promise.resolve(png());
  }),
) {
  await act(async () => {
    root.render(
      <BoardArtProvider puzzle={puzzle} read={read}>
        <CrosswordGrid
          puzzle={puzzle}
          // On 0, in the word 0 to 2. Ana is on 5, 9 is marked wrong, 3 and 8 are black.
          selection={{ cell: 0, direction: "across" }}
          fills={new Map([[4, "Q"]])}
          presence={new Map([[5, [friend]]])}
          flashes={new Map()}
          onCellClick={noop}
          onFlashEnd={noop}
        />
      </BoardArtProvider>,
    );
    await new Promise((done) => setTimeout(done));
  });
  return read;
}
const pictures = () => [...host.querySelectorAll("[data-art-under] image")];
const square = (cell: number) => host.querySelector(`g[data-cell="${cell}"]`)!;
const paintOf = (cell: number) =>
  (square(cell).querySelector(".cell-ground") as SVGElement).style.fill;

describe("a picture on the board", () => {
  it("lies where its frame says, in squares, past the grid's edge too", async () => {
    const read = await draw(puzzleWith([layer()]));
    expect(read.mock.calls).toEqual([["a1".repeat(32)]]);
    expect(pictures()).toHaveLength(1);
    const at = pictures()[0]!;
    expect(
      ["href", "x", "y", "width", "height"].map((name) =>
        at.getAttribute(name),
      ),
    ).toEqual(["blob:picture-1", "-18", "-9", "180", "126"]);
    expect(host.querySelector("svg")!.style.overflow).toBe("visible");
  });

  it("lies over the bare squares, under a veil, and under every square's own marks", async () => {
    await draw(puzzleWith([layer()]));
    const svg = host.querySelector("svg.board")!;
    const under = svg.querySelector("[data-art-under]")!;
    const order = [...under.children].map((one) =>
      one.tagName === "image" ? "picture" : one.getAttribute("fill"),
    );
    expect(order).toEqual([
      "var(--cell-default)",
      "var(--cell-block)",
      "picture",
      "var(--cell-default)",
    ]);
    // The veil is over the ten open squares alone.
    const veil = under.querySelector("[data-art-veil]")!;
    expect(veil.getAttribute("d")!.match(/M/g)).toHaveLength(10);
    expect(
      under.compareDocumentPosition(square(0)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(under.getAttribute("pointer-events")).toBe("none");
  });

  it("shows through bare squares and black ones, and through nothing that says something", async () => {
    await draw(puzzleWith([layer()]));
    for (const bare of [3, 4, 6, 7, 8, 10, 11])
      expect(paintOf(bare), `square ${bare}`).toBe("transparent");
    // Your square, your word and a wrong square keep their own paint, and a friend's their colour.
    for (const said of [0, 1, 2, 9]) expect(paintOf(said)).toBe("");
    expect(paintOf(5)).toContain("#16C2A5");
    // Letters and numbers on the picture stand on a rim of the square's colour. Black squares have none.
    expect(square(4).hasAttribute("data-over-art")).toBe(true);
    for (const none of [0, 5, 9, 3])
      expect(square(none).hasAttribute("data-over-art")).toBe(false);
  });

  it("leaves a board without one byte for byte what it was", async () => {
    await draw(puzzleWith());
    const without = host.innerHTML;
    expect(without).not.toMatch(/art|transparent|<desc/);
  });
});

describe("a picture that does not come", () => {
  const plain = async (
    puzzle: Puzzle,
    read?: Parameters<typeof draw>[1],
  ): Promise<void> => {
    await draw(puzzle, read);
    expect(pictures()).toEqual([]);
    expect(host.querySelector("[data-art-under]")).toBeNull();
    expect(paintOf(4)).toBe("");
  };

  it("leaves the plain grid: not found, no network, or not a picture after all", async () => {
    const answer = (it: () => Promise<Response>) => vi.fn(it);
    await plain(
      puzzleWith([layer()]),
      answer(() => Promise.resolve(new Response(null, { status: 404 }))),
    );
    await plain(
      puzzleWith([layer({ picture: "b2".repeat(32) })]),
      answer(() => Promise.reject(new TypeError("offline"))),
    );
    decode = () => Promise.reject(new Error("broken"));
    await plain(puzzleWith([layer({ picture: "c3".repeat(32) })]));
  });

  it("one of two leaves the other", async () => {
    await draw(
      puzzleWith([layer(), layer({ picture: "b2".repeat(32) })]),
      vi.fn((hash) =>
        Promise.resolve(
          hash.startsWith("a1") ? new Response(null, { status: 500 }) : png(),
        ),
      ),
    );
    expect(pictures()).toHaveLength(1);
  });

  it("a layer this page cannot draw is passed over and never asked for", async () => {
    const strange = [
      { alt: null, frame: layer().frame, kit: "stars" },
      layer({ picture: "../../me" }),
      { ...layer(), frame: { x: 0, y: 0, w: "9" } },
    ] as unknown as ArtLayer[];
    const read = await draw(puzzleWith(strange));
    expect(read).not.toHaveBeenCalled();
    expect(host.querySelector("desc")).toBeNull();
  });
});

describe("Plain grid", () => {
  it("takes the picture off this screen and asks for none, and puts it back", async () => {
    const puzzle = puzzleWith([layer()]);
    const read = await draw(puzzle);
    await act(async () => setPlainGrid(true));
    expect(pictures()).toEqual([]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:picture-1");
    expect(window.localStorage.getItem(PLAIN_GRID_KEY)).toBe("1");
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => {
      setPlainGrid(false);
      await new Promise((done) => setTimeout(done));
    });
    expect(pictures()).toHaveLength(1);
  });

  it("is in your panel where the board has a picture, for somebody who watches too, and nowhere else", () => {
    const panel = (props: { pictured?: boolean; spectator: boolean }) =>
      renderToStaticMarkup(
        <MePanel
          self={{ userId: "me", name: "Max", color: "#16C2A5" } as never}
          isDark={false}
          {...props}
        />,
      );
    for (const spectator of [false, true]) {
      expect(panel({ spectator, pictured: true })).toContain(
        Copy.solve.plainGrid,
      );
      expect(panel({ spectator })).not.toContain(Copy.solve.plainGrid);
    }
  });
});

describe("a screen reader", () => {
  const said = () => {
    const svg = host.querySelector("svg.board")!;
    const id = svg.getAttribute("aria-describedby");
    return id === null ? null : document.getElementById(id)?.textContent;
  };

  it("hears the maker's words, or that there are none, with Plain grid on too", async () => {
    await draw(puzzleWith([layer()]));
    expect(said()).toBe("Pipes across a brick wall");
    await act(async () => setPlainGrid(true));
    expect(said()).toBe("Pipes across a brick wall");
    await draw(puzzleWith([layer({ alt: null })]));
    expect(said()).toBe(Copy.solve.grid.picture);
    await draw(puzzleWith());
    expect(said()).toBeNull();
  });
});

describe("a drawing on the board (PROTOCOL.md section 12, 'A strip of boards')", () => {
  const river: DrawnLayer = {
    drawing: {
      box: [0, 0, 400, 300],
      paths: ["M300 0 L400 0 L400 100 L300 100 Z"],
      marks: [{ path: 0 }],
    },
    colors: { day: ["#14657a"], night: ["#0f4b60"] },
    alt: "A river in the black squares",
    frame: { x: 0, y: 0, w: 4, h: 3 },
  };
  const sheet = () => host.querySelector("canvas[data-drawn]");
  afterEach(() => vi.restoreAllMocks());

  it("is there from the board's first moment, under all of it, with nothing fetched", async () => {
    const done = recordCanvases();
    const read = await draw(puzzleWith([river]));
    expect(read).not.toHaveBeenCalled();
    expect(sheet()!.nextElementSibling).toBe(host.querySelector("svg.board"));
    expect(host.querySelector("[data-art-under]")).toBeNull();
    expect(
      done.filter(({ on }) => on === sheet()).map((one) => one.with),
    ).toContain("#14657a");
    // What says where people are covers it, as it covers a picture.
    expect([paintOf(3), paintOf(4)]).toEqual(["transparent", "transparent"]);
    expect([0, 5, 9].map(paintOf)).not.toContain("transparent");
    expect(host.querySelector("desc")!.textContent).toBe(river.alt);
  });

  it("is never painted for a letter", async () => {
    const done = recordCanvases();
    const puzzle = puzzleWith([river]);
    await draw(puzzle);
    const before = done.length;
    expect(before).toBeGreaterThan(0);
    for (const letter of ["A", "B", "C"])
      await act(async () =>
        root.render(
          <BoardArtProvider puzzle={puzzle} read={() => Promise.resolve(png())}>
            <CrosswordGrid
              puzzle={puzzle}
              selection={{ cell: 1, direction: "down" }}
              fills={new Map([[0, letter]])}
              presence={new Map()}
              flashes={new Map()}
              onCellClick={noop}
              onFlashEnd={noop}
            />
          </BoardArtProvider>,
        ),
      );
    expect(host.querySelector(".cell-letter")!.textContent).toBe("C");
    expect(done).toHaveLength(before);
  });

  it("keeps its place among pictures, which are drawn with it once they have come", async () => {
    const done = recordCanvases();
    await draw(
      puzzleWith([river, layer({ frame: { x: 0, y: 0, w: 4, h: 3 } })]),
    );
    const last = done
      .filter(({ on }) => on === sheet())
      .map(({ what }) => what)
      .filter((what) => what !== "fillRect");
    expect(last.slice(-2)).toEqual(["fill", "drawImage"]);
    expect(pictures()).toHaveLength(0);
  });

  it("Plain grid takes it off, and a layer that cannot be read was never there", async () => {
    recordCanvases();
    await draw(puzzleWith([river]));
    act(() => setPlainGrid(true));
    expect(sheet()).toBeNull();
    expect(paintOf(3)).not.toBe("transparent");
    act(() => setPlainGrid(false));
    expect(sheet()).not.toBeNull();
    await draw(
      puzzleWith([{ ...river, colors: { day: ["teal"], night: [] } }]),
    );
    expect(sheet()).toBeNull();
  });
});
