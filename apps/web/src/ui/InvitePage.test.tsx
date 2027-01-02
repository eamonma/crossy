// @vitest-environment happy-dom
// What a room's link offers somebody signed out: each way in says what it leads to, and a way that is
// not there is not mentioned.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { App } from "../App";
import { show, stubApi } from "../crews/crews.test-util";
import type { Screen } from "../crews/crews.test-util";
import { createMockIdentity } from "../identity";

const ROOM = "6f1c1d1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f";
const J = Copy.join.invite;
const SOLVE = J.signIn;
const WATCH = Copy.arrival.guest.watch;
const APPLE = Copy.arrival.welcome.continueWith({ provider: "apple" });
const ANOTHER_WAY = Copy.arrival.welcome.anotherWay;

let screen: Screen | null = null;
afterEach(async () => {
  await screen?.close();
  screen = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function openLink(query: string, guestsEnabled = true): Promise<Screen> {
  stubApi({});
  window.history.replaceState({}, "", `/game/${ROOM}${query}`);
  const config = {
    supabaseUrl: "",
    supabasePublishableKey: "",
    apiBase: "https://api.test",
    guestsEnabled,
    turnstileSiteKey: "k",
  };
  screen = await show(<App config={config} identity={createMockIdentity()} />);
  return screen;
}
const inOrder = (page: Screen, ...words: string[]): void => {
  const at = words.map((word) => page.text().indexOf(word));
  expect(at, words.join(", ")).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
};

describe("a room's link, opened signed out", () => {
  it("says at each way in what it leads to: signing in to solve, and watching as a guest", async () => {
    const page = await openLink("?code=ABCDEFGH");
    inOrder(page, J.body, SOLVE, APPLE, ANOTHER_WAY, WATCH);
    // Every way to sign in is under the words, for a screen reader too, and watching is not.
    const group = page.host.querySelector('[role="group"]')!;
    expect(
      document.getElementById(group.getAttribute("aria-labelledby")!)
        ?.textContent,
    ).toBe(SOLVE);
    expect(group.textContent).toContain(ANOTHER_WAY);
    expect(group.textContent).not.toContain(WATCH);
  });

  it("does not mention watching where guests can't", async () => {
    const page = await openLink("?code=ABCDEFGH", false);
    inOrder(page, J.body, SOLVE, APPLE);
    expect(page.text()).not.toMatch(/watch|guest/i);
  });

  it("without an invite, says who signing in is for", async () => {
    const page = await openLink("");
    inOrder(page, J.bodyWithoutCode, APPLE);
    expect(page.text()).not.toContain(SOLVE);
    expect(page.text()).not.toContain(WATCH);
  });

  it("on an iPhone, leads with the app, then the same two ways on the web", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)",
    );
    const page = await openLink("?code=ABCDEFGH");
    inOrder(page, J.getApp, J.openApp, J.orWeb, SOLVE, APPLE, WATCH);
  });
});
