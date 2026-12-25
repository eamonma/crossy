// What one maker's open page does once someone else has signed in on the same browser: the work it
// still has to save or send stays its maker's, and nothing is asked in the other's name.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawing, drawn } from "../contracts/fakes";
import type { MakerSession } from "../contracts";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { ME, openBrowser } from "./browser.test-util";
import type { Browser } from "./browser.test-util";
import { createMemoryAccount } from "./memoryAccount.test-util";
import type { MemoryAccount } from "./memoryAccount.test-util";

const OTHER: MakerSession = { account: "other", mayStart: true };

let account: MemoryAccount;
let here: Browser;
let open: { close(): void }[];
beforeEach(() => {
  account = createMemoryAccount();
  here = openBrowser(account, ME);
  open = [];
});
afterEach(() => {
  for (const each of open) each.close();
  here.puzzles.close();
});

const CAT = drawn(["CAT"]);
async function begin(): Promise<{ id: string; puzzle: OpenedPuzzle }> {
  const id = await here.puzzles.create(CAT);
  const puzzle = await here.page(id);
  open.unshift(puzzle);
  await vi.waitFor(() => {
    expect(puzzle.store.read().editable).toBe(true);
    expect(puzzle.notice.read().account?.held).toBeTruthy();
  });
  return { id, puzzle };
}

describe("a page whose maker is no longer the one signed in", () => {
  it("INV-S10: the copy two saves leave behind is its maker's, whoever has signed in since", async () => {
    const { id, puzzle } = await begin();
    puzzle.store.run({ type: "fill", squares: [0], values: ["R"] });
    // Another tab saves first, and someone else signs in before this page has saved.
    const { revision } = (await here.device.open(id))!;
    await here.device.save(id, drawn(["DOG"]), revision);
    here.signIn(OTHER);
    await puzzle.save();
    await vi.waitFor(() => expect(puzzle.notice.read().copyId).not.toBeNull());
    const copy = puzzle.notice.read().copyId!;
    expect((await here.device.record(copy))?.owner).toBe("me");
    expect(await here.puzzles.list()).toEqual([]);
    expect(await here.puzzles.open(copy)).toBeNull();
    // It is all there for its maker, in their own account.
    here.signIn(ME);
    await vi.waitFor(() => {
      const kept = account.puzzles.get(copy);
      expect(kept?.owner).toBe("me");
      expect(drawing(kept!.document)).toEqual(["RAT"]);
    });
  });
});
