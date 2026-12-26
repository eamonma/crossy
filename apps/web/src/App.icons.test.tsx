// @vitest-environment happy-dom
// Each of the shell's places wears its own drawing (@crossy/icons), the same one in the sidebar and in
// the command menu.
import { Copy } from "@crossy/copy/web";
import { SQUARES, type SquareName } from "@crossy/icons";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { createMockIdentity } from "./identity";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const identity = createMockIdentity({
  initialSession: {
    userId: "u1",
    displayName: "Ada",
    isAnonymous: false,
    avatarUrl: null,
    features: ["studio", "slop"],
  },
});
const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
};

let host: HTMLElement;
let root: Root;
beforeEach(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response("[]", { status: 200 }))),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  window.history.replaceState({}, "", "/settings");
  await act(async () => {
    root.render(<App config={CONFIG} identity={identity} />);
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** The drawing on the row of these that says `words`. */
const drawn = (rows: string, words: string): string | null | undefined =>
  [...document.querySelectorAll(rows)]
    .find((row) => row.textContent?.startsWith(words))
    ?.querySelector("svg path")
    ?.getAttribute("d");

it.each<[string, SquareName]>([
  [Copy.shell.nav.newGame, "new"],
  [Copy.shell.nav.search, "search"],
  [Copy.shell.nav.puzzles, "puzzles"],
  [Copy.slop.name, "slop"],
  [Copy.shell.nav.studio, "studio"],
])("the sidebar's %s wears its own drawing", (words, name) => {
  expect(drawn('[data-slot="sidebar-header"] li button', words)).toBe(
    SQUARES[name],
  );
});

it("the command menu wears the same ones", async () => {
  await act(async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", ctrlKey: true }),
    );
  });
  expect(drawn('[data-slot="command-input-wrapper"]', "")).toBe(SQUARES.search);
  expect(drawn("[cmdk-item]", Copy.command.nav.newGame)).toBe(SQUARES.new);
  expect(drawn("[cmdk-item]", Copy.command.nav.puzzles)).toBe(SQUARES.puzzles);
  expect(drawn("[cmdk-item]", Copy.command.nav.studio)).toBe(SQUARES.studio);
});
