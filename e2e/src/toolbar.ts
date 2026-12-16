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
      // Pencil, beside you, only where someone can type (absent in a finished room), and from
      // `sm` up (a phone's keys carry it).
      const pencil = h.querySelector("[data-part=pencil]");
      if (pencil !== null && pencil.getBoundingClientRect().width > 0)
        parts.push(box("pencil", pencil));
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

/** The room's name keeps at least its first word, whole, and room for the ellipsis after it when
 * more of the name is cut: a name is never truncated to nothing, or to a stub of its first word. */
export async function expectTitleKeepsFirstWord(page: Page): Promise<void> {
  await settle(page);
  const seen = await page
    .locator("header [data-part=room-name]")
    .first()
    .evaluate((button) => {
      // The first drawn text: skip anything hidden.
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      let node: Text | null = null;
      let start = 0;
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
        const parent = n.parentElement!;
        if (getComputedStyle(parent).visibility === "hidden") continue;
        const at = (n.textContent ?? "").search(/\S/);
        if (at === -1) continue;
        node = n as Text;
        start = at;
        break;
      }
      if (node === null) throw new Error("the room's name draws no text");
      const text = node.textContent ?? "";
      const rest = text.slice(start).search(/\s/);
      const end = rest === -1 ? text.length : start + rest;
      const word = text.slice(start, end);
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      const r = range.getBoundingClientRect();
      // The tightest box that clips it, from its own span up to the button.
      let left = -Infinity;
      let right = Infinity;
      for (
        let el: Element | null = node.parentElement;
        el !== null;
        el = el === button ? null : el.parentElement
      ) {
        const s = getComputedStyle(el);
        if (s.overflowX === "visible") continue;
        const b = el.getBoundingClientRect();
        left = Math.max(left, b.left + parseFloat(s.borderLeftWidth));
        right = Math.min(right, b.right - parseFloat(s.borderRightWidth));
      }
      // The whole name, read as one: the button's text with spacing collapsed.
      const name = (button.textContent ?? "").replace(/\s+/g, " ").trim();
      const canvas = document.createElement("canvas").getContext("2d")!;
      canvas.font = getComputedStyle(node.parentElement!).font;
      return {
        word,
        name,
        wordLeft: r.left,
        wordRight: r.right,
        clipLeft: left,
        clipRight: right,
        ellipsis: canvas.measureText(" …").width,
      };
    });
  expect(
    seen.wordLeft,
    `"${seen.word}" starts inside its box`,
  ).toBeGreaterThanOrEqual(seen.clipLeft - 0.5);
  expect(seen.wordRight, `"${seen.word}" is whole`).toBeLessThanOrEqual(
    seen.clipRight + 0.5,
  );
  // More name after the first word: the box leaves room to say so.
  if (seen.name.length > seen.word.length)
    expect(
      seen.clipRight - seen.wordRight,
      `room for the ellipsis after "${seen.word}"`,
    ).toBeGreaterThanOrEqual(seen.ellipsis - 1);
}
