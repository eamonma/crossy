// @vitest-environment happy-dom
// Publish and versions as a maker meets them, over a stand-in for the server.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { Copy } from "@crossy/copy/studio";
import { NavPrefsProvider } from "../../ui/useNavPrefs";
import { StudioBoard } from "../board";
import { drawn } from "../contracts/fakes";
import type { Command, PublishingPort, StudioDocument } from "../contracts";
import { NOBODY } from "../account/browser.test-util";
import { VersionList } from "../versions/VersionList";
import { withVersions } from "../versions/WithVersions";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Problems } from "../panels/Problems";
import { DeletePublished } from "./DeletePublished";
import { openPanels } from "./panels.test-util";
import { PublishButton } from "./PublishButton";
import { ReviewFoot } from "./ReviewFoot";

type Opened = Awaited<ReturnType<typeof openPanels>>;
const Board = withVersions(StudioBoard);
const publish = Copy.studioPublish;
const versions = Copy.studioVersions;

let host: HTMLElement;
let root: Root;
let opened: Opened | null = null;
async function doing(work: () => unknown): Promise<void> {
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  flag.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => void (await work()));
  flag.IS_REACT_ACT_ENVIRONMENT = false;
}
beforeEach(() => {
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
  opened?.close();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const text = (): string => document.body.textContent ?? "";
const reads = (line: string): Promise<void> =>
  waitFor(async () => {
    await doing(() => {});
    expect(text()).toContain(line);
  });
const button = (label: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find(
    (b) => b.textContent === label,
  );
async function press(label: string): Promise<void> {
  await waitFor(async () => {
    await doing(() => {});
    expect(button(label), label).toBeDefined();
  });
  await doing(() => button(label)!.click());
}
/** Every filled button on screen. */
const filled = (): string[] =>
  [...document.querySelectorAll('button[data-variant="default"]')].map(
    (b) => b.textContent!,
  );

function ready(title = "Pets"): StudioDocument {
  const document = drawn(["CAT", "ORE"]);
  return {
    ...document,
    meta: { ...document.meta, title },
    answers: Object.fromEntries(
      ["CAT", "ORE", "CO", "AR", "TE"].map((letters) => [
        letters,
        {
          clues: [
            {
              id: letters,
              parts: [{ t: `clue for ${letters}` }],
              source: "maker" as const,
              accepted: true,
            },
          ],
        },
      ]),
    ),
  };
}
const says = (words: string): Command => ({
  type: "editClue",
  letters: "CAT",
  clueId: "CAT",
  parts: [{ t: words }],
});
async function show(puzzle = ready()): Promise<Opened> {
  opened = await openPanels(puzzle);
  const { props } = opened;
  await doing(() =>
    root.render(
      <NavPrefsProvider>
        <Board {...props} />
        <VersionList {...props} onClose={() => {}} />
        <ReviewFoot {...props} />
      </NavPrefsProvider>,
    ),
  );
  return opened;
}
/** `getByLabel` for the grid's own words. */
const square = (name: string): Element | undefined =>
  [...document.querySelectorAll('[role="gridcell"]')].find((cell) =>
    cell.getAttribute("aria-label")?.includes(name),
  );

/** The versions, and Now before them. */
const ROWS = '.sv-list [data-slot="list-row"]';
const foot = () => document.querySelector(".sp-foot");

/** Press what has the keyboard, as Enter does. */
async function enter(label: string): Promise<void> {
  await reads(label);
  await doing(() => button(label)!.focus());
  await doing(() => button(label)!.click());
}
const keyboardIn = (selector: string): Promise<void> =>
  waitFor(async () => {
    await doing(() => {});
    expect(document.activeElement?.closest(selector)).not.toBeNull();
  });

describe("the keyboard, when the button that was pressed goes", () => {
  it("stays at the foot of Errors and warnings: published, a room, withdrawn", async () => {
    await show();
    await enter(publish.publish.action);
    await reads(publish.published.body);
    await keyboardIn(".sp-foot");
    await enter(publish.room.start);
    await reads(publish.room.copy);
    await keyboardIn(".sp-foot");
    await enter(publish.withdraw.action);
    await enter(publish.withdraw.confirm);
    await reads(publish.published.withdrawnBody);
    await keyboardIn(".sp-foot");
  });

  it("stays in the list of versions once one is used", async () => {
    const { puzzle } = await show();
    await enter(publish.publish.action);
    await reads(publish.published.body);
    await doing(() => puzzle.store.run(says("another clue")));
    await doing(() => opened!.online.versions.refresh());
    await reads(versions.why.edition);
    await doing(() =>
      [...document.querySelectorAll<HTMLElement>(ROWS)]
        .find((row) => row.textContent!.includes(versions.why.edition))!
        .click(),
    );
    await enter(versions.use);
    await waitFor(() => expect(button(versions.use)).toBeUndefined());
    await keyboardIn(".sv-list");
  });

  it("is left alone when it is somewhere else", async () => {
    await show();
    await reads(publish.publish.action);
    const elsewhere = document.body.appendChild(
      document.createElement("input"),
    );
    await doing(() => button(publish.publish.action)!.focus());
    await doing(() => button(publish.publish.action)!.click());
    await doing(() => elsewhere.focus());
    await reads(publish.published.body);
    expect(document.activeElement).toBe(elsewhere);
  });
});

describe("the foot of Errors and warnings", () => {
  it("is empty until nothing is in the way", async () => {
    const { puzzle } = await show(ready(""));
    expect(foot()?.childElementCount).toBe(0);
    await doing(() =>
      puzzle.store.run({ type: "setMeta", meta: { title: "Pets" } }),
    );
    await reads(publish.publish.ready);
    expect(filled()).toEqual([publish.publish.action]);
  });

  it("goes from one press to a room, with one filled button at a time", async () => {
    const { id, server } = await show();
    await press(publish.publish.action);
    await reads(publish.published.body);
    expect(server.editions.get(id)).toHaveLength(1);
    expect(filled()).toEqual([publish.room.start]);
    await press(publish.room.start);
    await waitFor(async () => {
      await doing(() => {});
      expect(
        document.querySelector<HTMLInputElement>(
          `[aria-label="${publish.room.link}"]`,
        )?.value,
      ).toBe("https://crossy.ing/CODE1");
    });
    expect(filled()).toEqual([]);
  });

  it("offers a change that people would see, and not a private note", async () => {
    const { id, puzzle, server } = await show();
    await press(publish.publish.action);
    await reads(publish.published.body);
    await doing(() =>
      puzzle.store.run({ type: "setNotes", notes: "Too easy" }),
    );
    expect(text()).not.toContain(publish.published.changed);
    await doing(() => puzzle.store.run(says("It purrs")));
    await reads(publish.published.changed);
    expect(filled()).toEqual([publish.published.publishChanges]);
    await press(publish.published.publishChanges);
    await waitFor(() => expect(server.editions.get(id)).toHaveLength(2));
    await reads(publish.published.body);
  });

  it("withdraws after a question that says what it does", async () => {
    const { id, server } = await show();
    await press(publish.publish.action);
    await press(publish.withdraw.action);
    await reads(publish.withdraw.body);
    expect(server.editions.get(id)![0]!.withdrawnAt).toBeNull();
    await press(publish.withdraw.confirm);
    await reads(publish.published.withdrawnBody);
    expect(server.editions.get(id)![0]!.withdrawnAt).not.toBeNull();
  });

  it("says what to do first to someone who is signed out", async () => {
    const { here } = await show();
    await reads(publish.publish.ready);
    await doing(() => here.signIn(NOBODY));
    await reads(publish.cannot.signedOut);
    expect(filled()).toEqual([]);
    expect(button(publish.cannot.signIn)).toBeDefined();
  });
});

/** CAT's clue names an entry the grid does not have. */
const lost: Command = {
  type: "editClue",
  letters: "CAT",
  clueId: "CAT",
  parts: [{ t: "See " }, { ref: { dir: "across", row: 8, col: 8 } }],
};
const titled = (title: string): Command => ({
  type: "setMeta",
  meta: { title },
});

describe("with something in the way, which the list over the foot names", () => {
  it("the foot is empty after an error", async () => {
    const { puzzle } = await show();
    await reads(publish.publish.ready);
    await doing(() => puzzle.store.run(lost));
    expect(foot()?.childElementCount).toBe(0);
  });

  it("changes to what is published can't be published", async () => {
    const { puzzle } = await show();
    await press(publish.publish.action);
    await reads(publish.published.body);
    await doing(() => puzzle.store.run(titled("")));
    await reads(publish.published.changed);
    expect(filled()).toEqual([]);
  });
});

describe("where the puzzle stands", () => {
  /** Its words are every label it can have, so `press` finds the button in the foot. */
  const bar = () => document.querySelector<HTMLElement>("header button")!;
  const verdict = () =>
    document.querySelector(".sw-verdict")?.textContent?.trim();
  /** The bar's button and Review, as the frame has them. */
  async function both(puzzle = ready()): Promise<Opened & { go: () => void }> {
    opened = await openPanels(puzzle);
    const { props, online } = opened;
    const go = vi.fn();
    await doing(() =>
      root.render(
        <TooltipProvider>
          <header>
            <PublishButton
              studio={props.studio}
              online={online}
              waits={false}
              onClick={go}
            />
          </header>
          <Problems {...props} Foot={ReviewFoot} />
        </TooltipProvider>,
      ),
    );
    return { ...opened, go };
  }
  const barReads = (name: string) =>
    waitFor(async () => {
      await doing(() => {});
      expect(bar().getAttribute("aria-label")).toBe(name);
    });

  it("is in the bar and in Review's first line: not published, published, changed since", async () => {
    const { puzzle, go } = await both();
    expect(bar().getAttribute("aria-label")).toBe(publish.publish.action);
    expect(verdict()).toMatch(/^Ready to publish/);

    await press(publish.publish.action);
    await barReads(publish.published.now);
    expect(bar().dataset["variant"]).toBe("secondary");
    expect(verdict()).toBe(publish.published.now);

    await doing(() => puzzle.store.run(says("It purrs")));
    await barReads(publish.published.publishChanges);
    expect(bar().dataset["variant"]).toBe("default");
    expect(verdict()).toMatch(/^Ready to publish/);
    // Taken back, there is nothing to publish again.
    await doing(() => puzzle.store.undo());
    await barReads(publish.published.now);

    await doing(() => puzzle.store.run(titled("")));
    await barReads(publish.published.publishChanges);
    expect(verdict()).toMatch(/^Not ready to publish/);

    await doing(() => bar().click());
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("is not published again once it is withdrawn", async () => {
    const { online } = await both();
    await press(publish.publish.action);
    await barReads(publish.published.now);
    await doing(() => online.publishing.withdraw());
    await barReads(publish.publish.action);
    expect(verdict()).toMatch(/^Ready to publish/);
  });

  it("the button keeps one width: every label it can have is laid out in it", async () => {
    await both();
    const laid = [...bar().querySelectorAll(".sp-standing > span")];
    expect(laid.map((one) => one.textContent)).toEqual([
      publish.publish.action,
      publish.published.now,
      publish.published.publishChanges,
    ]);
    expect(laid.filter((one) => !one.hasAttribute("aria-hidden"))).toHaveLength(
      1,
    );
  });
});

describe("the list of versions", () => {
  it("shows one in the grid with what differs, and nothing can be typed until it goes", async () => {
    const { id, puzzle, server } = await show();
    await doing(() =>
      server.keep(id, "named", drawn(["BAT", "ORE"]), 1, "Bats"),
    );
    await doing(() => opened!.online.versions.refresh());
    await reads("Bats");
    await doing(() =>
      [...document.querySelectorAll<HTMLElement>(ROWS)]
        .find((row) => row.textContent!.includes("Bats"))!
        .click(),
    );
    await reads(versions.squares({ count: 1 }));
    // The clue for BAT is not there, and CAT's is not this entry's.
    const cell = square(Copy.studioGrid.square.changed);
    expect(cell?.getAttribute("aria-label")).toContain("B");
    expect(puzzle.store.read().editable).toBe(false);
    expect(filled()).toContain(versions.use);

    await press(versions.back);
    expect(square(Copy.studioGrid.square.changed)).toBeUndefined();
    expect(puzzle.store.read().editable).toBe(true);
  });

  it("puts one back as the puzzle, and keeps what it replaced", async () => {
    const { id, puzzle, server } = await show();
    await doing(() => server.keep(id, "automatic", ready("Old name"), 1));
    await doing(() => opened!.online.versions.refresh());
    await press([...document.querySelectorAll(ROWS)].at(-1)!.textContent!);
    await reads(versions.nowIs({ text: "Pets" }));
    await press(versions.use);
    await waitFor(async () => {
      await doing(() => {});
      expect(puzzle.store.read().document.meta.title).toBe("Old name");
      expect(puzzle.store.read().editable).toBe(true);
    });
    await reads(versions.why.restore);
  });

  it("keeps the puzzle as it is now under a name", async () => {
    const { id, server } = await show();
    const field = document.querySelector<HTMLInputElement>(
      ".sv-list form input",
    )!;
    await doing(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(field, "Before the weekend");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(versions.nameAction);
    await reads(versions.named({ name: "Before the weekend" }));
    expect(server.versions.get(id)![0]).toMatchObject({
      kind: "named",
      name: "Before the weekend",
    });
  });
});

describe("a sign-in the account no longer takes", () => {
  const { signIn } = publish.cannot;
  /** The buttons that say so, each beside its line. */
  const buttons = () =>
    [...document.querySelectorAll<HTMLElement>("button")].filter(
      (b) => b.textContent === signIn,
    );
  it("has the same button in Review and in Versions, wherever it was noticed", async () => {
    const it = await show();
    await press(publish.publish.action);
    await reads(publish.published.body);
    it.refuseSignIn();
    void it.online.versions.refresh();
    await reads(versions.stopped.signIn);
    expect(buttons()).toHaveLength(1);
    await doing(() => buttons()[0]!.click());
    expect(it.signIns.count).toBe(1);

    // A press of Publish that waits for it, too.
    await doing(() => it.puzzle.store.run(says("It purrs")));
    await press(publish.published.publishChanges);
    await reads(publish.publish.signInToFinish);
    expect(buttons()).toHaveLength(2);
    await doing(() => buttons()[1]!.click());
    expect(it.signIns.count).toBe(2);
  });
});

describe("a named version's menu", () => {
  const row = (label: string): HTMLElement | undefined =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === label,
    );
  const options = (title: string): HTMLElement | null =>
    document.querySelector(
      `[aria-label="${Copy.studio.list.options({ title })}"]`,
    );
  async function choose(title: string, label: string): Promise<void> {
    await waitFor(async () => {
      await doing(() => {});
      expect(options(title)).not.toBeNull();
    });
    await doing(() => {
      options(title)!.focus();
      options(title)!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    await doing(() => row(label)!.click());
  }
  async function named(...names: string[]): Promise<Opened> {
    const it = await show();
    await doing(() => {
      it.server.keep(it.id, "automatic", drawn(["C..", "..."]), 1);
      for (const name of names)
        it.server.keep(it.id, "named", drawn(["BAT", "ORE"]), 1, name);
    });
    await doing(() => it.online.versions.refresh());
    return it;
  }
  const { rename, delete: remove } = Copy.studio.list;
  /** A box gives the keyboard back a moment after it has gone. */
  const hasKeyboard = (element: () => Element | null): Promise<void> =>
    waitFor(async () => {
      await doing(() => {});
      expect(document.activeElement).toBe(element());
    });

  it("renames the version, and one kept by itself has no menu", async () => {
    const { id, server } = await named("Bats");
    await reads(versions.why.automatic);
    expect(document.querySelectorAll(".sv-list .sv-menu")).toHaveLength(1);
    await choose("Bats", rename);
    const field = document.querySelector<HTMLInputElement>(
      '[role="dialog"] input',
    )!;
    expect(field.value).toBe("Bats");
    await doing(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(field, "Flying mice");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(Copy.studio.rename.save);
    await waitFor(async () => {
      await doing(() => {});
      expect(options("Flying mice")).not.toBeNull();
    });
    expect(options("Bats")).toBeNull();
    expect(server.versions.get(id)![0]!.name).toBe("Flying mice");
    await hasKeyboard(() => options("Flying mice"));
  });

  it("asks before it deletes the version, and the keyboard stays in the list", async () => {
    const { id, server } = await named("Bats", "Cats");
    await choose("Bats", remove);
    await reads(versions.delete.title({ name: "Bats" }));
    await press(Copy.studio.create.cancel);
    expect(server.versions.get(id)).toHaveLength(3);
    await hasKeyboard(() => options("Bats"));

    await choose("Bats", remove);
    await press(versions.delete.confirm);
    await waitFor(async () => {
      await doing(() => {});
      expect(options("Bats")).toBeNull();
    });
    expect(server.versions.get(id)!.map(({ name }) => name)).toEqual([
      "Cats",
      null,
    ]);
    await hasKeyboard(() => document.querySelector(".sv-list"));
  });
});

describe("deleting a published puzzle", () => {
  async function ask(over: Partial<PublishingPort> = {}, withdraw = true) {
    const { id, server } = await show();
    await press(publish.publish.action);
    await reads(publish.published.body);
    const onDelete = vi.fn();
    await doing(() =>
      root.render(
        <DeletePublished
          puzzle={{ id, title: "Pets" }}
          port={{ ...server.publishing(), ...over }}
          onDelete={onDelete}
          onClose={() => {}}
        />,
      ),
    );
    if (withdraw)
      await doing(() =>
        document
          .querySelector<HTMLInputElement>('input[type="checkbox"]')!
          .click(),
      );
    await press(publish.delete.confirm);
    return {
      onDelete,
      live: () => server.editions.get(id)![0]!.withdrawnAt === null,
    };
  }

  it("leaves what was published, unless asked to withdraw it too", async () => {
    const left = await ask({}, false);
    expect(left.onDelete).toHaveBeenCalledTimes(1);
    expect(left.live()).toBe(true);
  });

  it("withdraws it first when asked", async () => {
    const { onDelete, live } = await ask();
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    expect(live()).toBe(false);
  });

  it("deletes nothing when the withdrawal fails", async () => {
    const { onDelete } = await ask({
      withdraw: () => Promise.resolve({ status: "offline" }),
    });
    await reads(publish.delete.failed);
    expect(onDelete).not.toHaveBeenCalled();
  });
});
