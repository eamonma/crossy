// @vitest-environment happy-dom
// What each shared layer paints, and that it paints only when its own slice is replaced: identity is
// the whole change test (design/studio/GRID.md section 5).
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GlyphDef } from "../corners";
import { GridHost } from "../GridHost";
import { PLACE } from "../corners";
import { createSource } from "../source";
import { numberGrid } from "@crossy/engine";
import type { Pattern } from "@crossy/engine";
import {
  Bars,
  Blocks,
  Circles,
  Corners,
  CursorSquare,
  EntryBand,
  Frame,
  Letters,
  Outline,
  Over,
  Paper,
  Rails,
  Rules,
  StreamLetters,
  Tint,
  Wash,
} from "./index";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** 0 1 2
 *  3 # 5
 *  6 7 8  */
const pattern: Pattern = { cols: 3, rows: 3, blocks: new Set([4]) };
const structure = numberGrid(pattern);
const inHost = (layers: ReactNode) => (
  <GridHost shape={pattern} label={null}>
    {layers}
  </GridHost>
);
/** A layer's own markup, without the host's. */
const paint = (layer: ReactNode) =>
  renderToStaticMarkup(inHost(layer))
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>$/, "");

describe("grounds", () => {
  it("paper is one rect, and leaves voids bare", () => {
    expect(paint(<Paper pattern={pattern} />)).toBe(
      '<rect width="108" height="108" fill="var(--cell-default)"></rect>',
    );
    const cut = { ...pattern, voids: new Set([0, 1, 2, 3, 5, 6, 7]) };
    // The black square and square 8 are the grid; the paper under both is painted.
    expect(paint(<Paper pattern={cut} />)).toBe(
      '<path d="M36 36h36v36h-36ZM72 72h36v36h-36Z" fill="var(--cell-default)"></path>',
    );
  });

  it("black squares and a tint are one path each, whatever their number", () => {
    expect(paint(<Blocks pattern={pattern} />)).toBe(
      '<path d="M36 36h36v36h-36Z" fill="var(--cell-block)"></path>',
    );
    expect(
      paint(<Tint squares={new Set([0, 8])} paint="var(--cell-xref)" />),
    ).toBe(
      '<path d="M0 0h36v36h-36ZM72 72h36v36h-36Z" fill="var(--cell-xref)"></path>',
    );
  });

  it("nothing to paint is no node", () => {
    expect(paint(<Tint squares={null} paint="red" />)).toBe("");
    expect(paint(<Tint squares={new Set()} paint="red" />)).toBe("");
    expect(paint(<Outline squares={null} paint="red" />)).toBe("");
    expect(paint(<Rails entries={[]} paint="red" />)).toBe("");
    expect(paint(<Bars pattern={pattern} />)).toBe("");
  });

  it("a wash is one path a paint", () => {
    const html = paint(
      <Wash
        paints={
          new Map([
            [0, "red"],
            [1, "blue"],
            [2, "red"],
          ])
        }
      />,
    );
    expect(html.match(/<path/g)).toHaveLength(2);
    expect(html).toContain(
      '<path d="M0 0h36v36h-36ZM72 0h36v36h-36Z" fill="red">',
    );
  });

  it("the cursor's entry is a band, and a square in no entry has none", () => {
    const band = (square: number, direction: "across" | "down") =>
      paint(
        <EntryBand
          structure={structure}
          square={square}
          direction={direction}
          paint="var(--cell-word)"
        />,
      );
    expect(band(1, "across")).toBe(
      '<rect x="0" y="0" width="108" height="36" fill="var(--cell-word)"></rect>',
    );
    expect(band(8, "down")).toBe(
      '<rect x="72" y="0" width="36" height="108" fill="var(--cell-word)"></rect>',
    );
    // Square 1 stands alone downward: a run of one is not an entry.
    expect(band(1, "down")).toBe("");
    expect(band(4, "across")).toBe("");
    expect(
      paint(<CursorSquare square={5} paint="var(--cell-current)" />),
    ).toContain('x="72" y="36"');
  });
});

describe("edges and rings", () => {
  it("bars are drawn heavier than the hairlines", () => {
    const barred: Pattern = { ...pattern, bars: new Map([[0, 1]]) };
    expect(paint(<Bars pattern={barred} />)).toContain('d="M36 0v36"');
    expect(paint(<Rules pattern={pattern} />)).toContain('stroke-width="0.6"');
  });

  it("circles stand under the letter, and a shaded one is filled", () => {
    const html = paint(
      <Circles squares={new Set([0])} shaded={new Set([0, 8])} />,
    );
    expect(html.match(/data-shaded/g)).toHaveLength(2);
    expect(html.match(/<circle/g)).toHaveLength(3);
  });

  it("the frame closes a full grid, and follows the edge of one with voids", () => {
    // board-frame is what turns gold when the board has the keyboard (styles.css).
    expect(paint(<Frame pattern={pattern} />)).toContain(
      '<rect class="board-frame" x="1" y="1" width="106" height="106"',
    );
    const cut = paint(<Frame pattern={{ ...pattern, voids: new Set([0]) }} />);
    expect(cut).toContain('<path class="board-frame"');
  });
});

