// @vitest-environment happy-dom
import { afterEach, expect, test } from "vitest";
import { Fill } from "./Fill";
import { openPanel } from "./openPanel.test-util";
import type { OpenPanel } from "./openPanel.test-util";
import { ThemeEntries } from "./ThemeEntries";
import { WordList } from "./WordList";

let panel: OpenPanel;
afterEach(() => panel.close());

const box = () => document.querySelector<HTMLElement>('[role="dialog"]');

test.each([
  ["the Fill panel", Fill],
  ["the Word list", WordList],
  ["the Theme entries", ThemeEntries],
])(
  "one box holds every option, from %s, and each choice takes effect at once",
  async (_, Panel) => {
    panel = await openPanel(Panel);
    await panel.press("Autofill options");
    const radio = [...box()!.querySelectorAll<HTMLElement>('[role="radio"]')];
    await panel.act(() => radio.find((r) => r.textContent === "80")!.click());
    expect(panel.studio.read().document.autofill.minScore).toBe(80);
    await panel.act(() =>
      box()!.querySelector<HTMLElement>('[role="switch"]')!.click(),
    );
    const animation = box()!.querySelector("select")!;
    await panel.act(() => {
      animation.value = "none";
      animation.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(panel.services.preferences.read()).toMatchObject({
      crudeWords: true,
      autofillAnimation: "none",
    });
    await panel.press("Done");
    expect(box()).toBeNull();
  },
);
