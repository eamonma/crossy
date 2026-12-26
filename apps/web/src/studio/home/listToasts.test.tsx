// @vitest-environment happy-dom
// What the list of puzzles says, on the website's own toasts: how long Undo is offered, what holds it
// there, and that none of it outlives the page.
import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/studio";
import { Toaster, dismissToasts } from "@/components/ui/sonner";
import { ThemeProvider } from "@/ui/useTheme";
import { STAYS_MS, useListToasts } from "./listToasts";
import type { ListToasts } from "./listToasts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let list: ListToasts;
const undo = vi.fn();

function Page() {
  list = useListToasts();
  return <button type="button">A puzzle</button>;
}
const show = (page: boolean) =>
  act(async () =>
    root.render(
      <StrictMode>
        <ThemeProvider>
          {page && <Page />}
          <Toaster />
        </ThemeProvider>
      </StrictMode>,
    ),
  );
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** A toast is told to go on the next frame, and is off the page once it has faded. */
const fade = async (): Promise<void> => {
  await pass(50);
  await pass(300);
};
const said = (): string[] =>
  [...host.querySelectorAll(".toast-card > span")].map(
    (each) => each.textContent ?? "",
  );
const pointer = (type: string) =>
  act(async () => {
    host
      .querySelector(".toast-card")!
      .dispatchEvent(new PointerEvent(type, { bubbles: true }));
  });

beforeEach(async () => {
  vi.useFakeTimers();
  undo.mockClear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await show(true);
});
afterEach(async () => {
  dismissToasts();
  await fade();
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

it("offers Undo for eight seconds, without taking the keyboard from the list", async () => {
  host.querySelector("button")!.focus();
  list.deleted("Pets was deleted.", undo);
  await pass(STAYS_MS - 100);
  expect(STAYS_MS).toBe(8000);
  expect(said()).toEqual(["Pets was deleted."]);
  expect(document.activeElement?.textContent).toBe("A puzzle");
  await pass(100);
  await fade();
  expect(said()).toEqual([]);
  expect(undo).not.toHaveBeenCalled();
});

it("undoes once, and the toast goes", async () => {
  list.deleted("Pets was deleted.", undo);
  await pass(50);
  const button = host.querySelector<HTMLElement>(".toast-action")!;
  expect(button.textContent).toBe(Copy.studio.actions.undo);
  await act(async () => button.click());
  await fade();
  expect(undo).toHaveBeenCalledOnce();
  expect(said()).toEqual([]);
});

it("is held while pointed at, then has its whole time again", async () => {
  list.deleted("Pets was deleted.", undo);
  await pass(STAYS_MS - 100);
  await pointer("pointerover");
  await pass(STAYS_MS * 3);
  expect(said()).toEqual(["Pets was deleted."]);
  await pointer("pointerout");
  await pass(STAYS_MS - 100);
  expect(said()).toEqual(["Pets was deleted."]);
  await pass(100);
  await fade();
  expect(said()).toEqual([]);
});

it("says the latest deletion only, with its whole time", async () => {
  const first = vi.fn();
  list.deleted("Pets was deleted.", first);
  await pass(STAYS_MS - 100);
  list.deleted("Birds was deleted.", undo);
  await pass(STAYS_MS - 100);
  expect(said()).toEqual(["Birds was deleted."]);
  await act(async () =>
    host.querySelector<HTMLElement>(".toast-action")!.click(),
  );
  expect(first).not.toHaveBeenCalled();
  expect(undo).toHaveBeenCalledOnce();
});

it("says a failure beside the Undo, and the failure goes by itself", async () => {
  list.deleted("Pets was deleted.", undo);
  await pass(STAYS_MS / 2);
  list.failed("Couldn’t do that.");
  await pass(50);
  expect(said().sort()).toEqual(["Couldn’t do that.", "Pets was deleted."]);
  await pass(STAYS_MS / 2);
  await fade();
  expect(said()).toEqual(["Couldn’t do that."]);
  await pass(STAYS_MS / 2);
  await fade();
  expect(said()).toEqual([]);
});

it("goes with the page, and says nothing that lands after", async () => {
  list.deleted("Pets was deleted.", undo);
  list.failed("Couldn’t do that.");
  await pass(50);
  expect(said()).toHaveLength(2);
  await show(false);
  await fade();
  expect(said()).toEqual([]);
  list.deleted("Birds was deleted.", undo);
  list.failed("Couldn’t do that.");
  await pass(50);
  expect(said()).toEqual([]);
  expect(undo).not.toHaveBeenCalled();
});
