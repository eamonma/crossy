// @vitest-environment happy-dom
// What a maker reads about their account: the list, the saved state, and the lines over the grid.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/studio";
import { CommandMenuProvider } from "../../commands/CommandMenuProvider";
import { NavPrefsProvider } from "../../ui/useNavPrefs";
import { ThemeProvider } from "../../ui/useTheme";
import { drawn, fakeServices } from "../contracts/fakes";
import type { StudioDevice } from "../device";
import Studio from "../Studio";
import { createUnsavedStore } from "../storage/unsaved";
import { ME, NOBODY, openBrowser } from "./browser.test-util";
import type { Browser } from "./browser.test-util";
import { createMemoryAccount } from "./memoryAccount.test-util";
import type { MemoryAccount } from "./memoryAccount.test-util";

let host: HTMLElement;
let root: Root;
let account: MemoryAccount;
let here: Browser;
let at: string | undefined;

async function doing(work: () => unknown): Promise<void> {
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  flag.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => void (await work()));
  flag.IS_REACT_ACT_ENVIRONMENT = false;
}
beforeEach(() => {
  account = createMemoryAccount();
  here = openBrowser(account);
  for (const side of ["clientWidth", "clientHeight"])
    Object.defineProperty(HTMLElement.prototype, side, {
      configurable: true,
      get: () => 1000,
    });
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await doing(() => root.unmount());
  here.puzzles.close();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function show(puzzleId?: string): Promise<void> {
  at = puzzleId;
  const device: StudioDevice = {
    repository: here.puzzles,
    account: here.puzzles,
    services: fakeServices(),
    channel: here.newTab(),
    locks: here.locks,
    storage: null,
    unsaved: createUnsavedStore(null),
    now: Date.now,
    newId: () => "unused",
  };
  await doing(() =>
    root.render(
      <ThemeProvider>
        <NavPrefsProvider>
          <CommandMenuProvider>
            <Studio
              puzzleId={at}
              params={new URLSearchParams()}
              device={device}
              navigate={() => {}}
            />
          </CommandMenuProvider>
        </NavPrefsProvider>
      </ThemeProvider>,
    ),
  );
}
const reads = (text: string): Promise<void> =>
  vi.waitFor(async () => {
    await doing(() => {});
    expect(document.body.textContent).toContain(text);
  });
const press = (label: string): Promise<void> =>
  doing(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent === label)!
      .click(),
  );
const savedState = (): string =>
  document.querySelector(".st-title-facts")!.lastElementChild!.textContent!;
const says = (text: string): Promise<void> =>
  vi.waitFor(async () => {
    await doing(() => {});
    expect(savedState()).toBe(text);
  });
const words = Copy.studio.account;
const { saved, savedHere } = Copy.studio.editor;

describe("a maker whose puzzles go to their account", () => {
  it("reads where new puzzles go, and which one the account no longer has", async () => {
    here.signIn(NOBODY);
    await show();
    await reads(Copy.studio.list.kept);
    await doing(() => here.signIn(ME));
    await reads(Copy.studio.list.keptInAccount);
    const id = await here.puzzles.create(drawn(["CAT"]));
    await vi.waitFor(() => expect(account.puzzles.has(id)).toBe(true));
    account.puzzles.clear();
    await here.puzzles.save(id, drawn(["DOG"]), 1);
    await reads(Copy.studio.list.goneFromAccount);
  });

  it("reads Saved once the account has the puzzle, and that it is only here once it does not", async () => {
    const id = await here.puzzles.create(drawn(["CAT"]));
    await show(id);
    await says(saved);
    await vi.waitFor(() => expect(account.puzzles.has(id)).toBe(true));
    account.puzzles.clear();
    await doing(() => here.tell("look"));
    await reads(words.gone);
    expect(savedState()).toBe(savedHere);
    await press(words.save);
    await vi.waitFor(() => expect(account.puzzles.has(id)).toBe(true));
    await says(saved);
    expect(document.body.textContent).not.toContain(words.gone);
  });

  it("restores a puzzle that another device deleted", async () => {
    const id = await here.puzzles.create(drawn(["CAT"]));
    await show(id);
    await says(saved);
    await vi.waitFor(() => expect(account.puzzles.has(id)).toBe(true));
    account.puzzles.get(id)!.deletedAt = Date.now();
    await doing(() => here.tell("tick"));
    await reads(words.deleted);
    expect(savedState()).toBe(savedHere);
    await press(Copy.studio.gone.action);
    await vi.waitFor(() =>
      expect(account.puzzles.get(id)!.deletedAt).toBeNull(),
    );
    await says(saved);
  });

  it("INV-S10: closes a puzzle when its maker signs out", async () => {
    const id = await here.puzzles.create(drawn(["CAT"]));
    await show(id);
    await says(saved);
    await doing(() => here.signIn(NOBODY));
    await reads(Copy.studio.notFound.title);
    expect(document.querySelector(".st-title")).toBeNull();
  });
});
