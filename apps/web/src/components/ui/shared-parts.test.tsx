// The parts a list and a choice are made of: what each one is to a screen reader and a keyboard, whatever
// it is drawn as.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChoiceCard } from "./choice-card";
import { ListRow, ListRowEnd, ListRowTag, ListRowText } from "./list-row";
import { SegmentedOption, SegmentedTrack } from "./segmented";
import { Tab, Tabs } from "./tabs";

const drawn = renderToStaticMarkup;

describe("ListRow", () => {
  it("is a button that sends no form, and says it is the chosen one", () => {
    const html = drawn(
      <ListRow aria-current>
        <ListRowTag>45A</ListRowTag>
        <ListRowText>Early bird</ListRowText>
        <ListRowEnd>9</ListRowEnd>
      </ListRow>,
    );
    expect(html).toMatch(/^<button[^>]* aria-current="true"/);
    expect(html).toContain('type="button"');
  });

  it("is a link, or a line, when that is what is in it", () => {
    const html = drawn(
      <ListRow asChild>
        <a href="/studio">Studio</a>
      </ListRow>,
    );
    expect(html).toMatch(/^<a [^>]*href="\/studio"/);
    expect(html).not.toContain("type=");
  });

  it("has a second line only when there is a note", () => {
    expect(drawn(<ListRowText>Dawn</ListRowText>)).not.toContain("block");
    expect(drawn(<ListRowText note="Optional">Dawn</ListRowText>)).toContain(
      ">Optional</span>",
    );
  });
});

describe("ChoiceCard", () => {
  it("is a radio button named by its words, and its picture is for the eye", () => {
    const html = drawn(
      <ChoiceCard name="size" picture={<svg />} says="15 × 15">
        Daily
      </ChoiceCard>,
    );
    expect(html).toMatch(/^<label/);
    expect(html).toContain('type="radio"');
    expect(html).toMatch(/<span aria-hidden="true"[^>]*><svg>/);
  });
});

describe("Tabs", () => {
  it("has one stop for the keyboard, which is the tab in front", () => {
    const html = drawn(
      <Tabs aria-label="Panels">
        <Tab selected>Fill</Tab>
        <Tab selected={false}>Clues</Tab>
      </Tabs>,
    );
    expect(html).toContain('role="tablist"');
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html.match(/aria-selected="true"[^>]*>Fill/)).not.toBeNull();
  });
});

describe("SegmentedOption", () => {
  it("takes its role from the choice it is in", () => {
    const html = drawn(
      <SegmentedTrack role="group">
        <SegmentedOption chosen aria-pressed>
          Easy
        </SegmentedOption>
      </SegmentedTrack>,
    );
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('role="radio"');
  });
});
