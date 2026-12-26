// @vitest-environment happy-dom
// A trackpad's pinch comes as a wheel with `ctrlKey`, and so does Control held with a scroll, which is how a
// browser makes its page larger. These hold the two apart, and that a pinch nobody asked for is the page's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listenForPinch } from "./pinch";

let root: HTMLElement;
let stop: () => void;
let takes = true;
const heard: (string | number)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  heard.length = 0;
  takes = true;
  root = document.createElement("div");
  root.innerHTML = "<p class=on></p><p class=off></p>";
  document.body.append(root);
  stop = listenForPinch(
    root,
    (at) => at instanceof Element && at.closest(".on") !== null,
    {
      takes: (smaller) => {
        heard.push(smaller ? "smaller?" : "larger?");
        return takes;
      },
      start: () => heard.push("start"),
      move: (scale) => heard.push(Number(scale.toFixed(3))),
      end: () => heard.push("end"),
    },
  );
});
afterEach(() => {
  stop();
  root.remove();
  vi.useRealTimers();
});

/** Whether the page kept it from the browser. */
function wheel(deltaY: number, ctrlKey = true, on = ".on"): boolean {
  const e = new Event("wheel", { bubbles: true, cancelable: true });
  Object.assign(e, { deltaY, ctrlKey });
  root.querySelector(on)!.dispatchEvent(e);
  return e.defaultPrevented;
}
const control = (type: "keydown" | "keyup") =>
  window.dispatchEvent(
    Object.assign(new Event(type), { key: "Control" }) as Event,
  );

describe("a pinch on a trackpad", () => {
  it("is one pinch until it goes quiet, smaller as the wheel goes down", () => {
    expect(wheel(5)).toBe(true);
    expect(wheel(5)).toBe(true);
    vi.advanceTimersByTime(200);
    expect(heard).toEqual(["smaller?", "start", 0.942, 0.887, "end"]);
    expect(wheel(-10)).toBe(true);
    expect(heard.slice(5)).toEqual(["larger?", "start", 1.127]);
  });

  it("is not a scroll, nor Control and a scroll, nor anywhere but over the board", () => {
    expect(wheel(5, false)).toBe(false);
    expect(wheel(5, true, ".off")).toBe(false);
    control("keydown");
    expect(wheel(100)).toBe(false);
    control("keyup");
    expect(heard).toEqual([]);
    expect(wheel(5)).toBe(true);
  });

  it("forgets a Control let go of on another page", () => {
    control("keydown");
    window.dispatchEvent(new Event("blur"));
    expect(wheel(5)).toBe(true);
  });

  it("is the page's own when nobody here wants it", () => {
    takes = false;
    expect(wheel(-5)).toBe(false);
    expect(heard).toEqual(["larger?"]);
  });
});

describe("two fingers on glass", () => {
  const touch = (type: string, ...at: [number, number][]): boolean => {
    const target = root.querySelector(".on")!;
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, {
      touches: at.map(([clientX, clientY]) => ({ clientX, clientY, target })),
    });
    target.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it("is a pinch from the first move, and over when one lifts", () => {
    touch("touchstart", [0, 0], [100, 0]);
    expect(heard).toEqual([]);
    expect(touch("touchmove", [10, 0], [100, 0])).toBe(true);
    expect(touch("touchmove", [30, 0], [80, 0])).toBe(true);
    touch("touchend", [30, 0]);
    expect(heard).toEqual(["smaller?", "start", 0.9, 0.5, "end"]);
  });

  it("is heard to its end though what was touched leaves the page", () => {
    touch("touchstart", [0, 0], [100, 0]);
    touch("touchmove", [10, 0], [100, 0]);
    const gone = root.querySelector(".on")!;
    gone.remove();
    const e = new Event("touchend", { bubbles: true });
    Object.assign(e, { touches: [] });
    gone.dispatchEvent(e);
    expect(heard.at(-1)).toBe("end");
  });

  it("leaves one finger, and a pinch nobody wants, to the page", () => {
    touch("touchstart", [0, 0]);
    expect(touch("touchmove", [9, 9])).toBe(false);
    takes = false;
    touch("touchstart", [0, 0], [100, 0]);
    expect(touch("touchmove", [0, 0], [130, 0])).toBe(false);
    expect(touch("touchmove", [0, 0], [60, 0])).toBe(false);
    expect(heard).toEqual(["larger?"]);
  });
});
