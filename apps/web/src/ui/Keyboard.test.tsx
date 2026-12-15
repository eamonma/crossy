// The phone keys' pencil key (D33), as static markup: it takes the empty slot before Z, opposite
// backspace and at its width, and says whether pencil is on.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Keyboard } from "./Keyboard";

/** The bottom row's markup, from Z's row start to its end. */
function bottomRow(html: string): string {
  const rows = html.split('<div class="flex gap-1.5 justify-center">');
  return rows[3] ?? "";
}

describe("the pencil key leads the bottom row (D33)", () => {
  it("sits before Z, as wide as backspace, a toggle labelled from copy", () => {
    const row = bottomRow(
      renderToStaticMarkup(
        <Keyboard
          onKey={() => {}}
          pencil={{ on: false, onToggle: () => {} }}
        />,
      ),
    );
    const pencilAt = row.indexOf(`aria-label="${Copy.solve.pencil.name}"`);
    expect(pencilAt).toBeGreaterThanOrEqual(0);
    expect(pencilAt).toBeLessThan(row.indexOf(">Z<"));
    expect(row).toContain('aria-pressed="false"');
    const start = row.lastIndexOf("<button", pencilAt);
    const pencilKey = row.slice(start, row.indexOf(">", pencilAt));
    expect(pencilKey).toContain("key-wide");
    // Backspace, its opposite, takes the same width.
    expect(row.match(/key-wide/g)?.length).toBe(2);
  });

  it("wears graphite when on", () => {
    const html = renderToStaticMarkup(
      <Keyboard onKey={() => {}} pencil={{ on: true, onToggle: () => {} }} />,
    );
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("pencil-on");
  });

  it("without pencil the slot stays the quiet spacer it was", () => {
    const row = bottomRow(renderToStaticMarkup(<Keyboard onKey={() => {}} />));
    expect(row).not.toContain(Copy.solve.pencil.name);
    expect(row).toContain('class="w-4 shrink-0"');
  });
});
