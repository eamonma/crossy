// @vitest-environment happy-dom
import { act } from "react";
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { laterDialog, laterPanel } from "./later";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (Part: ComponentType) => act(async () => root.render(<Part />));

it("draws a panel once its file is here, and asks for the file once", async () => {
  const load = vi.fn(async () => () => <p>Clues</p>);
  const Panel = laterPanel(load);
  await show(Panel);
  expect(host.textContent).toBe("Clues");
  await act(async () => root.render(null));
  await show(Panel);
  expect(host.textContent).toBe("Clues");
  expect(load).toHaveBeenCalledTimes(1);
});

it("says so, with a way on, when the file does not come", async () => {
  await show(laterPanel(() => Promise.reject(new Error("gone"))));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(
    "Reload the page",
  );
  expect(host.querySelector("button")).not.toBeNull();
});

it("does not ask for a dialog's file until it is opened", async () => {
  const load = vi.fn(async () => ({ open }: { open: boolean }) => (
    <p>{open ? "Open" : "Closed"}</p>
  ));
  const Box = laterDialog(load);
  const draw = (open: boolean) =>
    act(async () => root.render(<Box open={open} onOpenChange={() => {}} />));
  await draw(false);
  expect(load).not.toHaveBeenCalled();
  await draw(true);
  expect(host.textContent).toBe("Open");
  await draw(false);
  expect(host.textContent).toBe("Closed");
});
