// @vitest-environment happy-dom
// `/studio` is behind the studio feature (ANALYTICS.md, "Feature flags"): for anyone without it the
// address shows what an unknown one shows, home or the landing, and the Studio's code is never
// loaded.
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

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  window.history.replaceState({}, "", "/studio");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response("[]", { status: 200 }))),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function open(identity: Identity): Promise<void> {
  await act(async () => {
    root.render(<App config={CONFIG} identity={identity} />);
  });
}
const heading = (): string | null | undefined =>
  host.querySelector("h1")?.textContent;

describe("/studio", () => {
  // These run before the one that loads the Studio: a module loads once per file.
  it("shows home to an account without the feature, and loads none of its code", async () => {
    await open(createMockIdentity({ initialSession: ACCOUNT }));
    expect(heading()).toBeTruthy();
    expect(heading()).not.toBe("Studio");
    expect(loaded).not.toHaveBeenCalled();
  });

  it("shows home to a guest, even one carrying the feature", async () => {
    await open(
      createMockIdentity({
        initialSession: { ...ACCOUNT, isAnonymous: true, features: ["studio"] },
      }),
    );
    expect(heading()).not.toBe("Studio");
    expect(loaded).not.toHaveBeenCalled();
  });

  it("shows the landing to someone signed out", async () => {
    await open(createMockIdentity());
    expect(heading()).not.toBe("Studio");
    expect(loaded).not.toHaveBeenCalled();
  });

  it("is off until GET /me answers, then opens for an account with the feature", async () => {
    const identity = createMockIdentity({
      initialSession: ACCOUNT,
      features: ["studio"],
    });
    let answer = (): void => {};
    const load = identity.loadProfile.bind(identity);
    identity.loadProfile = () =>
      new Promise((resolve) => (answer = () => resolve(load())));
    await open(identity);
    expect(heading()).not.toBe("Studio");
    await act(async () => answer());
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(heading()).toBe("Studio");
    });
  });
});
