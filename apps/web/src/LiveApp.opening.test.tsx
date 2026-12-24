// @vitest-environment happy-dom
// A room is opened once for the person in it. What GET /me adds to their session a moment later is the
// chrome's to draw: opening the room again would drop its connection and any letter typed into it by then.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockIdentity } from "./identity";
import type { Identity } from "./identity";
import { LiveApp } from "./LiveApp";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const ADA = {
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
const PARAMS = new URLSearchParams();

let root: Root;
const fetched = vi.fn<(url: string) => Promise<Response>>(
  () => new Promise(() => {}),
);
/** How many times the room was read from the top. */
const opened = () =>
  fetched.mock.calls.filter(([url]) => url === "https://api.test/games/g1")
    .length;
beforeEach(() => {
  fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

async function open(identity: Identity): Promise<void> {
  await act(async () => {
    root.render(
      <LiveApp
        gameId="g1"
        params={PARAMS}
        config={CONFIG}
        identity={identity}
        navigate={() => {}}
      />,
    );
  });
}

describe("opening a room", () => {
  it("the profile, the features and a new set of reactions leave it as it is", async () => {
    const identity = createMockIdentity({
      initialSession: ADA,
      features: ["crews"],
    });
    const heard = vi.fn();
    identity.onChange(heard);
    await open(identity);
    expect(opened()).toBe(1);
    await act(async () => void (await identity.loadProfile()));
    await act(async () => void (await identity.setReactionSet(null)));
    expect(heard).toHaveBeenCalledTimes(2);
    expect(opened()).toBe(1);
  });

  it("a name chosen over it opens it again, so the people in it are told", async () => {
    const identity = createMockIdentity({
      initialSession: { ...ADA, displayName: "" },
      meDisplayName: null,
    });
    await open(identity);
    await act(async () => void (await identity.setDisplayName("Ada")));
    expect(opened()).toBe(2);
  });

  it("so does signing in, and signing out takes it away", async () => {
    const identity = createMockIdentity();
    await open(identity);
    expect(opened()).toBe(0);
    await act(async () => void (await identity.signInWithProvider("discord")));
    expect(opened()).toBe(1);
    await act(async () => identity.signOut());
    expect(opened()).toBe(1);
  });
});
