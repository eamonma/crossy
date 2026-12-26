// @vitest-environment happy-dom
// A teammate's photo in the square they are on (PROTOCOL.md §4: the avatarUrl is opaque and
// nullable, and a null url or a load error is the colored initial). The photo paints over the
// initial, never instead of it, so the initial is the floor for every non-image case. A puck that
// carries a photo takes the count badge's footprint (center +29,+29, radius 7) and keeps a ring of
// the teammate's color, because color is identity (DESIGN.md: the people are the color).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CrosswordGrid } from "./CrosswordGrid";
import type { PresenceEntry } from "./CrosswordGrid";
import type { Puzzle } from "../domain/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const PUZZLE: Puzzle = {
  cols: 3,
  rows: 3,
  blocks: new Set([4]),
  numbers: new Map(),
  circles: new Set(),
  wrong: new Set(),
  acrossClues: [],
  downClues: [],
};

const GIF = Uint8Array.from(
  atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
  (c) => c.charCodeAt(0),
);

// Each test uses its own url: the failure memory and the resolved cache are session-lifetime.
let urlSeq = 0;
const freshUrl = () => `https://cdn.example.test/avatar-${++urlSeq}.png`;

const friend = (avatarUrl: string | null): PresenceEntry => ({
  userId: "p1",
  initial: "A",
  avatarUrl,
  color: "#16C2A5",
  ink: "var(--cell-block)",
  direction: "across",
});

let host: HTMLDivElement;
let root: Root;
const fetchMock = vi.fn<(input: string) => Promise<Response>>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function render(presence: Map<number, PresenceEntry[]>) {
  act(() =>
    root.render(
      <CrosswordGrid
        puzzle={PUZZLE}
        selection={{ cell: 0, direction: "across" }}
        fills={new Map()}
        presence={presence}
        flashes={new Map()}
        onCellClick={() => {}}
        onFlashEnd={() => {}}
      />,
    ),
  );
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

const okImage = () =>
  new Response(GIF, { status: 200, headers: { "Content-Type": "image/gif" } });

const photo = () => host.querySelector("svg.board image");
const initial = () =>
  [...host.querySelectorAll("svg.board text")].find(
    (t) => t.textContent === "A",
  );

describe("CrosswordGrid: a teammate's photo in their square (PROTOCOL.md §4)", () => {
  it("paints the photo over the colored initial, which stays underneath", async () => {
    fetchMock.mockResolvedValue(okImage());
    render(new Map([[8, [friend(freshUrl())]]]));
    await settle();

    const image = photo();
    expect(image).not.toBeNull();
    const label = initial();
    expect(label).toBeDefined();
    // Painted later in document order means painted on top.
    expect(
      label!.compareDocumentPosition(image!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("a null avatarUrl is the initial puck alone, with no fetch", async () => {
    render(new Map([[8, [friend(null)]]]));
    await settle();
    expect(photo()).toBeNull();
    expect(initial()).toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("an avatar that answers 404 (Gravatar d=404) leaves the initial", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    render(new Map([[8, [friend(freshUrl())]]]));
    await settle();
    expect(photo()).toBeNull();
    expect(initial()).toBeDefined();
  });

  it("an image that fails to load drops back to the initial", async () => {
    // A host that allows embedding but blocks fetch hands the url to the element directly.
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(new Map([[8, [friend(freshUrl())]]]));
    await settle();
    const image = photo();
    expect(image).not.toBeNull();

    act(() => {
      image!.dispatchEvent(new Event("error"));
    });
    expect(photo()).toBeNull();
    expect(initial()).toBeDefined();
  });

  it("follows the teammate to the next square with no refetch and no flash of the initial", async () => {
    fetchMock.mockImplementation(async () => okImage());
    const url = freshUrl();
    render(new Map([[8, [friend(url)]]]));
    await settle();
    expect(photo()).not.toBeNull();

    // The cursor moves; the very next commit already carries the photo.
    render(new Map([[7, [friend(url)]]]));
    expect(photo()).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("takes the count badge's footprint, ringed in the teammate's color", async () => {
    fetchMock.mockResolvedValue(okImage());
    render(new Map([[8, [friend(freshUrl())]]]));
    await settle();

    // Square 8 sits at (72, 72) in a 3-wide board of 36-unit modules.
    const ring = [...host.querySelectorAll("svg.board circle")].find(
      (c) => c.getAttribute("fill") === "#16C2A5",
    );
    expect(ring?.getAttribute("cx")).toBe(String(72 + 29));
    expect(ring?.getAttribute("cy")).toBe(String(72 + 29));
    expect(ring?.getAttribute("r")).toBe("7");

    // A 1-unit ring of their color; the photo fills the r6 inside it.
    const image = photo()!;
    expect(image.getAttribute("x")).toBe(String(72 + 29 - 6));
    expect(image.getAttribute("width")).toBe("12");
  });

  it("steps the letter 5 units left while the photo puck shows, 3 for the initial", async () => {
    fetchMock.mockResolvedValue(okImage());
    const letterX = () =>
      [...host.querySelectorAll("svg.board text")]
        .find((t) => t.textContent === "M")
        ?.getAttribute("x");
    const renderWith = (avatarUrl: string | null) =>
      act(() =>
        root.render(
          <CrosswordGrid
            puzzle={PUZZLE}
            selection={{ cell: 0, direction: "across" }}
            fills={new Map([[8, "M"]])}
            presence={new Map([[8, [friend(avatarUrl)]]])}
            flashes={new Map()}
            onCellClick={() => {}}
            onFlashEnd={() => {}}
          />,
        ),
      );

    renderWith(null);
    expect(letterX()).toBe(String(72 + 18 - 3));
    renderWith(freshUrl());
    await settle();
    expect(photo()).not.toBeNull();
    expect(letterX()).toBe(String(72 + 18 - 5));
  });

  it("a puck with no photo keeps the r5 initial at +30,+30", async () => {
    render(new Map([[8, [friend(null)]]]));
    await settle();
    const puck = [...host.querySelectorAll("svg.board circle")].find(
      (c) => c.getAttribute("fill") === "#16C2A5",
    );
    expect(puck?.getAttribute("cx")).toBe(String(72 + 30));
    expect(puck?.getAttribute("r")).toBe("5");
  });

  it("two grids on one page never share a photo clip id", async () => {
    fetchMock.mockImplementation(async () => okImage());
    const url = freshUrl();
    const second = document.createElement("div");
    document.body.append(second);
    const secondRoot = createRoot(second);
    render(new Map([[8, [friend(url)]]]));
    act(() =>
      secondRoot.render(
        <CrosswordGrid
          puzzle={PUZZLE}
          selection={null}
          fills={new Map()}
          presence={new Map([[8, [friend(url)]]])}
          flashes={new Map()}
          onCellClick={() => {}}
          onFlashEnd={() => {}}
        />,
      ),
    );
    await settle();
    const ids = [...document.querySelectorAll("svg.board clipPath")].map(
      (c) => c.id,
    );
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    act(() => secondRoot.unmount());
    second.remove();
  });
});
