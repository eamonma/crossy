// @vitest-environment happy-dom
// `/studio` opens by its address for anyone, and the app links to it for an account with the feature
// (ANALYTICS.md, "The Studio"). Its code loads only there, so the solving product never carries it.
// Someone signed in has it inside the app; a guest and someone signed out have it as a page of its own.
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
const MAKER = { ...ACCOUNT, features: ["studio" as const] };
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
const sidebar = () => host.querySelector('[data-slot="sidebar"]');
const named = (name: string): Element | undefined =>
  [...host.querySelectorAll("a, button")].find(
    (e) => (e.getAttribute("aria-label") ?? e.textContent) === name,
  );
/** Every row the command menu has here; none where there is no menu. */
async function menuRows(): Promise<string[]> {
  const chord = async () =>
    act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true }),
      );
    });
  await chord();
  const rows = [...document.querySelectorAll("[cmdk-item]")].map(
    (row) => row.textContent ?? "",
  );
  await chord();
  return rows;
}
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

  // These run before the ones that load the Studio: a module loads once per file.
  it.each([
    ["an account without the feature", { initialSession: ACCOUNT }],
    [
      "a guest, whatever their session says",
      { initialSession: { ...MAKER, isAnonymous: true } },
    ],
    ["someone signed out", {}],
  ])("elsewhere there is no trace of it for %s", async (_who, options) => {
    await open("/", createMockIdentity(options));
    expect(heading()).toBeTruthy();
    expect(host.querySelector('a[href*="studio"]')).toBeNull();
    expect(host.textContent).not.toContain("Studio");
    expect(await menuRows()).not.toContain("Open the Studio");
    expect(loaded).not.toHaveBeenCalled();
  });

  it("an account with the feature has it in the sidebar from the first paint, and in the command menu, and none of its code", async () => {
    window.history.replaceState({}, "", "/");
    const identity = createMockIdentity({ initialSession: MAKER });
    // Nothing has been awaited: this is the first thing drawn.
    act(() => root.render(<App config={CONFIG} identity={identity} />));
    const names = [
      ...host.querySelectorAll('[data-slot="sidebar-header"] li button'),
    ].map((row) => row.textContent);
    expect(names.at(-1)).toBe("Studio");
    expect(names.at(-2)).toBe("Puzzles");
    await act(async () => {});
    expect(await menuRows()).toContain("Open the Studio");
    expect(loaded).not.toHaveBeenCalled();
  });

  const rooms = (): string[] =>
    (fetched.mock.calls as unknown[][])
      .map(([url]) => String(url))
      .filter((url) => url.includes("/games"));

  it.each([
    ["a guest", { initialSession: { ...ACCOUNT, isAnonymous: true } }],
    ["someone signed out", {}],
  ])(
    "opens for %s as a page of its own, and asks no server for rooms",
    async (_who, options) => {
      await openStudio(createMockIdentity(options));
      expect(sidebar()).toBeNull();
      expect(named("Back to Crossy")).toBeDefined();
      expect(rooms()).toEqual([]);
    },
  );

  // The sidebar shows the rooms there as it does on every page, so there they are read.
  it.each([
    ["an account with the feature", MAKER],
    ["an account without it", ACCOUNT],
  ])(
    "opens for %s inside the app, with one way home and one title",
    async (_who, session) => {
      await openStudio(createMockIdentity({ initialSession: session }));
      expect(sidebar()).not.toBeNull();
      expect(rooms()).toHaveLength(1);
      expect(named("Back to Crossy")).toBeUndefined();
      expect(host.querySelectorAll("h1")).toHaveLength(1);
      expect(host.querySelectorAll("main")).toHaveLength(1);
    },
  );

  it("INV-S11: the sidebar beside it is out of analytics with it", async () => {
    await openStudio(createMockIdentity({ initialSession: MAKER }));
    const rows = [...sidebar()!.querySelectorAll("button, a")];
    expect(rows.length).toBeGreaterThan(3);
    for (const row of rows)
      expect(row.closest(".ph-no-capture"), row.textContent!).not.toBeNull();
  });

  it.each([
    ["on its own", {}],
    ["inside the app", { initialSession: MAKER }],
  ])(
    "INV-S11: %s, is kept out of search engines and analytics while it is open, and only then",
    async (_where, options) => {
      const robots = () =>
        document.head
          .querySelector('meta[name="robots"]')
          ?.getAttribute("content");
      await openStudio(createMockIdentity(options));
      expect(robots()).toBe("noindex");
      expect(document.body.classList.contains("ph-no-capture")).toBe(true);
      await act(async () => {
        window.history.replaceState({}, "", "/");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(robots()).toBeUndefined();
      expect(document.body.classList.contains("ph-no-capture")).toBe(false);
    },
  );
});
