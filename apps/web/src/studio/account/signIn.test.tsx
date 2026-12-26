// @vitest-environment happy-dom
// Puzzles somebody made in this browser before the Studio asked for an account, from the page that asks
// them to sign in to their own account. The device's real storage, in memory.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/studio";
import { Copy as SiteCopy } from "@crossy/copy/web";
import { App } from "../../App";
import { createMockIdentity } from "../../identity";
import { drawn } from "../contracts/fakes";
import { createTabChannel } from "../storage/changes";
import { createDeviceRepository } from "../storage/deviceRepository";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
};
const words = SiteCopy.arrival.welcome;

/** Every puzzle the account was sent, by its id. */
const sent = new Map<string, string>();
let host: HTMLElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    const id = /\/studio\/puzzles\/([^/?]+)$/.exec(url)?.[1];
    if (id === undefined || init.method !== "PUT")
      return Promise.resolve(new Response("{}", { status: 503 }));
    sent.set(id, String(init.body));
    return Promise.resolve(
      Response.json(
        { revision: 1, updatedAt: new Date().toISOString() },
        { status: 201 },
      ),
    );
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const button = (name: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll("button")].find(
    (each) => each.textContent === name,
  );
const press = (name: string): Promise<void> =>
  act(async () => button(name)!.click());
const goTo = (path: string): Promise<void> =>
  act(async () => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
const until = (check: () => void): Promise<void> =>
  vi.waitFor(
    async () => {
      await act(async () => {});
      check();
    },
    { timeout: 15_000 },
  );

it("a puzzle made signed out is listed and opens for whoever signs in at its address, and goes to their account when they say so", async () => {
  const device = createDeviceRepository({
    indexedDB,
    now: Date.now,
    newId: () => crypto.randomUUID(),
    channel: createTabChannel(),
  });
  const id = await device.create(drawn(["CAT", "ORE"]));
  const guest = {
    userId: "g1",
    displayName: "Guest",
    isAnonymous: true,
    avatarUrl: null,
  };
  const identity = createMockIdentity({
    initialSession: guest,
    features: ["studio"],
  });
  window.history.replaceState({}, "", `/studio/${id}`);
  await act(async () =>
    root.render(<App config={CONFIG} identity={identity} />),
  );
  expect(document.querySelector("h1")?.textContent).toBe(words.headline);

  await press(words.continueWith({ provider: "apple" }));
  await until(() =>
    expect(document.querySelector('[role="grid"]')).not.toBeNull(),
  );
  expect(location.pathname).toBe(`/studio/${id}`);

  await goTo("/studio");
  await until(() =>
    expect(document.querySelector(`a[href="/studio/${id}"]`)).not.toBeNull(),
  );
  // Signing in alone sends nothing: this browser cannot know whose the puzzle is.
  expect(sent.size).toBe(0);
  expect((await device.rows())[0]!.account).toBeUndefined();

  await act(async () =>
    document
      .querySelector(".st-card-menu button")!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      ),
  );
  const save = [
    ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ].find((item) => item.textContent === Copy.studio.account.save)!;
  await act(async () => save.click());
  await vi.waitFor(async () =>
    expect((await device.rows())[0]!.account).toMatchObject({
      owner: "mock-account",
    }),
  );
  // This test's browser has no locks, so a puzzle is sent while it is open.
  await goTo(`/studio/${id}`);
  await until(() => expect(sent.has(id)).toBe(true));
  expect(sent.get(id)).toContain('"fill"');
});
