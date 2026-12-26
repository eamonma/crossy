// @vitest-environment happy-dom
// A page whose code will not load. The files of the last deploy are gone once there is a new one, so a tab
// left open across it is loaded again, once, and a page is never left blank.
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Copy } from "@crossy/copy/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageBoundary } from "./PageBoundary";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** What each browser says when a piece of the page is not there. */
const GONE = [
  "Failed to fetch dynamically imported module: https://crossy.party/assets/Studio-a1.js",
  "error loading dynamically imported module: https://crossy.party/assets/Studio-a1.js",
  "Importing a module script failed.",
  "Unable to preload CSS for /assets/Studio-a1.css",
];
let host: HTMLElement;
let root: Root;
const reload = vi.fn();
const answers = vi.fn<() => Promise<Response>>();

function Broken({ why }: { why: string }): ReactNode {
  throw new TypeError(why);
}
async function open(why: string): Promise<void> {
  root = createRoot(host);
  await act(async () =>
    root.render(
      <PageBoundary reload={reload}>
        <Broken why={why} />
      </PageBoundary>,
    ),
  );
}
const close = () => act(async () => root.unmount());
const press = (label: string) =>
  act(async () =>
    [...host.querySelectorAll("button")]
      .find((button) => button.textContent === label)!
      .click(),
  );

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  reload.mockClear();
  answers.mockReset();
  answers.mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", answers);
  window.sessionStorage.clear();
  host = document.body.appendChild(document.createElement("div"));
});
afterEach(async () => {
  await close();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a page whose code is gone", () => {
  it.each(GONE)("is loaded again: %s", async (why) => {
    await open(why);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("is loaded again once, and then says so", async () => {
    await open(GONE[0]!);
    await close();
    await open(GONE[0]!);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(host.querySelector("h1")?.textContent).toBe(
      Copy.common.page.loadFailed,
    );
    await press(Copy.join.failed.retry);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("is loaded again for the next deploy too", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await open(GONE[0]!);
    await close();
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await open(GONE[0]!);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("stays with somebody who is offline, whom loading again would leave with nothing", async () => {
    answers.mockRejectedValue(new TypeError("offline"));
    await open(GONE[0]!);
    expect(reload).not.toHaveBeenCalled();
    expect(host.textContent).toContain(Copy.common.errors.network);
    await press(Copy.join.failed.retry);
    expect(reload).not.toHaveBeenCalled();
    answers.mockResolvedValue(new Response("{}"));
    await press(Copy.join.failed.retry);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

it("a page that broke says so, and is not loaded again by itself", async () => {
  await open("x is not a function");
  expect(reload).not.toHaveBeenCalled();
  expect(host.querySelector("h1")?.textContent).toBe(
    Copy.common.page.loadFailed,
  );
});
