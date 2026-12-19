// The phone keys. Their geometry: every letter's cap the same width, row to row, as a phone's
// own keyboard draws them; A and L reach to the row's ends, so the half key of space beside them
// is theirs to the touch; pencil and delete take a key and a half each. Each key's hit area is the
// whole of its cell, at least 44 px tall, so a touch between two caps lands on one. And their
// press: a key types on the touch's first contact, with no wait for the lift, and its cap shows
// the press at once; a click with no touch before it (a keyboard, assistive tech) types too.
// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { DELETE_HOLD_MS, DELETE_REPEAT_MS, Keyboard } from "./Keyboard";
import { KEY_COLUMNS, KEY_GAP_PX, KEY_HIT_PX, keyRows } from "./keyboardLayout";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("the keys' geometry", () => {
  for (const pencil of [true, false]) {
    it(`every row spans the same ${KEY_COLUMNS} half keys (pencil ${pencil ? "shown" : "absent"})`, () => {
      for (const row of keyRows(pencil))
        expect(row.reduce((sum, k) => sum + k.span, 0)).toBe(KEY_COLUMNS);
    });
  }

  it("every letter's cap is one key wide; A and L reach the row's ends", () => {
    const letters = keyRows(true)
      .flat()
      .filter((k) => k.kind === "letter");
    expect(letters.map((k) => k.key).join("")).toBe(
      "QWERTYUIOPASDFGHJKLZXCVBNM",
    );
    for (const k of letters) {
      expect(k.cap, k.key).toBe(2);
      const flanking = k.key === "A" || k.key === "L";
      expect(k.span, k.key).toBe(flanking ? 3 : 2);
      expect(k.flank, k.key).toBe(
        k.key === "A" ? "start" : k.key === "L" ? "end" : undefined,
      );
    }
  });

  it("pencil leads the bottom row and delete ends it, each a key and a half", () => {
    const bottom = keyRows(true)[2]!;
    expect(bottom[0]).toMatchObject({ kind: "pencil", span: 3, cap: 3 });
    expect(bottom.at(-1)).toMatchObject({ kind: "delete", span: 3, cap: 3 });
    // Without pencil, its slot stays, empty, so Z to M stand where they always do.
    const bare = keyRows(false)[2]!;
    expect(bare[0]).toMatchObject({ kind: "spacer", span: 3 });
  });

  it("a key's hit area is at least 44 px tall, and the sheet draws it, the board's room too", () => {
    expect(KEY_HIT_PX).toBeGreaterThanOrEqual(44);
    // The sheet holds the numbers the keys and the phone's board are laid out by (styles.css).
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    expect(css).toContain(`--key-hit: ${KEY_HIT_PX}px;`);
    expect(css).toContain(`--key-gap: ${KEY_GAP_PX}px;`);
    expect(css).toContain(`--key-columns: ${KEY_COLUMNS};`);
    expect(css).toMatch(/--keys-block:[^;]*3 \* var\(--key-hit\)/);
    const html = renderToStaticMarkup(<Keyboard onKey={() => {}} />);
    // Every key is a cell of the row's grid, its cap drawn inside it.
    expect(html.match(/data-cap/g)?.length).toBe(27);
    expect(html).toContain("grid-column:span 3");
  });
});

describe("the pencil key leads the bottom row (D33)", () => {
  it("sits before Z, as wide as backspace, a toggle labelled from copy", () => {
    const html = renderToStaticMarkup(
      <Keyboard onKey={() => {}} pencil={{ on: false, onToggle: () => {} }} />,
    );
    const pencilAt = html.indexOf(`aria-label="${Copy.solve.pencil.name}"`);
    expect(pencilAt).toBeGreaterThanOrEqual(0);
    expect(pencilAt).toBeLessThan(html.indexOf(">Z<"));
    expect(html).toContain('aria-pressed="false"');
  });

  it("wears graphite when on", () => {
    const html = renderToStaticMarkup(
      <Keyboard onKey={() => {}} pencil={{ on: true, onToggle: () => {} }} />,
    );
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("pencil-on");
  });

  it("without pencil the slot stays a quiet spacer", () => {
    const html = renderToStaticMarkup(<Keyboard onKey={() => {}} />);
    expect(html).not.toContain(Copy.solve.pencil.name);
    expect(html).toContain("data-spacer");
  });
});

