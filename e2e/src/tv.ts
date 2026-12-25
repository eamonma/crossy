// The party TV: its pairing screen, and Show on a TV in a room.

import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { SmokeHarness } from "./harness";

export const tvRoot = (page: Page) => page.locator(".tv").first();
export const roomMenu = (page: Page) =>
  page.locator("[data-part=room-name]").first();

/** Open the TV's page and wait for the code it shows. */
export async function openTv(
  page: Page,
  harness: SmokeHarness,
): Promise<string> {
  await page.goto(
    `${harness.webUrl}/tv?api=${encodeURIComponent(harness.apiUrl)}`,
  );
  const groups = page.locator(".tv-code-group");
  await expect(groups).toHaveCount(2);
  await expect(tvRoot(page)).toHaveAttribute("data-tv-state", "showing");
  return (await groups.allTextContents()).join("");
}

export const codeEntry = (page: Page) =>
  page.getByRole("dialog", { name: "Show on a TV" });

/** Open Show on a TV from the room's door: the only way a room reaches a screen (PROTOCOL.md §12b). */
export async function openCodeEntry(page: Page): Promise<void> {
  await roomMenu(page).click();
  await page
    .locator("[data-part=show-on-tv]")
    .getByRole("button", { name: "Show on a TV" })
    .click();
  await expect(codeEntry(page)).toBeVisible();
  await expect(codeEntry(page).getByLabel("Code on the TV")).toBeFocused();
}

/** Show the room on the TV with this code: the sixth square sends, and the dialog closes itself. */
export async function showOnTv(page: Page, code: string): Promise<void> {
  await openCodeEntry(page);
  await codeEntry(page).getByLabel("Code on the TV").fill(code);
  await expect(codeEntry(page)).toBeHidden({ timeout: 15_000 });
}
