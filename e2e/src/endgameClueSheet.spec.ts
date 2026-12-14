// The finished room's clue sheet on a desk closes the way it opened: inside the column's frame,
// over a clear room. Its close once dropped the frame on the first closing render, so for the
// 200 ms exit the sheet became the phone's: it swept from the column to the full window width,
// fell from the foot, and a grey blurred scrim washed over the room. Sampled every frame of the
// close, since a settled page shows none of it. No backend: the built client's `?demo=endgame`
// lab, which draws the production room, served as static files. The endgame spec opens the
// same sheet in a real finished room.

import { chromium, expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { serveWeb } from "./harness";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await chromium.launch();
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

interface Sample {
  readonly state: string | null;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly scrim: string;
  readonly blur: string;
}

test("on a desk the clue sheet closes the way it opened: inside the column over a clear room, never the phone's full-width sheet and scrim", async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${web.url}/?demo=endgame&room=four`);
  const control = page.locator(".er-clues");
  await expect(control).toBeVisible();
  const column = await page
    .locator(".er-column")
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top };
    });

  await control.click();
  const sheet = page.getByRole("dialog", { name: "Clues" });
  await expect(sheet).toBeVisible();
  // Open and settled in the column.
  await expect
    .poll(() =>
      sheet.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.getAnimations().length === 0 ? Math.round(r.left) : null;
      }),
    )
    .toBe(Math.round(column.left));
  // Only the slide and the fade may animate: a change to the sheet's box or the overlay's
  // colour lands at once, never as a sweep.
  expect
    .soft(
      await page.evaluate(() =>
        ["sheet-content", "sheet-overlay"].map(
          (slot) =>
            getComputedStyle(document.querySelector(`[data-slot=${slot}]`)!)
              .transitionProperty,
        ),
      ),
    )
    .toEqual(["transform, opacity", "transform, opacity"]);

  // Every frame of the close, from the key to the sheet leaving the page.
  await page.evaluate(() => {
    const w = window as unknown as { __close: unknown[] };
    w.__close = [];
    const content = document.querySelector("[data-slot=sheet-content]")!;
    const overlay = document.querySelector("[data-slot=sheet-overlay]")!;
    const sample = (): void => {
      if (!content.isConnected) return;
      const r = content.getBoundingClientRect();
      const o = getComputedStyle(overlay);
      w.__close.push({
        state: content.getAttribute("data-state"),
        left: r.left,
        right: r.right,
        top: r.top,
        scrim: o.backgroundColor,
        blur: o.backdropFilter,
      });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const frames = (
    await page.evaluate(
      () => (window as unknown as { __close: Sample[] }).__close,
    )
  ).filter((f) => f.state === "closed");

  // A 200 ms exit is a dozen frames at 60 Hz; a handful is enough to see it.
  expect(frames.length).toBeGreaterThan(3);
  for (const [i, f] of frames.entries()) {
    expect(f.left, `frame ${i}`).toBeCloseTo(column.left, 0);
    expect(f.right, `frame ${i}`).toBeCloseTo(column.right, 0);
    expect(f.top, `frame ${i}`).toBeGreaterThanOrEqual(column.top - 0.5);
    expect(f.scrim, `frame ${i}`).toBe("rgba(0, 0, 0, 0)");
    expect(f.blur, `frame ${i}`).toBe("none");
  }
  await context.close();
});
