// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  readPasted,
  readRuns,
  readSelection,
  writeRuns,
  writeSelection,
} from "./fieldDom";

const field = (html = ""): HTMLElement => {
  const element = document.body.appendChild(document.createElement("div"));
  element.innerHTML = html;
  return element;
};

describe("the clue field's page", () => {
  it("writes styled runs as elements and reads the same runs back", () => {
    const runs = [
      { t: "See " },
      { t: "Rocky", s: ["i" as const] },
      { t: " in H" },
      { t: "2", s: ["b" as const, "sub" as const] },
    ];
    const element = field();
    writeRuns(element, runs);
    expect(element.innerHTML).toBe("See <i>Rocky</i> in H<b><sub>2</sub></b>");
    expect(readRuns(element)).toEqual(runs);
  });

  it("reads what a browser may leave: spans, hard spaces, line breaks", () => {
    expect(readRuns(field("a<span>b</span> <em>c</em>"))).toEqual([
      { t: "ab " },
      { t: "c", s: ["i"] },
    ]);
    expect(readRuns(field("a<br>b"))).toEqual([{ t: "a b" }]);
    expect(readRuns(field("<br>"))).toEqual([]);
  });

  it("puts the selection back by character, across styles", () => {
    const element = field("See <i>Rocky</i> for one");
    writeSelection(element, 2, 7);
    expect(readSelection(element)).toEqual([2, 7]);
    writeSelection(element, 99, 99);
    expect(readSelection(element)).toEqual([17, 17]);
  });

  it("keeps italics from a paste and nothing else of its look", () => {
    expect(
      readPasted(
        "<style>p{color:red}</style><p>Star of <em>Jaws</em>\n and <b>more</b></p>",
        "",
      ),
    ).toEqual([{ t: "Star of " }, { t: "Jaws", s: ["i"] }, { t: " and more" }]);
    expect(readPasted("", "two\nlines")).toEqual([{ t: "two lines" }]);
  });
});
