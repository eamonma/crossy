// @vitest-environment happy-dom
// Copy in Share answers on itself, where the pointer is: that it copied, and that it could not.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Copy } from "@crossy/copy/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SharePanel } from "./GameToolbar";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const S = Copy.room.share;
let root: Root;
let host: HTMLElement;
beforeEach(async () => {
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <SharePanel
        shareUrl="https://crossy.ing/ABCDEFGH"
        inviteCode="ABCDEFGH"
      />,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const labels = () =>
  [...host.querySelectorAll("button")].map((button) => button.textContent);

describe("Copy in Share", () => {
  it.each([
    ["copied", () => Promise.resolve(), S.copied],
    [
      "refused by the browser",
      () => Promise.reject(new Error("no")),
      Copy.share.copyFailed,
    ],
  ])("says when the link was %s, for a moment", async (_what, answer, said) => {
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(answer);
    const copy = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === S.copy,
    )!;
    await act(async () => copy.click());
    expect(copy.textContent).toBe(said);
    await act(async () => vi.advanceTimersByTime(2_000));
    expect(labels()).not.toContain(said);
  });
});
