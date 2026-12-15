// @vitest-environment happy-dom
// The shortcuts list keeps one rhythm, in the ⌘/ dialog and in Settings alike: every spacing step
// it uses is a whole step of the spacing scale (TOKENS.md: 1 to 9, 4px to 64px; 0 resets), every group and
// every row is spaced the same as its siblings, a row's keys sit level with its label's first line
// (the Reactions row has a second line, its link), and the keys of one chord sit closer than two
// chords do.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ShortcutList } from "./ShortcutList";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(<ShortcutList mac hrefFor={(section) => `#${section}`} />),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const SPACING =
  /^-?(?:[a-z]+:)*(?:gap-x|gap-y|space-x|space-y|gap|px|py|pt|pb|pl|pr|p|mx|my|mt|mb|ml|mr|m)-(.+)$/;

/** Every spacing utility on the list's elements, as written. */
function spacingSteps(): string[] {
  const steps: string[] = [];
  for (const el of host.querySelectorAll("*")) {
    for (const cls of el.classList) {
      const m = SPACING.exec(cls);
      if (m !== null) steps.push(cls);
    }
  }
  return steps;
}

describe("the shortcuts list's spacing", () => {
  it("uses only whole steps of the spacing scale", () => {
    const off = spacingSteps().filter((cls) => {
      const step = SPACING.exec(cls)![1]!;
      // 0 is a reset, not a step.
      return !/^[0-9]$/.test(step);
    });
    expect(off).toEqual([]);
  });

  it("spaces every group and every row the same as its siblings", () => {
    const groups = [...host.querySelectorAll("section")].map(
      (s) => s.className,
    );
    expect(new Set(groups).size).toBe(1);
    const lists = [...host.querySelectorAll("ul")].map((u) => u.className);
    expect(new Set(lists).size).toBe(1);
    const rows = [...host.querySelectorAll("li")].map((li) => li.className);
    expect(new Set(rows).size).toBe(1);
  });

  it("sets a row's keys level with its label's first line, not the middle of the row", () => {
    for (const li of host.querySelectorAll("li")) {
      expect(li.classList.contains("items-start"), li.textContent!).toBe(true);
    }
  });

  it("draws one chord's keys closer together than two chords", () => {
    const step = (el: Element) =>
      Number(
        [...el.classList]
          .find((c) => c.startsWith("gap-"))!
          .replace(/^gap-(x-)?/, ""),
      );
    const li = [...host.querySelectorAll("li")].find((l) =>
      l.textContent!.includes("Fill"),
    )!;
    const keys = li.lastElementChild!;
    const chord = keys.querySelector("span:not(.sr-only)")!;
    expect(step(chord)).toBeLessThan(step(keys));
  });
});
