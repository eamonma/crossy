// @vitest-environment happy-dom
// `/studio` opens by its address for anyone and is linked from nowhere (ANALYTICS.md, "The
// Studio"). Its code loads only there, so the solving product never carries it.
import { existsSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createMockIdentity } from "./identity";
import type { Identity } from "./identity";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const loaded = vi.hoisted(() => vi.fn());
vi.mock("./studio/Studio", async (original) => {
  loaded();
  return await original();
});

const ACCOUNT = {
  userId: "u1",
  displayName: "Ada",
  isAnonymous: false,
  avatarUrl: null,
};
const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
};

let host: HTMLElement;
let root: Root;
const fetched = vi.fn(() =>
  Promise.resolve(new Response("[]", { status: 200 })),
);
beforeEach(() => {
  fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function open(path: string, identity: Identity): Promise<void> {
  window.history.replaceState({}, "", path);
  await act(async () => {
    root.render(<App config={CONFIG} identity={identity} />);
  });
}
const heading = (): string | null | undefined =>
  host.querySelector("h1")?.textContent;
const openStudio = async (identity: Identity): Promise<void> => {
  await open("/studio", identity);
  // The Studio's code loads here, which alone takes most of a second.
  await vi.waitFor(
    async () => {
      await act(async () => {});
      expect(heading()).toBe("Your puzzles");
    },
    { timeout: 15_000 },
  );
};

describe("/studio", () => {
  it("has no folder of static files at its address, which the server would open instead", () => {
    expect(existsSync("public/privacy.html")).toBe(true);
    expect(existsSync("public/studio")).toBe(false);
  });

  // This runs before the ones that load the Studio: a module loads once per file.
  it.each([
    ["signed in", { initialSession: ACCOUNT }],
    [
      "signed in with the feature on",
      { initialSession: { ...ACCOUNT, features: ["studio" as const] } },
    ],
    ["signed out", {}],
  ])(
    "elsewhere there is no link to it and none of its code: %s",
    async (_who, options) => {
      await open("/", createMockIdentity(options));
      expect(heading()).toBeTruthy();
      expect(host.querySelector('a[href*="studio"]')).toBeNull();
      expect(host.textContent).not.toContain("Studio");
      expect(loaded).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["an account without the feature", { initialSession: ACCOUNT }],
    ["a guest", { initialSession: { ...ACCOUNT, isAnonymous: true } }],
    ["someone signed out", {}],
  ])("opens for %s, and asks no server for rooms", async (_who, options) => {
    await openStudio(createMockIdentity(options));
    const urls = (fetched.mock.calls as unknown[][]).map(([url]) =>
      String(url),
    );
    expect(urls.filter((url) => url.includes("/games"))).toEqual([]);
  });

  it("INV-S11: is kept out of search engines and analytics while it is open, and only then", async () => {
    const robots = () =>
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content");
    await openStudio(createMockIdentity());
    expect(robots()).toBe("noindex");
    expect(document.body.classList.contains("ph-no-capture")).toBe(true);
    await act(async () => {
      window.history.replaceState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(robots()).toBeUndefined();
    expect(document.body.classList.contains("ph-no-capture")).toBe(false);
  });
});
