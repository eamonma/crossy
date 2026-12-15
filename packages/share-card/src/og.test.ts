// Unit tests for the unified 1200x630 OpenGraph preview template.
// Every static brand preview (home, iOS, invite) and the dynamic completion card share one
// 1200x630 Studio ground grid, safe area, Harfang wordmark outlines, and vendored brand typography.
import { describe, expect, it } from "vitest";
import { BRAND } from "./brand";
import { brandOgCardSvg, OG_FRAME, type BrandOgCardSpec } from "./og";

const SAMPLE_SPEC: BrandOgCardSpec = {
  plateDataUri: "data:image/png;base64,iVBORw0KGgo=",
  headlineLines: ["Bring a crossword", "and a few friends."],
};

describe("brandOgCardSvg (unified 1200x630 OG template)", () => {
  it("renders a 1200x630 SVG on Studio ground with the shared stage geometry and safe margins", () => {
    expect(OG_FRAME.width).toBe(1200);
    expect(OG_FRAME.height).toBe(630);
    expect(OG_FRAME.margin).toBe(60);
    expect(OG_FRAME.stageSize).toBe(510);
    expect(OG_FRAME.textX).toBe(626);

    const card = brandOgCardSvg(SAMPLE_SPEC);
    expect(card.width).toBe(1200);
    expect(card.height).toBe(630);
    expect(card.svg).toContain('viewBox="0 0 1200 630"');
    expect(card.svg).toContain(`fill="${BRAND.studio}"`);
  });

  it("sets the Crossy wordmark strictly as Harfang outlines, never as live text", () => {
    const { svg } = brandOgCardSvg(SAMPLE_SPEC);
    expect(svg).toContain("<path ");
    expect(svg).not.toMatch(/<text[^>]*>[^<]*Crossy[^<]*<\/text>/);
  });

  it("never uses Georgia or system serif stand-ins; uses vendored Newsreader / Schibsted Grotesk", () => {
    const { svg } = brandOgCardSvg({
      ...SAMPLE_SPEC,
      detailLines: ["In beta on TestFlight."],
    });
    expect(svg).not.toContain("Georgia");
    expect(svg).not.toContain("Times New Roman");
    expect(svg).toContain("Newsreader");
    expect(svg).toContain("Schibsted Grotesk");
  });

  it("embeds the caller's plate inside the clipped left stage", () => {
    const { svg } = brandOgCardSvg(SAMPLE_SPEC);
    expect(svg).toContain('href="data:image/png;base64,iVBORw0KGgo="');
    expect(svg).toContain('clip-path="url(#og-plate-clip)"');
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
  });

  it("escapes XML special characters in headline and detail lines", () => {
    const { svg } = brandOgCardSvg({
      plateDataUri: SAMPLE_SPEC.plateDataUri,
      headlineLines: [`Solve <together> & "win"`],
      detailLines: [`You're invited`],
    });
    expect(svg).not.toContain("<together>");
    expect(svg).toContain("&lt;together&gt; &amp; &quot;win&quot;");
  });

  it("a bleed card is the plate alone, edge to edge: no stage, no wordmark, no words", () => {
    const { svg, width, height } = brandOgCardSvg({
      plateDataUri: SAMPLE_SPEC.plateDataUri,
      headlineLines: [],
      bleed: true,
    });
    expect([width, height]).toEqual([1200, 630]);
    expect(svg).toContain(
      '<image href="data:image/png;base64,iVBORw0KGgo=" x="0" y="0" width="1200" height="630" preserveAspectRatio="xMidYMid slice"/>',
    );
    expect(svg).not.toContain("clip-path");
    expect(svg).not.toContain("<path ");
    expect(svg).not.toContain("<text");
  });

  it("a bleed card refuses words: the art carries none", () => {
    expect(() => brandOgCardSvg({ ...SAMPLE_SPEC, bleed: true })).toThrow(
      /bleed/,
    );
    expect(() =>
      brandOgCardSvg({
        plateDataUri: SAMPLE_SPEC.plateDataUri,
        headlineLines: [],
        detailLines: ["One line"],
        bleed: true,
      }),
    ).toThrow(/bleed/);
  });

  it("is pure and deterministic (byte-identical output for equal inputs)", () => {
    expect(brandOgCardSvg(SAMPLE_SPEC).svg).toBe(
      brandOgCardSvg(SAMPLE_SPEC).svg,
    );
  });
});
