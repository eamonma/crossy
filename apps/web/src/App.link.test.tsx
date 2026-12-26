// @vitest-environment happy-dom
// An invite link that names no room is sent to home by the invite host, and home says so. The host marks
// the address the same way for every such link (apps/api/src/invite-host/routes.ts).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Copy } from "@crossy/copy/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createMockIdentity } from "./identity";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const ADA = {
  userId: "u1",
  displayName: "Ada",
  isAnonymous: false,
  avatarUrl: null,
};
let host: HTMLElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ games: [] })));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("an invite link that names no room", () => {
  it.each([
    ["signed out", {}],
    ["signed in", { initialSession: ADA }],
  ])("says so, %s, and leads to home", async (_who, options) => {
    window.history.replaceState({}, "", "/?link=unknown");
    await act(async () =>
      root.render(
        <App
          config={{
            supabaseUrl: "",
            supabasePublishableKey: "",
            apiBase: "https://api.test",
            guestsEnabled: true,
          }}
          identity={createMockIdentity(options)}
        />,
      ),
    );
    expect(host.textContent).toContain(Copy.join.failed.title);
    expect(host.textContent).toContain(Copy.join.error.notFound);
    await act(async () =>
      [...host.querySelectorAll("button")]
        .find((button) => button.textContent === Copy.join.failed.back)!
        .click(),
    );
    expect(host.textContent).not.toContain(Copy.join.failed.title);
    expect(window.location.search).toBe("");
  });
});
