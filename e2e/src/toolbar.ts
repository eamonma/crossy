// The room toolbar's row, measured: its parts left to right, for the checks that nothing in
// it overlaps (roomHeader.spec.ts on the lab, endgame.spec.ts on a real finished room).

import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

interface Part {
  readonly name: string;
  readonly left: number;
  readonly right: number;
  readonly clipped: boolean;
}

/** A finished room's toolbar: every part inside the viewport, left to right with no
 * overlap, and the time whole. */
export async function expectToolbarClear(
  page: Page,
  width: number,
): Promise<void> {
  const parts = await page
    .locator("header")
    .first()
    .evaluate((h): Part[] => {
      const buttons = h.querySelectorAll("button");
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
      return [
        box("back", buttons[0] ?? null),
        box("title", h.querySelectorAll("[data-slot=badge]")[0] ?? null),
        box("time", h.querySelector("[data-part=time]")),
        box("solved", h.querySelectorAll("[data-slot=badge]")[1] ?? null),
        box("people", h.querySelector("[data-part=presence]")),
        // A finished room has no room-actions control: the theme toggle, then Share.
        box("theme", buttons[buttons.length - 2] ?? null),
        box("share", buttons[buttons.length - 1] ?? null),
      ];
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
