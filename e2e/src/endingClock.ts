import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export async function midway(
  page: Page,
  finish: () => Promise<void>,
  ms: number,
) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1000);
  await finish();
  const room = page.getByTestId("endgame");
  await expect
    .poll(
      async () => {
        await page.clock.fastForward(100);
        return page.locator("[data-testid=endgame][data-ending]").count();
      },
      { intervals: [50] },
    )
    .toBe(1);
  await page.clock.fastForward(ms);
  await expect(room).toHaveAttribute("data-handover", "solve");
}

export async function skipped(page: Page) {
  const room = page.getByTestId("endgame");
  await expect(room).not.toHaveAttribute("data-ending");
  for (let elapsed = 0; elapsed < 1000; elapsed += 100) {
    await page.clock.fastForward(100);
    if ((await room.getAttribute("data-handover")) === "done") break;
  }
  await expect(room).toHaveAttribute("data-handover", "done");
  await page.clock.resume();
}
