// @vitest-environment happy-dom
// Publish and versions as a maker meets them, over a stand-in for the server.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/studio";
import { NavPrefsProvider } from "../../ui/useNavPrefs";
import { StudioBoard } from "../board";
import { drawn } from "../contracts/fakes";
import type { Command, PublishingPort, StudioDocument } from "../contracts";
import { NOBODY } from "../account/browser.test-util";
import { VersionList } from "../versions/VersionList";
import { withVersions } from "../versions/WithVersions";
import { DeletePublished } from "./DeletePublished";
import { openPanels } from "./panels.test-util";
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
  vi.waitFor(async () => {
    await doing(() => {});
    expect(text()).toContain(line);
  });
const button = (label: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find(
    (b) => b.textContent === label,
  );
async function press(label: string): Promise<void> {
  await vi.waitFor(async () => {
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

describe("the foot of Errors and warnings", () => {
  it("counts what is left, and has no button until there is nothing", async () => {
    const { puzzle } = await show(ready(""));
    await reads(publish.publish.fix({ count: 1 }));
    expect(filled()).toEqual([]);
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
    await vi.waitFor(async () => {
      await doing(() => {});
      expect(
        document.querySelector<HTMLInputElement>(
          `[aria-label="${publish.room.link}"]`,
        )?.value,
      ).toBe("https://crossy.party/game/g1?code=CODE1");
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
    await vi.waitFor(() => expect(server.editions.get(id)).toHaveLength(2));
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

describe("the list of versions", () => {
  it("shows one in the grid with what differs, and nothing can be typed until it goes", async () => {
    const { id, puzzle, server } = await show();
    await doing(() =>
      server.keep(id, "named", drawn(["BAT", "ORE"]), 1, "Bats"),
    );
    await doing(() => opened!.online.versions.refresh());
    await reads("Bats");
    await doing(() =>
      [...document.querySelectorAll<HTMLElement>(".sv-row")]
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
    await press([...document.querySelectorAll(".sv-row")].at(-1)!.textContent!);
    await reads(versions.nowIs({ text: "Pets" }));
    await press(versions.use);
    await vi.waitFor(async () => {
      await doing(() => {});
      expect(puzzle.store.read().document.meta.title).toBe("Old name");
      expect(puzzle.store.read().editable).toBe(true);
    });
    await reads(versions.why.restore);
  });

  it("keeps the puzzle as it is now under a name", async () => {
    const { id, server } = await show();
    const field = document.querySelector<HTMLInputElement>(".sv-naming input")!;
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
    await vi.waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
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
