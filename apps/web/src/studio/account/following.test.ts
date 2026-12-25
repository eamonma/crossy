// An open puzzle and the account: what a page shows and sends, from the store down to the account.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { merge } from "@crossy/studio";
import { drawing, drawn } from "../contracts/fakes";
import type { Command, SessionSource } from "../contracts";
import { createMockIdentity } from "../../identity";
import { createDeletingAccounts } from "../../identity/deletingAccount";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { ME, NOBODY, openBrowser } from "./browser.test-util";
import type { Browser } from "./browser.test-util";
import { alwaysClash, createMemoryAccount } from "./memoryAccount.test-util";
import type { MemoryAccount } from "./memoryAccount.test-util";
import { createSessionSource } from "./session";

let account: MemoryAccount;
let open: { close(): void }[] = [];
beforeEach(() => {
  // Only the timers: IndexedDB goes on by itself.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  account = createMemoryAccount();
  open = [];
});
afterEach(() => {
  for (const each of open) each.close();
  vi.useRealTimers();
});

const browser = (
  session = ME,
  merge = alwaysClash,
  source?: SessionSource,
): Browser => {
  const made = openBrowser(account, session, merge, source);
  open.unshift(made.puzzles);
  return made;
};
async function page(from: Browser, id: string): Promise<OpenedPuzzle> {
  const puzzle = await from.page(id);
  open.unshift(puzzle);
  return puzzle;
}
const editable = (puzzle: OpenedPuzzle): Promise<void> =>
  until(() => expect(puzzle.store.read().editable).toBe(true));
const letter = (square: number, value: string): Command => ({
  type: "fill",
  squares: [square],
  values: [value],
});
const row = (puzzle: OpenedPuzzle): string =>
  drawing(puzzle.store.read().document)[0]!;
const there = (id: string): string =>
  drawing(account.puzzles.get(id)!.document)[0]!;
const status = (puzzle: OpenedPuzzle) =>
  puzzle.notice.read().account?.status.status;
