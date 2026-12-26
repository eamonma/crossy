// @vitest-environment happy-dom
// The Studio's first page, as a maker meets it: starting with a word, the puzzles they are making, what
// each says of itself, and where the keyboard is after each thing done.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/studio";
import { Copy as SiteCopy } from "@crossy/copy/web";
import { ME, NOBODY, openBrowser } from "../account/browser.test-util";
import type { Browser } from "../account/browser.test-util";
import { createMemoryAccount } from "../account/memoryAccount.test-util";
import type { MemoryAccount } from "../account/memoryAccount.test-util";
import { drawing, drawn, fakeServices } from "../contracts/fakes";
import type { StudioDevice } from "../device";
import { InApp } from "../inApp.test-util";
import { parseRoute } from "../../nav";
import { createUnsavedStore } from "../storage/unsaved";
import Studio from "../Studio";

const words = Copy.studio;
let host: HTMLElement;
let root: Root;
let account: MemoryAccount;
let here: Browser;
let at: string;
let went: { to: string; replace: boolean }[];

async function doing(work: () => unknown): Promise<void> {
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  flag.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => void (await work()));
  flag.IS_REACT_ACT_ENVIRONMENT = false;
}
beforeEach(() => {
  at = "/studio";
  went = [];
  account = createMemoryAccount();
  here = openBrowser(account);
  vi.stubGlobal("matchMedia", (query: string) => ({
    // Still, so the examples are whole at once, and with a mouse.
    matches: /reduced-motion|pointer: fine/.test(query),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  localStorage.clear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await doing(() => root.unmount());
  here.puzzles.close();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function show(path = at): Promise<void> {
  at = path;
  const route = parseRoute(path, new URLSearchParams());
  if (route.kind !== "studio") throw new Error(path);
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
      <InApp>
        <Studio
          puzzleId={route.puzzleId}
          starting={route.starting}
          params={new URLSearchParams()}
          device={device}
          navigate={(to, how) => {
            went.push({ to, replace: how?.replace === true });
            at = to;
          }}
        />
      </InApp>,
    ),
  );
}
const until = (check: () => void | Promise<void>): Promise<void> =>
  vi.waitFor(
    async () => {
      await doing(() => {});
      await check();
    },
    { timeout: 10_000 },
  );
const text = (): string => document.body.textContent ?? "";
const reads = (what: string): Promise<void> =>
  until(() => expect(text()).toContain(what));
const button = (name: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find(
    (each) =>
      (each.getAttribute("aria-label") ?? each.textContent)?.trim() === name,
  );
const press = async (name: string): Promise<void> => {
  await until(() => expect(button(name), name).toBeDefined());
  await doing(() => {
    button(name)!.focus();
    button(name)!.click();
  });
};
const heading = (): string | null | undefined =>
  document.querySelector("h1")?.textContent;
const field = (): HTMLInputElement =>
  document.querySelector<HTMLInputElement>("form input")!;
async function type(value: string): Promise<void> {
  await doing(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field(), value);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const links = (): string[] =>
  [...document.querySelectorAll('a[href^="/studio/"]')].map(
    (link) => link.textContent!,
  );
const line = (title: string): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>("li")].find((li) =>
    li.textContent!.includes(title),
  )!;
/** Choose from a puzzle's menu, with the keyboard. */
async function choose(title: string, item: string): Promise<void> {
  const name = words.list.options({ title });
  await until(() => expect(button(name)).toBeDefined());
  await doing(() => {
    button(name)!.focus();
    button(name)!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
  await press(item);
}
const focused = (): string | null =>
  document.activeElement?.getAttribute("aria-label") ??
  document.activeElement?.textContent ??
  null;
const make = (title: string): Promise<string> =>
  here.puzzles.create(drawn(["CAT", "..#"], { title }));
/** One after another, so the list has an order. */
async function makeAll(...titles: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const title of titles) {
    ids.push(await make(title));
    await new Promise((resolve) => setTimeout(resolve, 3));
  }
  return ids;
}

describe("with no puzzles", () => {
  it("is called Studio and starts with a word, which goes into the grid it makes", async () => {
    await show();
    await reads(words.start.word);
    expect(heading()).toBe("Studio");
    expect(button(words.list.new)).toBeUndefined();
    // Nothing takes the keyboard from an example nobody has seen.
    expect(document.activeElement).toBe(document.body);
    await type("Goose chase");
    await press(words.create.submit);
    await until(() => expect(went).toHaveLength(1));
    const [made] = await here.puzzles.list();
    expect(went[0]).toEqual({ to: `/studio/${made!.id}`, replace: false });
    const { document: kept } = (await here.puzzles.open(made!.id))!;
    expect(drawing(kept).join("/")).toContain("GOOSECHASE#");
    expect(kept.answers["GOOSECHASE"]).toMatchObject({ themeEntry: true });
  });

  it("shows the word as it is typed, then black squares round it", async () => {
    await show();
    await reads(words.start.word);
    const drawn = () => document.querySelector(".st-start-grid")!;
    const letters = () =>
      drawn().querySelector('[data-part="letters"]')!.textContent;
    const blocks = () => drawn().querySelectorAll(".st-start-block").length;
    // An example, until somebody types.
    await until(() => expect(letters()).toBe("PIGEON"));
    await type("cat");
    expect(letters()).toBe("CAT");
    await until(() => expect(blocks()).toBeGreaterThan(20));
  });

  it("does not make a puzzle whose word has no room, and says so", async () => {
    await show();
    await reads(words.start.word);
    await type("sixteen letters!");
    expect(text()).not.toContain("more letters than");
    await type("seventeen letters more");
    expect(text()).toContain(
      words.create.themeTooLong({ answer: "seventeen letters more" }),
    );
    expect((button(words.create.submit) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("takes the word along to Another size", async () => {
    await show();
    await reads(words.start.word);
    await type("ice cream");
    await press(words.create.custom);
    const box = document.querySelector('[role="dialog"]')!;
    expect(box.querySelector("textarea")!.value).toBe("ice cream");
    // The sizes to type are open: any other is on the page behind.
    expect(
      [...box.querySelectorAll("label")].map((label) => label.textContent),
    ).toContain(words.create.cols);
  });

  it("still shows what was deleted, and restores it", async () => {
    const id = await make("Bad Idea");
    await here.puzzles.remove(id);
    await show();
    await press(words.trash.show({ count: 1 }));
    await press(words.trash.restoreNamed({ title: "Bad Idea" }));
    await until(() => expect(links()).toEqual(["Bad Idea"]));
  });
});

describe("with puzzles", () => {
  it("lists them newest first, with the size, how far each is and when it was saved", async () => {
    await makeAll("Older", "Newer");
    await show();
    await until(() => expect(links()).toEqual(["Newer", "Older"]));
    expect(heading()).toBe("Studio");
    expect(document.querySelectorAll('[data-variant="default"]')).toHaveLength(
      1,
    );
    const older = line("Older").textContent;
    for (const part of [
      words.list.size({ cols: 3, rows: 2 }),
      words.list.filled({ percent: "60" }),
      /Saved /,
    ])
      expect(older).toMatch(part);
  });

  it("says Published in place of how much is filled", async () => {
    const port = account.port;
    account.port = (...of) => {
      const real = port(...of);
      return {
        ...real,
        list: async (which) => {
          const answer = await real.list(which);
          return answer.status !== "listed"
            ? answer
            : {
                ...answer,
                puzzles: answer.puzzles.map((p) => ({ ...p, published: true })),
              };
        },
      };
    };
    const [id] = await makeAll("Out");
    here.puzzles.publishedNow(id!, true);
    await show();
    await reads("Out");
    await until(() =>
      expect(line("Out").textContent).toContain(words.list.published),
    );
    expect(line("Out").textContent).not.toContain("filled");
  });

  it("New puzzle opens a page of its own, ready to type in, with a way back", async () => {
    await makeAll("One");
    await show();
    await press(words.list.new);
    expect(went.at(-1)).toEqual({ to: "/studio/new", replace: false });
    await show();
    expect(heading()).toBe(words.list.new);
    expect(document.activeElement).toBe(field());
    await press(words.editor.back);
    expect(at).toBe("/studio");
    await show();
    await until(() => expect(links()).toEqual(["One"]));
    // Going back in the browser from what is made here skips this page.
    await show("/studio/new");
    await press(words.create.submit);
    await until(() => expect(went.at(-1)!.replace).toBe(true));
  });
});

describe("where a puzzle is kept", () => {
  it("is said on the puzzle that is in this browser only, with the way to save it", async () => {
    here.signIn(NOBODY);
    await makeAll("Mine");
    await show();
    await reads("Mine");
    // Nobody's puzzles go anywhere, which the page says once and no puzzle repeats.
    expect(text()).toContain(words.list.kept);
    expect(text()).not.toContain(words.list.onlyHere);
    expect(button(words.account.save)).toBeUndefined();
    await doing(() => here.signIn(ME));
    await reads(words.list.onlyHere);
    expect(text()).not.toContain(words.list.kept);
    await press(words.account.save);
    await until(() => expect(account.puzzles.size).toBe(1));
    await until(() => expect(text()).not.toContain(words.list.onlyHere));
    expect(focused()).toBe("Mine");
  });

  it.each(["tooLarge", "tooMany", "other"] as const)(
    "is said on a puzzle the account refused (%s), with nothing to press",
    async (reason) => {
      const port = account.port;
      account.port = (...of) => ({
        ...port(...of),
        create: () => Promise.resolve({ status: "refused", reason }),
      });
      await makeAll("Mine");
      await show();
      await reads(words.list.refused[reason]);
      expect(button(words.account.save)).toBeUndefined();
      expect(text()).not.toContain(words.list.onlyHere);
    },
  );
});

describe("before the account has answered", () => {
  it("does not say there are no puzzles while it is asking, nor when it could not", async () => {
    const calls = here.hold();
    here.online.is = false;
    await show();
    await until(() => expect(calls.length).toBe(2));
    const busy = () => document.querySelector('[aria-busy="true"]');
    expect(busy()?.getAttribute("aria-label")).toBe(words.list.loading);
    expect(text()).not.toContain(words.start.word);
    await doing(() => calls.forEach((call) => call()));
    await reads(SiteCopy.puzzles.loadFailed);
    expect(text()).toContain(words.list.unreachable);
    expect(text()).not.toContain(words.start.word);
    // A puzzle can still be started, and is kept here until then.
    await press(words.list.new);
    expect(at).toBe("/studio/new");
    await show();
    expect(text()).toContain(words.start.word);
    await show("/studio");
    here.online.is = true;
    const again = here.hold();
    await press(words.storage.retry);
    await until(() => expect(again.length).toBe(2));
    await until(() => expect(busy()).not.toBeNull());
    await doing(() => again.forEach((call) => call()));
    await reads(words.start.word);
  });

  it("shows what is here, and says that the rest could not be asked for", async () => {
    here.online.is = false;
    await makeAll("Here");
    await show();
    await reads("Here");
    await reads(words.list.unreachable);
  });
});

describe("what goes wrong, in words", () => {
  const failing = async (item: string, error: Error): Promise<void> => {
    await makeAll("Odd");
    here.puzzles.open = () => Promise.reject(error);
    await show();
    await choose("Odd", item);
    if (item === words.list.rename) {
      await until(() => expect(button(words.rename.save)).toBeDefined());
      await press(words.rename.save);
    }
  };

  it.each([words.list.rename, words.list.duplicate])(
    "%s says a puzzle is damaged, or needs a newer page, as its own page does",
    async (item) => {
      const { SchemaTooNew, DocumentUnreadable } =
        await import("@crossy/studio");
      const make = (of: { prototype: object }): Error =>
        Object.create(of.prototype) as Error;
      await failing(item, make(DocumentUnreadable));
      await reads(words.damaged.title);
      here.puzzles.open = () => Promise.reject(make(SchemaTooNew));
      await choose("Odd", item);
      if (item === words.list.rename) await press(words.rename.save);
      await reads(words.newer.title);
      expect(text()).not.toContain(words.list.failed);
    },
  );

  it("Restore says that the account is full", async () => {
    const id = await make("Kept");
    await make("Other");
    await here.puzzles.remove(id);
    const { AccountFull } = await import("../contracts");
    here.puzzles.restore = () => Promise.reject(new AccountFull());
    await show();
    await press(words.trash.show({ count: 1 }));
    await press(words.trash.restoreNamed({ title: "Kept" }));
    await reads(words.list.full);
  });
});

describe("the keyboard stays in its place", () => {
  it("on the puzzle after one is deleted, on the last when that was the last, and in the page when none are left", async () => {
    await makeAll("C", "B", "A");
    await show();
    await until(() => expect(links()).toEqual(["A", "B", "C"]));
    await choose("B", words.list.delete);
    await until(() => expect(links()).toEqual(["A", "C"]));
    await until(() => expect(focused()).toBe("C"));
    await choose("C", words.list.delete);
    await until(() => expect(focused()).toBe("A"));
    await choose("A", words.list.delete);
    await reads(words.start.word);
    await until(() =>
      expect(document.activeElement?.contains(field())).toBe(true),
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  it("on the puzzle's own menu after it is renamed, or not", async () => {
    await makeAll("Pets");
    await show();
    for (const done of [words.create.cancel, words.rename.save]) {
      await choose("Pets", words.list.rename);
      await press(done);
      await until(() =>
        expect(focused()).toBe(words.list.options({ title: "Pets" })),
      );
    }
  });

  it("on that menu too when the rename makes the puzzle the latest", async () => {
    await makeAll("Old", "New");
    await show();
    await until(() => expect(links()).toEqual(["New", "Old"]));
    await choose("Old", words.list.rename);
    await press(words.rename.save);
    await until(() => expect(links()).toEqual(["Old", "New"]));
    await until(() =>
      expect(focused()).toBe(words.list.options({ title: "Old" })),
    );
  });

  it("on the next deleted puzzle after one is restored", async () => {
    const [one, two] = await makeAll("One", "Two", "Three");
    await here.puzzles.remove(one!);
    await new Promise((resolve) => setTimeout(resolve, 3));
    await here.puzzles.remove(two!);
    await show();
    await press(words.trash.show({ count: 2 }));
    await press(words.trash.restoreNamed({ title: "Two" }));
    await until(() =>
      expect(focused()).toBe(words.trash.restoreNamed({ title: "One" })),
    );
    await press(words.trash.restoreNamed({ title: "One" }));
    await until(() => expect(links()).toHaveLength(3));
    await until(() => expect(document.activeElement).not.toBe(document.body));
  });
});
