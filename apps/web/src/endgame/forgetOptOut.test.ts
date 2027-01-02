// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { forgetOptOut } from "./forgetOptOut";

afterEach(() => vi.unstubAllGlobals());

it("takes the old answer out of the browser and leaves the rest", () => {
  window.localStorage.setItem("crossy:endgame-opt-out", "1");
  window.localStorage.setItem("crossy:theme", "dark");
  forgetOptOut();
  expect(window.localStorage.getItem("crossy:endgame-opt-out")).toBeNull();
  expect(window.localStorage.getItem("crossy:theme")).toBe("dark");
  window.localStorage.clear();
});

it("says nothing where the browser keeps nothing", () => {
  vi.stubGlobal("localStorage", {
    removeItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
  });
  expect(forgetOptOut).not.toThrow();
});
