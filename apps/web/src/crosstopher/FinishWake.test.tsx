// @vitest-environment happy-dom
// Crosstopher's layer stands on the board through the finish, which hands the solve's board over to the finished one.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThemeProvider } from "../ui/useTheme";
import FinishWake from "./FinishWake";

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers();
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A board on the page, `left` from its edge. */
function board(left: number): HTMLElement {
  const at = document.body.appendChild(document.createElement("div"));
  at.className = "board-fit";
  at.getBoundingClientRect = () =>
    at.isConnected ? new DOMRect(left, 0, 50, 50) : new DOMRect();
  return at;
}
const moveClock = (ms: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

it("follows one board without searching the page again, and goes on with the next when that one is gone", async () => {
  const solve = board(100);
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <ThemeProvider>
        <FinishWake
          wake={{ block: 1, gaze: [1, 0] }}
          cols={5}
          rows={5}
          onDone={() => {}}
        />
      </ThemeProvider>,
    ),
  );
  const layer = document.querySelector<HTMLElement>(
    "[data-testid=finish-wake]",
  )!;
  expect(layer.style.transform).toBe("translate(110px, 0px)");

  const search = vi.spyOn(document, "querySelectorAll");
  await moveClock(500);
  expect(search).not.toHaveBeenCalled();

  board(300);
  solve.remove();
  await moveClock(50);
  expect(layer.style.transform).toBe("translate(310px, 0px)");
  await act(async () => root.unmount());
});
