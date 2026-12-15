// The quiet dashed text link is a Button variant, so a labelled action that reads as a
// link is still one component. This pins its recipe: the muted dashed underline, and the
// Button chrome it has to shed (control height, side padding, the 1px border, nowrap, the
// press nudge) to sit in a line of text at the size of the text around it.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "./button";

function classesOf(html: string): string[] {
  const match = /class="([^"]*)"/.exec(html);
  return (match?.[1] ?? "").split(/\s+/);
}

describe("Button variant quietLink", () => {
  const html = renderToStaticMarkup(
    <Button variant="quietLink">Try again</Button>,
  );
  const classes = classesOf(html);

  it("renders a button marked with the variant", () => {
    expect(html).toMatch(/^<button[^>]*data-variant="quietLink"/);
    expect(html).toContain(">Try again</button>");
  });

  it("carries the quiet dashed link recipe", () => {
    for (const cls of [
      "text-caption",
      "font-medium",
      "text-text-muted",
      "underline",
      "decoration-dashed",
      "underline-offset-4",
      "hover:text-text",
    ]) {
      expect(classes, cls).toContain(cls);
    }
  });

  it("sheds the control chrome: no fixed height, padding, border, nowrap or press nudge", () => {
    for (const cls of [
      "h-auto",
      "px-0",
      "border-0",
      "whitespace-normal",
      "active:not-aria-[haspopup]:translate-y-0",
    ]) {
      expect(classes, cls).toContain(cls);
    }
    for (const cls of [
      "h-[1.75rem]",
      "px-2",
      "border",
      "whitespace-nowrap",
      "active:not-aria-[haspopup]:translate-y-px",
    ]) {
      expect(classes, cls).not.toContain(cls);
    }
  });

  it("lets a call site restate size, weight and colour", () => {
    const sized = classesOf(
      renderToStaticMarkup(
        <Button variant="quietLink" className="text-ui font-normal text-text">
          Join in
        </Button>,
      ),
    );
    expect(sized).toContain("text-ui");
    expect(sized).toContain("font-normal");
    expect(sized).toContain("text-text");
    expect(sized).not.toContain("text-caption");
    expect(sized).not.toContain("font-medium");
    expect(sized).not.toContain("text-text-muted");
  });
});
