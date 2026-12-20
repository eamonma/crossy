// The Marquee sets each credit at full size and never cuts a name short: who stands beside the
// title while the whole credit fits its line; else beneath it, together on one line while that
// fits; else one to a line. On a phone the lead's names once ended in an ellipsis.
import { describe, expect, it } from "vitest";
import { creditForm } from "./creditFit";

describe("how the Marquee sets one credit", () => {
  it("keeps who beside the title while the credit fits its line", () => {
    expect(creditForm(240, 120, 300)).toBe("beside");
    expect(creditForm(300, 120, 300)).toBe("beside");
  });

  it("puts who beneath the title, on one line, when the credit is a pixel too wide", () => {
    expect(creditForm(301, 120, 300)).toBe("beneath");
    expect(creditForm(420, 300, 300)).toBe("beneath");
  });

  it("stacks who one to a line when even their line is too wide: three long names on a phone", () => {
    expect(creditForm(640, 520, 300)).toBe("stacked");
    expect(creditForm(402, 301, 300)).toBe("stacked");
  });

  it("keeps who beside the title before the line is measured", () => {
    expect(creditForm(640, 520, 0)).toBe("beside");
  });
});