describe("a key types on first contact", () => {
  let host: HTMLDivElement;
  let root: Root;

  function mount(onKey: (k: string) => void, disabled = false) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<Keyboard onKey={onKey} disabled={disabled} />));
  }

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const key = (name: string) =>
    Array.from(host.querySelectorAll("button")).find(
      (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
    )!;

  const pointer = (el: Element, type: string) =>
    act(() => {
      el.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
        }),
      );
    });

  it("types on pointerdown, before the lift, and the click after it types nothing more", () => {
    const onKey = vi.fn();
    mount(onKey);
    pointer(key("Q"), "pointerdown");
    expect(onKey).toHaveBeenCalledWith("Q");
    pointer(key("Q"), "pointerup");
    act(() => key("Q").click());
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it("a key held past a second still types once: the click after a slow lift types nothing more", () => {
    const onKey = vi.fn();
    mount(onKey);
    const now = vi.spyOn(performance, "now");
    try {
      now.mockReturnValue(1_000);
      pointer(key("Q"), "pointerdown");
      now.mockReturnValue(4_000);
      pointer(key("Q"), "pointerup");
      act(() => key("Q").click());
      expect(onKey).toHaveBeenCalledTimes(1);
    } finally {
      now.mockRestore();
    }
  });

  it("two thumbs overlapping type both keys, in the order they land", () => {
    const onKey = vi.fn();
    mount(onKey);
    pointer(key("C"), "pointerdown");
    pointer(key("A"), "pointerdown");
    pointer(key("C"), "pointerup");
    pointer(key("A"), "pointerup");
    expect(onKey.mock.calls.map((c) => c[0])).toEqual(["C", "A"]);
  });

  it("a click with no touch before it types once", () => {
    const onKey = vi.fn();
    mount(onKey);
    act(() => key(Copy.solve.keys.delete).click());
    expect(onKey).toHaveBeenCalledWith("Backspace");
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it("the cap shows the press at once and lets go on the lift", () => {
    mount(() => {});
    pointer(key("M"), "pointerdown");
    expect(key("M").hasAttribute("data-pressed")).toBe(true);
    pointer(key("M"), "pointerup");
    expect(key("M").hasAttribute("data-pressed")).toBe(false);
    pointer(key("M"), "pointerdown");
    pointer(key("M"), "pointercancel");
    expect(key("M").hasAttribute("data-pressed")).toBe(false);
  });

  it("types nothing while disabled", () => {
    const onKey = vi.fn();
    mount(onKey, true);
    pointer(key("Q"), "pointerdown");
    act(() => key("Q").click());
    expect(onKey).not.toHaveBeenCalled();
  });
});

// Delete held down repeats, as a phone's own does: one delete on contact, then, after a beat,
// a steady run until the lift, or until the word has nothing left to delete. Letters never repeat.
describe("delete held down repeats", () => {
  let host: HTMLDivElement;
  let root: Root;

  function mount(onKey: (k: string) => void, deleteRepeats?: () => boolean) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() =>
      root.render(
        deleteRepeats === undefined ? (
          <Keyboard onKey={onKey} />
        ) : (
          <Keyboard onKey={onKey} deleteRepeats={deleteRepeats} />
        ),
      ),
    );
  }

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const key = (name: string) =>
    Array.from(host.querySelectorAll("button")).find(
      (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
    )!;
  const del = () => key(Copy.solve.keys.delete);

  // React draws pointerleave from the pointerout a browser sends with it, toward where it went.
  const pointer = (el: Element, type: string) =>
    act(() => {
      el.dispatchEvent(
        new PointerEvent(type === "pointerleave" ? "pointerout" : type, {
          bubbles: true,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          relatedTarget: type === "pointerleave" ? document.body : null,
        }),
      );
    });
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it(`deletes once on contact, then every ${DELETE_REPEAT_MS} ms after ${DELETE_HOLD_MS} ms`, () => {
    expect(DELETE_HOLD_MS).toBeGreaterThanOrEqual(350);
    expect(DELETE_HOLD_MS).toBeLessThanOrEqual(450);
    expect(DELETE_REPEAT_MS).toBeGreaterThanOrEqual(70);
    expect(DELETE_REPEAT_MS).toBeLessThanOrEqual(90);
    vi.useFakeTimers();
    const onKey = vi.fn();
    mount(onKey);
    pointer(del(), "pointerdown");
    expect(onKey).toHaveBeenCalledTimes(1);
    wait(DELETE_HOLD_MS - 1);
    expect(onKey).toHaveBeenCalledTimes(1);
    wait(1);
    expect(onKey).toHaveBeenCalledTimes(2);
    wait(DELETE_REPEAT_MS * 3);
    expect(onKey).toHaveBeenCalledTimes(5);
    expect(onKey.mock.calls.every((c) => c[0] === "Backspace")).toBe(true);
    pointer(del(), "pointerup");
    wait(2_000);
    expect(onKey).toHaveBeenCalledTimes(5);
  });

  for (const end of ["pointerup", "pointercancel", "pointerleave"]) {
    it(`stops on ${end}`, () => {
      vi.useFakeTimers();
      const onKey = vi.fn();
      mount(onKey);
      pointer(del(), "pointerdown");
      wait(DELETE_HOLD_MS + DELETE_REPEAT_MS);
      const held = onKey.mock.calls.length;
      expect(held).toBe(3);
      pointer(del(), end);
      wait(2_000);
      expect(onKey).toHaveBeenCalledTimes(held);
    });
  }

  it("a short tap deletes exactly once, and its click deletes nothing more", () => {
    vi.useFakeTimers();
    const onKey = vi.fn();
    mount(onKey);
    pointer(del(), "pointerdown");
    wait(120);
    pointer(del(), "pointerup");
    act(() => del().click());
    wait(2_000);
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it("a long hold's click, after the lift, deletes nothing more", () => {
    vi.useFakeTimers();
    const onKey = vi.fn();
    mount(onKey);
    pointer(del(), "pointerdown");
    wait(DELETE_HOLD_MS + DELETE_REPEAT_MS * 2);
    pointer(del(), "pointerup");
    const held = onKey.mock.calls.length;
    act(() => del().click());
    expect(onKey).toHaveBeenCalledTimes(held);
  });

  it("a letter held down types once", () => {
    vi.useFakeTimers();
    const onKey = vi.fn();
    mount(onKey);
    pointer(key("Q"), "pointerdown");
    wait(2_000);
    pointer(key("Q"), "pointerup");
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it("stops when the word has nothing left to delete, asked before each repeat", () => {
    vi.useFakeTimers();
    const onKey = vi.fn();
    // Three letters left after the first delete: the hold clears them and stops.
    let left = 3;
    const repeats = vi.fn(() => left > 0);
    mount((k) => {
      onKey(k);
      left -= 1;
    }, repeats);
    pointer(del(), "pointerdown");
    wait(DELETE_HOLD_MS + DELETE_REPEAT_MS * 10);
    // The contact's delete, then two repeats; the third finds the word empty.
    expect(onKey).toHaveBeenCalledTimes(3);
    pointer(del(), "pointerup");
  });

  it("another key's touch stops the run", () => {
    vi.useFakeTimers();
    const onKey = vi.fn();
    mount(onKey);
    pointer(del(), "pointerdown");
    wait(DELETE_HOLD_MS);
    pointer(key("A"), "pointerdown");
    wait(1_000);
    expect(onKey.mock.calls.map((c) => c[0])).toEqual([
      "Backspace",
      "Backspace",
      "A",
    ]);
  });

  it("stops when the keys unmount mid-hold", () => {
    vi.useFakeTimers();
    const onKey = vi.fn();
    mount(onKey);
    pointer(del(), "pointerdown");
    act(() => root.unmount());
    root = createRoot(host);
    wait(2_000);
    expect(onKey).toHaveBeenCalledTimes(1);
  });
});