/** Let time pass, a little at a time, until this holds. A minute is long enough for anything. */
async function until(check: () => void): Promise<void> {
  for (let i = 0; i < 1200; i += 1) {
    try {
      return check();
    } catch {
      await pass(50);
    }
  }
  check();
}
async function pass(ms: number): Promise<void> {
  for (let gone = 0; gone < ms; gone += 50) {
    await vi.advanceTimersByTimeAsync(50);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/** A puzzle in the account and open in a browser. */
async function begin(merging = alwaysClash, rows = ["..."]) {
  const here = browser(ME, merging);
  const id = await here.puzzles.create(drawn(rows));
  const puzzle = await page(here, id);
  await editable(puzzle);
  await until(() => expect(status(puzzle)).toBe("saved"));
  return { here, id, puzzle };
}

describe("an open puzzle that is in the account", () => {
  it("sends what is typed after a moment of quiet, and says so", async () => {
    const { id, puzzle } = await begin();
    puzzle.store.run(letter(0, "C"));
    expect(status(puzzle)).toBe("saving");
    puzzle.store.run(letter(1, "A"));
    await until(() => expect(there(id)).toBe("CA."));
    await until(() => expect(status(puzzle)).toBe("saved"));
    expect(account.puzzles.get(id)!.revision).toBe(2);
  });

  it("INV-S6: sends at once when the page is left, which a phone may stop before the quiet is up", async () => {
    const { id, puzzle } = await begin();
    puzzle.store.run(letter(0, "C"));
    const left = Date.now();
    puzzle.leaving();
    await until(() => expect(there(id)).toBe("C.."));
    expect(Date.now() - left).toBeLessThan(1_000);
  });

  it("INV-S6: merges another device's changes into the page, and ends its undo steps", async () => {
    const { here, id, puzzle } = await begin(merge, ["...", "###", "..."]);
    const phone = await page(browser(ME, merge), id);
    await editable(phone);
    puzzle.store.run(letter(0, "C"));
    phone.store.run(letter(8, "T"));
    const both = ["C..", "###", "..T"];
    await until(() =>
      expect(drawing(account.puzzles.get(id)!.document)).toEqual(both),
    );
    here.tell("look");
    const shown = (page: OpenedPuzzle) => drawing(page.store.read().document);
    await until(() => expect(shown(puzzle)).toEqual(both));
    expect(puzzle.store.read().canUndo).toBe(false);
    expect(puzzle.notice.read().account!.clashes).toBe(0);
    // A reload finds what the page showed.
    puzzle.close();
    const again = await page(here, id);
    expect(shown(again)).toEqual(both);
  });

  it("INV-S6: a clash keeps what is on this page, the other copy as a version, and says so once", async () => {
    const { here, id, puzzle } = await begin();
    const phone = await page(browser(), id);
    await editable(phone);
    phone.store.run(letter(0, "D"));
    await until(() => expect(there(id)).toBe("D.."));
    puzzle.store.run(letter(0, "C"));
    await until(() => expect(there(id)).toBe("C.."));
    await until(() =>
      expect(puzzle.notice.read().account).toEqual({
        status: { status: "saved" },
        clashes: 1,
        there: true,
        held: expect.objectContaining({ revision: 3 }),
      }),
    );
    expect(account.puzzles.get(id)!.versions.map((v) => drawing(v)[0])).toEqual(
      ["D.."],
    );
    here.tell("look");
    expect(row(puzzle)).toBe("C..");
  });

  it("INV-S6: sends what a page left behind, from the list", async () => {
    const { here, id, puzzle } = await begin();
    here.online.is = false;
    puzzle.store.run(letter(0, "C"));
    await until(() => expect(status(puzzle)).toBe("offline"));
    puzzle.store.run(letter(1, "A"));
    puzzle.close();
    here.online.is = true;
    here.tell("online");
    await until(() => expect(there(id)).toBe("CA."));
    expect(account.puzzles.get(id)!.versions).toEqual([]);
  });

  it("is sent only by the tab that edits it", async () => {
    const { here, id, puzzle } = await begin();
    const other = await page(here, id);
    await until(() => expect(other.notice.read().elsewhere).toBe(true));
    expect(other.notice.read().account).toBeNull();
    puzzle.store.run(letter(0, "C"));
    other.editHere();
    await editable(other);
    await until(() => expect(puzzle.notice.read().account).toBeNull());
    other.store.run(letter(1, "A"));
    await until(() => expect(there(id)).toBe("CA."));
    await until(() => expect(status(other)).toBe("saved"));
    expect(account.puzzles.get(id)!.versions).toEqual([]);
  });

  it("INV-S6: keeps a puzzle another device deleted, and restores it with what is here", async () => {
    const { here, id, puzzle } = await begin();
    account.puzzles.get(id)!.deletedAt = Date.now();
    puzzle.store.run(letter(0, "C"));
    await until(() => expect(status(puzzle)).toBe("deleted"));
    expect(row(puzzle)).toBe("C..");
    await puzzle.restore();
    await until(() => expect(there(id)).toBe("C.."));
    expect(account.puzzles.get(id)!.deletedAt).toBeNull();
    expect(await here.titles()).toEqual([id]);
  });

  it("stops for good when the account no longer has it, until its maker saves it there again", async () => {
    const { here, id, puzzle } = await begin();
    account.puzzles.clear();
    puzzle.store.run(letter(0, "C"));
    await until(() => expect(status(puzzle)).toBe("gone"));
    puzzle.store.run(letter(1, "A"));
    await pass(20_000);
    here.tell("online");
    await pass(20_000);
    expect(account.puzzles.size).toBe(0);
    expect(status(puzzle)).toBe("gone");
    await here.puzzles.saveToAccount(id);
    await until(() => expect(there(id)).toBe("CA."));
    await until(() => expect(status(puzzle)).toBe("saved"));
  });

  it("starts when the puzzle is saved there while it was being found not to be", async () => {
    const here = browser(NOBODY);
    const id = await here.puzzles.create(drawn(["CAT"]));
    here.signIn(ME);
    // Each answer to "is it in the account?" is slow to come, and as old as the question.
    const { follow } = here.puzzles;
    const waiting: (() => void)[] = [];
    let slow = true;
    here.puzzles.follow = async (...of) => {
      const answer = await follow(...of);
      if (slow) await new Promise<void>((resolve) => waiting.push(resolve));
      return answer;
    };
    const puzzle = await page(here, id);
    await until(() => expect(waiting).toHaveLength(1));
    await here.puzzles.saveToAccount(id);
    await pass(100);
    slow = false;
    waiting[0]!();
    await until(() => expect(status(puzzle)).toBe("saved"));
    expect(there(id)).toBe("CAT");
  });

  it("starts when its maker signs in and saves it there, and stops at a sign-out", async () => {
    const here = browser(NOBODY);
    const id = await here.puzzles.create(drawn(["..."]));
    const puzzle = await page(here, id);
    await editable(puzzle);
    here.signIn(ME);
    puzzle.store.run(letter(0, "C"));
    await pass(20_000);
    expect(account.puzzles.size).toBe(0);
    await here.puzzles.saveToAccount(id);
    await until(() => expect(there(id)).toBe("C.."));
    here.signIn(NOBODY);
    puzzle.store.run(letter(1, "A"));
    await pass(20_000);
    expect(there(id)).toBe("C..");
    expect(puzzle.notice.read().account).toBeNull();
  });

  it("says a puzzle is only here, to a maker whose others go to the account", async () => {
    const here = browser(NOBODY);
    const id = await here.puzzles.create(drawn(["..."]));
    here.signIn(ME);
    const puzzle = await page(here, id);
    await until(() => expect(status(puzzle)).toBe("here"));
    puzzle.store.run(letter(0, "C"));
    await pass(5000);
    expect(status(puzzle)).toBe("here");
  });
});

describe("when a deletion of the account fails", () => {
  function deviceOf() {
    const deleting = createDeletingAccounts(null);
    const identity = deleting.clearOnSignIn(
      createMockIdentity({ features: ["studio"] }),
    );
    const session = createSessionSource({
      identity,
      deleting,
      storage: null,
      moments: () => () => {},
    });
    return { identity, deleting, here: browser(NOBODY, alwaysClash, session) };
  }

  it("never says saved while nothing is sent, and sends it all after a fresh sign-in", async () => {
    const { identity, deleting, here } = deviceOf();
    await identity.signInWithProvider("discord");
    const maker = identity.getSession()!.userId;
    await pass(50);
    const id = await here.puzzles.create(drawn(["..."]));
    const puzzle = await page(here, id);
    await editable(puzzle);
    await until(() => expect(status(puzzle)).toBe("saved"));

    // The mark goes up, the request fails, and the maker types on.
    deleting.mark(maker);
    await until(() => expect(status(puzzle)).toBe("notSignedIn"));
    const said = new Set<string | undefined>();
    puzzle.notice.subscribe(() => said.add(status(puzzle)));
    puzzle.store.run(letter(0, "C"));
    here.tell("online");
    here.tell("look");
    await pass(60_000);
    expect(status(puzzle)).toBe("notSignedIn");
    expect(said).not.toContain("saved");
    expect(there(id)).toBe("...");
    expect(await here.titles()).toEqual([id]);

    await identity.signOut();
    await identity.signInWithProvider("discord");
    await until(() => expect(there(id)).toBe("C.."));
    await until(() => expect(status(puzzle)).toBe("saved"));
  });

  it("does not stop another account in the same browser", async () => {
    const { identity, deleting, here } = deviceOf();
    deleting.mark("someone-else");
    await identity.signInWithProvider("discord");
    await pass(50);
    const id = await here.puzzles.create(drawn(["CAT"]));
    await until(() => expect(there(id)).toBe("CAT"));
  });
});