describe("letters", () => {
  it("one letter, a rebus and a gray letter, on the type ladder", () => {
    const html = paint(
      <Letters
        letters={
          new Map([
            [0, "A"],
            [2, "HEART"],
            [8, "B"],
          ])
        }
        gray={new Set([8])}
      />,
    );
    expect(html.match(/<text/g)).toHaveLength(3);
    expect(html).toContain("HEA");
    expect(html.match(/var\(--letter-pencil\)/g)).toHaveLength(1);
  });

  it("a letter steps aside for the people corner, and no other", () => {
    const x = (narrow?: ReadonlySet<number>) =>
      /<text[^>]* x="([\d.]+)"/.exec(
        paint(<Letters letters={new Map([[0, "A"]])} narrow={narrow} />),
      )?.[1];
    expect(x()).toBe("18");
    expect(x(new Set([0]))).toBe("15");
  });

  it("letters that are not in the grid show over empty squares alone", () => {
    const html = paint(
      <Over
        letters={
          new Map([
            [0, "X"],
            [1, "Y"],
          ])
        }
        under={new Map([[0, "A"]])}
        paint="gray"
      />,
    );
    expect(html).toContain("Y");
    expect(html).not.toContain("X");
  });
});

/** Mount layers and count the nodes React or a stream touches while `change` runs. */
function live(layers: ReactNode) {
  const place = document.createElement("div");
  document.body.append(place);
  const root = createRoot(place);
  act(() => root.render(inHost(layers)));
  return {
    place,
    render: (next: ReactNode) => act(() => root.render(inHost(next))),
    end: () => {
      act(() => root.unmount());
      place.remove();
    },
  };
}

describe("StreamLetters: letters from a source, written without React", () => {
  it("writes only the squares that changed, and clears the ones that went", () => {
    const source = createSource<ReadonlyMap<number, string>>(
      new Map([
        [0, "A"],
        [1, "B"],
      ]),
    );
    const { place, end } = live(<StreamLetters source={source} paint="gray" />);
    const texts = () => [...place.querySelectorAll("text")];
    expect(texts().map((t) => t.textContent)).toEqual(["A", "B"]);
    const [first, second] = texts();
    const kept = first!.firstChild;

    source.set(
      new Map([
        [0, "A"],
        [1, "HEART"],
        [5, "C"],
      ]),
    );
    expect(texts().map((t) => t.textContent)).toEqual(["A", "HEART", "C"]);
    // The unchanged square kept its very node, and the changed one its element.
    expect(first!.firstChild).toBe(kept);
    expect(texts()[1]).toBe(second);
    expect(second!.querySelectorAll("tspan")).toHaveLength(2);

    source.set(new Map([[1, "D"]]));
    expect(texts().map((t) => t.textContent)).toEqual(["", "D", ""]);
    expect(second!.getAttribute("font-size")).toBe("24");
    end();
    // Unsubscribed: a late frame paints nothing and throws nothing.
    source.set(new Map([[0, "Z"]]));
  });
});

type Kind = "number" | "dot" | "count";
const glyphs: Record<Kind, GlyphDef<Kind>> = {
  number: {
    corner: "number",
    rank: 1,
    draw: (x, y, { text }) => (
      <text x={x + PLACE.number.x} y={y + PLACE.number.y}>
        {text}
      </text>
    ),
  },
  dot: { corner: "signal", rank: 2, draw: (x, y) => <circle cx={x} cy={y} /> },
  count: {
    corner: "signal",
    rank: 1,
    type: 8,
    draw: (x, y, { text }) => (
      <text x={x} y={y}>
        {text}
      </text>
    ),
  },
};

describe("Corners: the rule, drawn", () => {
  it("draws the winners from the board's own table", () => {
    const html = paint(
      <Corners
        claims={[
          { square: 0, kind: "number", text: "1" },
          { square: 0, kind: "count", text: "9" },
          { square: 0, kind: "dot" },
        ]}
        glyphs={glyphs}
      />,
    );
    expect(html).toContain(">1</text>");
    expect(html).toContain("<circle");
    expect(html).not.toContain(">9<");
  });
});
