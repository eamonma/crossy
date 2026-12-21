// A rebus in an HTML square (design/solve/REBUS.md R24): the TV's clue view, call line and word
// page and the endgame's word view break a rebus on the board's own ladder, at its rung's scale.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RebusText, rebusStyle } from "./RebusText";

describe("R24 small squares set a rebus on the ladder", () => {
  it("a single letter is just the letter, at the square's own size", () => {
    expect(renderToStaticMarkup(<RebusText value="A" />)).toBe("A");
    expect(rebusStyle("A")).toEqual({ "--rebus-scale": 1 });
  });

  it("five letters break onto two lines, smaller", () => {
    expect(renderToStaticMarkup(<RebusText value="HEART" />)).toBe(
      '<span class="rebus-lines"><span>HEA</span><span>RT</span></span>',
    );
    const scale = (rebusStyle("HEART") as Record<string, number>)[
      "--rebus-scale"
    ]!;
    expect(scale).toBeLessThan(0.5);
  });

  it("three letters stay on one line", () => {
    expect(renderToStaticMarkup(<RebusText value="TEN" />)).toBe(
      '<span class="rebus-lines"><span>TEN</span></span>',
    );
  });
});
