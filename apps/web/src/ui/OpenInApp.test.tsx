// @vitest-environment happy-dom
// A press that hands a link to the app and gets no answer is explained. The app cannot do it: an older
// build opens, does not know the link, and says nothing.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Copy } from "@crossy/copy/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenInApp } from "./OpenInApp";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let seen: DocumentVisibilityState;
beforeEach(async () => {
  vi.useFakeTimers();
  seen = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => seen);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<OpenInApp href="crossy://crew/t" />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const link = () => document.querySelector("a")!;
const said = () => document.querySelector('[role="status"]')?.textContent;
const press = () =>
  act(async () => {
    // Nothing here to follow it.
    link().addEventListener("click", (e) => e.preventDefault(), { once: true });
    link().click();
  });
const wait = () => act(async () => vi.advanceTimersByTime(3_000));

describe("Open Crossy", () => {
  it("is the link alone until it is pressed", async () => {
    await wait();
    expect(link().getAttribute("href")).toBe("crossy://crew/t");
    expect(document.body.textContent).toBe(Copy.join.invite.openApp);
  });

  it("says what to do when the page is still here after a press", async () => {
    await press();
    expect(said()).toBe("");
    await wait();
    expect(said()).toBe(Copy.join.invite.openAppNothing);
  });

  it("says nothing to somebody the app took away, now or once they are back", async () => {
    await press();
    seen = "hidden";
    await act(async () =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    seen = "visible";
    await act(async () =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await wait();
    expect(said()).toBe("");
  });
});
