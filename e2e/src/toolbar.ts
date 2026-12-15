// The room toolbar's row, measured: its parts left to right, for the checks that nothing in
// it overlaps (roomHeader.spec.ts on the lab, endgame.spec.ts on a real finished room).

import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { settle } from "./settle";

interface Part {
  readonly name: string;
  readonly left: number;
  readonly right: number;
  readonly clipped: boolean;
}

/** A room's toolbar: every part inside the viewport, left to right with no overlap, and the
 * time whole. */
export async function expectToolbarClear(
  page: Page,
  width: number,
): Promise<void> {
  // Measured once fonts are in and nothing is still moving (settle.ts).
  await settle(page);
  const parts = await page
    .locator("header")
    .first()
    .evaluate((h): Part[] => {
      const box = (name: string, el: Element | null): Part => {
        if (el === null) throw new Error(`no ${name} in the toolbar`);
        const r = el.getBoundingClientRect();
        return {
          name,
          left: r.left,
          right: r.right,
          clipped: el.scrollWidth > el.clientWidth + 0.5,
        };
      };
      // The bar's doors in reading order (GameToolbar, roomBar.ts barParts): back, the room's
      // name, the clock, the group, the phase slot (absent once ended), pencil (while solving), and you at the far
      // right.
      const parts = [
        box("back", h.querySelector("[data-part=back]")),
        box("title", h.querySelector("[data-part=room-name]")),
        box("time", h.querySelector("[data-part=time]")),
        box("people", h.querySelector("[data-part=presence]")),
      ];
      const phase = h.querySelector("[data-part=phase]");
      if (phase !== null) parts.push(box("phase", phase));
      // Pencil, beside you, only where someone can type (absent in a finished room).
      const pencil = h.querySelector("[data-part=pencil]");
      if (pencil !== null) parts.push(box("pencil", pencil));
      parts.push(box("you", h.querySelector("[data-part=self]")));
      return parts;
    });
  for (const p of parts) {
    expect(p.left, p.name).toBeGreaterThanOrEqual(0);
    expect(p.right, p.name).toBeLessThanOrEqual(width);
  }
  for (let i = 1; i < parts.length; i++) {
    const a = parts[i - 1]!;
    const b = parts[i]!;
    expect(b.left, `${a.name} overlaps ${b.name}`).toBeGreaterThanOrEqual(
      a.right - 0.5,
    );
  }
  // The time is never cut: it is the one number the row exists to show.
  expect(parts.find((p) => p.name === "time")?.clipped).toBe(false);
}
