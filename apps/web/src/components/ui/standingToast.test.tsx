// @vitest-environment happy-dom
// A toast that something waits on: who is told that it is held, and that it has gone.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/ui/useTheme";
import { Toaster, dismissToast, toast } from "./sonner";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let atKeys: boolean;
const onHold = vi.fn();
const onAway = vi.fn();
const settle = (ms = 20) =>
  act(() => new Promise<void>((done) => setTimeout(done, ms)));

beforeEach(async () => {
  vi.clearAllMocks();
  atKeys = false;
  const real = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (
    this: Element,
    query: string,
  ) {
    return query === ":focus-visible" ? atKeys : real.call(this, query);
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <ThemeProvider>
        <Toaster />
      </ThemeProvider>,
    ),
  );
});
afterEach(async () => {
  dismissToast("left");
  await settle(250);
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});
const say = async (): Promise<HTMLElement> => {
  toast({
    id: "left",
    tone: "neutral",
    message: "You left.",
    duration: 5,
    action: { label: "Undo", onPress: () => {} },
    stands: { onHold, onAway },
  });
  await settle();
  return host.querySelector<HTMLElement>(".toast-card")!;
};
const over = (card: HTMLElement, type: string) =>
  act(() => {
    card.dispatchEvent(new PointerEvent(type, { bubbles: true }));
  });

it("puts focus on its action, and stands until its owner takes it down", async () => {
  await say();
  await settle(60);
  expect(document.activeElement?.textContent).toBe("Undo");
  // A mouse led focus there, which holds nothing.
  expect(onHold).not.toHaveBeenCalled();
  expect(onAway).not.toHaveBeenCalled();
  dismissToast("left");
  await settle();
  expect(onAway).toHaveBeenCalledOnce();
});

it("is held by the keyboard and by the pointer, until both have gone", async () => {
  atKeys = true;
  const card = await say();
  expect(onHold.mock.calls).toEqual([[true]]);
  over(card, "pointerover");
  act(() => (document.activeElement as HTMLElement).blur());
  expect(onHold.mock.calls).toEqual([[true]]);
  over(card, "pointerout");
  expect(onHold.mock.calls).toEqual([[true], [false]]);
});
