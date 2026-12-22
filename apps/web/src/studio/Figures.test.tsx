import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Figures } from "./Figures";

const drawn = (text: string): string =>
  renderToStaticMarkup(<Figures>{text}</Figures>);

describe("a sentence with numbers in it", () => {
  it("sets tabular figures on the digits alone, not on the full stops beside them", () => {
    const n = (digits: string): string =>
      `<span class="tabular-nums">${digits}</span>`;
    expect(drawn("Skipping ahead. Step 28 of 53.")).toBe(
      `Skipping ahead. Step ${n("28")} of ${n("53")}.`,
    );
    expect(drawn("1,234 words")).toBe(`${n("1")},${n("234")} words`);
    expect(drawn("No words.")).toBe("No words.");
  });
});
