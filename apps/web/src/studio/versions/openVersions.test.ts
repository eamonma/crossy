// The versions of an open puzzle, over a stand-in for the server and the real store, saving and
// syncing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawing, drawn } from "../contracts/fakes";
import type { Command } from "../contracts";
import { ME, openBrowser } from "../account/browser.test-util";
import { createMemoryAccount } from "../account/memoryAccount.test-util";
import type { Carry, MemoryAccount } from "../account/memoryAccount.test-util";
import { accountCopyOf } from "../account/saved";
import { createMemoryPublishing } from "../publishing/memoryPublishing.test-util";
import type { MemoryPublishing } from "../publishing/memoryPublishing.test-util";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { openVersions } from "./openVersions";

let account: MemoryAccount;
let server: MemoryPublishing;
let open: { close(): void }[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  account = createMemoryAccount();
  server = createMemoryPublishing(account);
  open = [];
});
afterEach(() => {
  for (const each of open) each.close();
  vi.useRealTimers();
});
async function until(check: () => void): Promise<void> {
  for (let i = 0; i < 1200; i += 1) {
    try {
      return check();
    } catch {
      await vi.advanceTimersByTimeAsync(50);
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  check();
}
const letter = (square: number, value: string): Command => ({
  type: "fill",
  squares: [square],
  values: [value],
});
const row = (puzzle: OpenedPuzzle): string =>
  drawing(puzzle.store.read().document)[0]!;
const there = (id: string): string =>
  drawing(account.puzzles.get(id)!.document)[0]!;

async function begin(carry?: Carry) {
  const here = openBrowser(account, ME);
  open.unshift(here.puzzles);
  const id = await here.puzzles.create(drawn(["CAT"]));
  const puzzle = await here.page(id);
  open.unshift(puzzle);
  await until(() => expect(puzzle.notice.read().account?.held).toBeTruthy());
  const versions = openVersions({
    id,
    port: server.versionsPort(carry),
    copy: accountCopyOf(puzzle, () => false),
  });
  open.unshift(versions);
  return { here, id, puzzle, versions };
}
/** Each answer is lost once, after the call has landed. */
function lossy(): Carry {
  let calls = 0;
  return (deliver) => {
    const answer = deliver();
    calls += 1;
    return Promise.resolve(calls % 2 === 0 ? answer : { status: "offline" });
  };
}

describe("a puzzle's versions", () => {
  it("lists the newest, then older ones when asked", async () => {
    const { id, versions } = await begin();
    for (let i = 1; i <= 6; i += 1)
      server.keep(id, "automatic", drawn(["C.."]), i);
    await versions.refresh();
    expect(versions.read().versions!.map((v) => v.revision)).toEqual([
      6, 5, 4, 3,
    ]);
    expect(versions.read().older).toBe(true);
    await versions.more();
    expect(versions.read().versions!.map((v) => v.revision)).toEqual([
      6, 5, 4, 3, 2, 1,
    ]);
    expect(versions.read().older).toBe(false);
  });

  it("shows the last one chosen, whichever arrives first", async () => {
    const waiting: (() => void)[] = [];
    let slow = false;
    const { id, versions } = await begin(async (deliver) => {
      if (slow) await new Promise<void>((resolve) => waiting.push(resolve));
      return deliver();
    });
    server.keep(id, "automatic", drawn(["ONE"]), 1);
    server.keep(id, "automatic", drawn(["TWO"]), 2);
    await versions.refresh();
    const [two, one] = versions.read().versions!;
    slow = true;
    void versions.choose(one!);
    void versions.choose(two!);
    expect(versions.read().chosen).toMatchObject({ document: null });
    waiting[1]!();
    waiting[0]!();
    await until(() => expect(versions.read().chosen!.document).not.toBeNull());
    expect(drawing(versions.read().chosen!.document!)).toEqual(["TWO"]);
    await versions.choose(null);
    expect(versions.read().chosen).toBeNull();
  });

  it("INV-S6: using one keeps what was here, saved first, though every answer is lost once", async () => {
    const { id, puzzle, versions } = await begin(lossy());
    server.keep(id, "named", drawn(["OLD"]), 1, "Before");
    void versions.refresh();
    await until(() => expect(versions.read().versions).toHaveLength(1));
    void versions.choose(versions.read().versions![0]!);
    await until(() => expect(versions.read().chosen?.document).toBeTruthy());
    puzzle.store.run(letter(0, "B"));
    void versions.use();
    expect(versions.read().busy).toBe("using");
    await until(() => expect(versions.read().busy).toBeNull());
    expect(row(puzzle)).toBe("OLD");
    expect(there(id)).toBe("OLD");
    expect(versions.read()).toMatchObject({ chosen: null, stop: null });
    await until(() =>
      expect(versions.read().versions?.map((v) => v.kind)).toEqual([
        "restore",
        "named",
      ]),
    );
    expect(drawing(server.versions.get(id)![0]!.document)).toEqual(["BAT"]);
  });

  it("ends at once when the version is what is here already", async () => {
    const { id, puzzle, versions } = await begin();
    server.keep(id, "named", drawn(["CAT"]), 1, "Same");
    await versions.refresh();
    await versions.choose(versions.read().versions![0]!);
    void versions.use();
    await until(() => expect(versions.read().chosen).toBeNull());
    expect(versions.read()).toMatchObject({ busy: null, stop: null });
    expect(row(puzzle)).toBe("CAT");
    expect(account.puzzles.get(id)!.revision).toBe(1);
  });

  it("does not use one over another device's change, and shows that change", async () => {
    const { id, puzzle, versions } = await begin();
    server.keep(id, "named", drawn(["OLD"]), 1, "Before");
    await versions.refresh();
    await versions.choose(versions.read().versions![0]!);
    const kept = account.puzzles.get(id)!;
    kept.document = drawn(["CAR"]);
    kept.revision += 1;
    void versions.use();
    await until(() => expect(versions.read().stop).toBe("movedOn"));
    await until(() => expect(row(puzzle)).toBe("CAR"));
    expect(there(id)).toBe("CAR");
    // The version is still chosen, to use on purpose.
    void versions.use();
    await until(() => expect(there(id)).toBe("OLD"));
  });

  it("names what is here now once it is saved, and once only", async () => {
    const { id, puzzle, versions } = await begin(lossy());
    puzzle.store.run(letter(0, "B"));
    void versions.name("  First corner ");
    await until(() => expect(versions.read().named).not.toBeNull());
    expect(versions.read().named!.name).toBe("First corner");
    expect(server.versions.get(id)).toHaveLength(1);
    expect(drawing(server.versions.get(id)![0]!.document)).toEqual(["BAT"]);
    await versions.name("   ");
    expect(server.versions.get(id)).toHaveLength(1);
  });

  it("renames and deletes named ones, though every answer is lost once, and leaves the puzzle and the rest alone", async () => {
    const { id, puzzle, versions } = await begin(lossy());
    // More than one page of them, so what was asked for with Show older stays.
    for (let i = 1; i <= 5; i += 1)
      server.keep(id, "named", drawn(["OLD"]), 1, `Name ${i}`);
    void versions.refresh();
    await until(() => expect(versions.read().versions).toHaveLength(4));
    void versions.more();
    await until(() => expect(versions.read().versions).toHaveLength(5));
    const listed = () => versions.read().versions!.map(({ name }) => name);
    const [, second, , , last] = versions.read().versions!;

    void versions.rename(last!, "  First corner ");
    expect(versions.read().busy).toBe("changing");
    await until(() => expect(versions.read().busy).toBeNull());
    expect(listed()).toEqual([
      "Name 5",
      "Name 4",
      "Name 3",
      "Name 2",
      "First corner",
    ]);

    void versions.choose(second!);
    await until(() => expect(versions.read().chosen?.document).toBeTruthy());
    void versions.remove(second!);
    await until(() => expect(versions.read().busy).toBeNull());
    expect(listed()).toEqual(["Name 5", "Name 3", "Name 2", "First corner"]);
    // The deleted one was in the grid.
    expect(versions.read()).toMatchObject({ chosen: null, stop: null });
    expect(server.versions.get(id)!.map(({ name }) => name)).toEqual(listed());
    expect(row(puzzle)).toBe("CAT");
  });

  it("does not rename one that another device deleted, and lists it no more", async () => {
    const { id, versions } = await begin();
    server.keep(id, "named", drawn(["OLD"]), 1, "Before");
    await versions.refresh();
    const [before] = versions.read().versions!;
    server.versions.set(id, []);
    await versions.rename(before!, "After");
    expect(versions.read()).toMatchObject({
      versions: [],
      stop: "none",
      busy: null,
    });
  });

  it("finds the copy that lost a clash, and puts it back", async () => {
    const { id, puzzle, versions } = await begin();
    const kept = account.puzzles.get(id)!;
    kept.document = drawn(["HAT"]);
    kept.revision += 1;
    puzzle.store.run(letter(0, "B"));
    await until(() => expect(puzzle.notice.read().account!.clashes).toBe(1));
    void versions.chooseClash();
    await until(() => expect(versions.read().chosen?.document).toBeTruthy());
    expect(drawing(versions.read().chosen!.document!)).toEqual(["HAT"]);
    void versions.use();
    await until(() => expect(row(puzzle)).toBe("HAT"));
    await until(() =>
      expect(versions.read().versions?.map((v) => v.kind)).toEqual([
        "restore",
        "clash",
      ]),
    );
  });

  it("says why nothing happened: offline, or a version that has gone", async () => {
    const { here, id, puzzle, versions } = await begin();
    const old = server.keep(id, "automatic", drawn(["OLD"]), 1);
    await versions.refresh();
    here.online.is = false;
    puzzle.store.run(letter(0, "B"));
    void versions.name("Here");
    await until(() => expect(versions.read().stop).toBe("offline"));
    server.versions.set(id, []);
    await versions.choose({ ...old });
    expect(versions.read()).toMatchObject({ stop: "none", chosen: null });
  });
});
