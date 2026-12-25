// Asking Slop for a puzzle on the poster, as somebody does: the words, Next, the choices, then Make.

import type { Page } from "@playwright/test";

export const WORDS = "What should the puzzle be about?";
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });

export async function chooseFrom(
  page: Page,
  list: "Size" | "Difficulty" | "Who the puzzle is for",
  choice: string,
): Promise<void> {
  await button(page, new RegExp(`^${list}: `)).click();
  await page.getByRole("menuitemradio", { name: choice }).click();
}

/** A small, easy puzzle. The page is where a puzzle is asked for. */
export async function askOnPoster(
  page: Page,
  { words, keep = false }: { words: string; keep?: boolean },
): Promise<void> {
  await page.getByLabel(WORDS).fill(words);
  await button(page, "Next").click();
  await chooseFrom(page, "Size", "9 × 9");
  await chooseFrom(page, "Difficulty", "Easy");
  if (keep)
    await page
      .getByRole("switch", { name: "Show the prompt to friends" })
      .click();
  await button(page, "Make the puzzle").click();
}
