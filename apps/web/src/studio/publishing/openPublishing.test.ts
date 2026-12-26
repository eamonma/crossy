// Publishing an open puzzle, from a press to the room, over a stand-in for the server and the real
// store, saving and syncing. A press makes one edition or none, whatever happens to its answer.
import { compile } from "@crossy/studio";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawn } from "../contracts/fakes";
import type { Command, Publishing, StudioDocument } from "../contracts";
import { ME, openBrowser } from "../account/browser.test-util";
import type { Browser } from "../account/browser.test-util";
import { createMemoryAccount } from "../account/memoryAccount.test-util";
import type { Carry, MemoryAccount } from "../account/memoryAccount.test-util";
import { accountCopyOf } from "../account/saved";
import { randomFrom } from "../account/random.test-util";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { createMemoryPublishing } from "./memoryPublishing.test-util";
import type { MemoryPublishing } from "./memoryPublishing.test-util";
import { openPublishing } from "./openPublishing";
import { createPressStore } from "./pressStore";
import { printOf } from "./print";

let account: MemoryAccount;
let server: MemoryPublishing;
let open: { close(): void }[] = [];
let kept: Map<string, string>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  account = createMemoryAccount();
  server = createMemoryPublishing(account);
  open = [];
  kept = new Map();
});
afterEach(() => {
  for (const each of open) each.close();
  vi.useRealTimers();
});

async function pass(ms: number): Promise<void> {
  for (let gone = 0; gone < ms; gone += 50) {
    await vi.advanceTimersByTimeAsync(50);
    await new Promise((resolve) => setImmediate(resolve));
  }
}
async function until(check: () => void): Promise<void> {
  for (let i = 0; i < 2400; i += 1) {
    try {
      return check();
    } catch {
      await pass(50);
    }
  }
  check();
}

/** A puzzle that could be published: CAT over ORE, with a clue for every entry. */
function ready(): StudioDocument {
  const document = drawn(["CAT", "ORE"]);
  const clue = (letters: string) => ({
    clues: [
      {
        id: letters,
        parts: [{ t: `clue for ${letters}` }],
        source: "maker" as const,
        accepted: true,
      },
    ],
  });
  return {
    ...document,
    meta: { ...document.meta, title: "Pets" },
    answers: Object.fromEntries(
      ["CAT", "ORE", "CO", "AR", "TE"].map((l) => [l, clue(l)]),
    ),
  };
}
const says = (text: string): Command => ({
  type: "editClue",
  letters: "CAT",
  clueId: "CAT",
  parts: [{ t: text }],
});

let keys = 0;
/** A page on a puzzle that is in the account, and publishing beside it. */
async function begin(
  {
    carry,
    document = ready(),
  }: { carry?: Carry; document?: StudioDocument } = {},
  here: Browser = openBrowser(account, ME),
  id?: string,
) {
  open.unshift(here.puzzles);
  id ??= await here.puzzles.create(document);
  const puzzle = await here.page(id);
  open.unshift(puzzle);
  await until(() => expect(puzzle.notice.read().account?.held).toBeTruthy());
  const publishing = publishingFor(id, puzzle, carry);
  return { here, id, puzzle, publishing };
}
function publishingFor(
  id: string,
  puzzle: OpenedPuzzle,
  carry?: Carry,
): Publishing {
  const publishing = openPublishing({
    id,
    port: server.publishing(carry),
    versions: server.versionsPort(),
    copy: accountCopyOf(puzzle, () => false),
    presses: createPressStore({
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
      removeItem: (key) => void kept.delete(key),
    }),
    newKey: () => `k${++keys}`,
    signedIn: () => ME.account,
  });
  open.unshift(publishing);
  return publishing;
}
const press = (puzzle: OpenedPuzzle, publishing: Publishing): void =>
  void publishing.publish(puzzle.store.read().document);
const editions = (id: string) => server.editions.get(id) ?? [];

describe("what another device published", () => {
  it("is heard when the page is looked at again, and so is that device withdrawing it", async () => {
    const { id, puzzle, publishing } = await begin();
    await until(() => expect(publishing.read().editions).toEqual([]));
    const elsewhere = server.publishing();
    const { revision } = account.puzzles.get(id)!;
    await elsewhere.publish(id, revision, "elsewhere");
    publishing.wake();
    await until(() => expect(publishing.read().editions).toHaveLength(1));
    await until(() =>
      expect(publishing.read()).toMatchObject({
        print: printOf(puzzle.store.read().document),
        room: { step: "none" },
      }),
    );
    await elsewhere.withdraw(id, 1);
    publishing.wake();
    await until(() =>
      expect(publishing.read().editions![0]!.withdrawnAt).not.toBeNull(),
    );
    expect(publishing.read().stop).toBeNull();
  });

  it("is not asked for twice at once, and an answer from before a press does not undo the press", async () => {
    const asked: (() => void)[] = [];
    let slow = false;
    const real = server.publishing();
    const port = {
      ...real,
      async editions(id: string) {
        const answer = await real.editions(id);
        if (slow) await new Promise<void>((resolve) => asked.push(resolve));
        return answer;
      },
    };
    server.publishing = () => port;
    const { puzzle, publishing } = await begin();
    await until(() => expect(publishing.read().editions).toEqual([]));
    slow = true;
    publishing.wake();
    publishing.wake();
    await until(() => expect(asked).toHaveLength(1));
    press(puzzle, publishing);
    await until(() => expect(publishing.read().editions).toHaveLength(1));
    slow = false;
    asked[0]!();
    await pass(200);
    expect(asked).toHaveLength(1);
    expect(publishing.read().editions).toHaveLength(1);
  });
});

describe("a press of Publish", () => {
  it("waits for what was just typed to be saved, and publishes that", async () => {
    const { id, puzzle, publishing } = await begin();
    await until(() => expect(publishing.read().editions).toEqual([]));
    puzzle.store.run(says("A pet"));
    press(puzzle, publishing);
    expect(publishing.read().publishing).toBe("saving");
    await until(() => expect(publishing.read().publishing).toBeNull());
    expect(editions(id)).toHaveLength(1);
    expect(editions(id)[0]!.revision).toBe(account.puzzles.get(id)!.revision);
    const state = publishing.read();
    expect(state.editions).toEqual(editions(id));
    expect(state.stop).toBeNull();
    expect(state.print).toBe(printOf(puzzle.store.read().document));
  });

  it("INV-S6: a lost answer makes one edition, however often it is asked", async () => {
    let calls = 0;
    const carry: Carry = (deliver) => {
      const answer = deliver();
      calls += 1;
      return Promise.resolve(
        calls % 4 === 0 ? answer : { status: "offline" as const },
      );
    };
    const { id, puzzle, publishing } = await begin({ carry });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().trouble).toBe("offline"));
    expect(publishing.read().publishing).toBe("sent");
    await until(() => expect(publishing.read().publishing).toBeNull());
    expect(editions(id)).toHaveLength(1);
    await until(() => expect(publishing.read().trouble).toBeNull());
  });

  it("asks again with the same key after the page is gone, and does not publish twice", async () => {
    const never: Carry = (deliver) => {
      deliver();
      return Promise.resolve({ status: "offline" });
    };
    const { here, id, puzzle, publishing } = await begin({ carry: never });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().trouble).toBe("offline"));
    publishing.close();
    puzzle.close();
    expect(kept.size).toBe(1);

    const again = await begin({}, here, id);
    await until(() => expect(again.publishing.read().editions).toHaveLength(1));
    await until(() => expect(again.publishing.read().publishing).toBeNull());
    expect(editions(id)).toHaveLength(1);
    // It knows what was published, though the page that sent it never heard.
    expect(again.publishing.read().print).toBe(
      printOf(again.puzzle.store.read().document),
    );
  });

  it("is dropped, not redirected, when the puzzle moved on before it landed", async () => {
    const { here, id, puzzle, publishing } = await begin({
      carry: () => Promise.resolve({ status: "offline" }),
    });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().trouble).toBe("offline"));
    publishing.close();
    puzzle.store.run(says("Something else"));
    const revision = account.puzzles.get(id)!.revision;
    await until(() =>
      expect(account.puzzles.get(id)!.revision).toBeGreaterThan(revision),
    );
    puzzle.close();
    const again = await begin({}, here, id);
    await until(() =>
      expect(again.publishing.read().stop).toEqual({ why: "movedOn" }),
    );
    expect(editions(id)).toEqual([]);
  });

  it("comes to nothing when the maker types on before it is saved", async () => {
    const { id, puzzle, publishing } = await begin();
    puzzle.store.run(says("One"));
    press(puzzle, publishing);
    puzzle.store.run(says("One and a ha"));
    await until(() =>
      expect(publishing.read().stop).toEqual({ why: "movedOn" }),
    );
    expect(editions(id)).toEqual([]);
    // A private note is not such a change.
    press(puzzle, publishing);
    puzzle.store.run({ type: "setNotes", notes: "Check 1 Across" });
    await until(() => expect(editions(id)).toHaveLength(1));
  });

  it("stops for a clash, so the maker says which copy is meant", async () => {
    const { id, puzzle, publishing } = await begin();
    const kept = account.puzzles.get(id)!;
    const other = structuredClone(kept.document);
    other.answers.CAT!.clues[0]!.parts = [{ t: "Theirs" }];
    kept.document = other;
    kept.revision += 1;
    puzzle.store.run(says("Mine"));
    press(puzzle, publishing);
    await until(() => expect(publishing.read().stop).toEqual({ why: "clash" }));
    expect(editions(id)).toEqual([]);
    // Pressed again, it is published as it stands.
    press(puzzle, publishing);
    await until(() => expect(editions(id)).toHaveLength(1));
  });

  it("says why it cannot be, and publishes nothing", async () => {
    const { here, id, puzzle, publishing } = await begin();
    here.online.is = false;
    puzzle.store.run(says("Offline"));
    press(puzzle, publishing);
    await until(() =>
      expect(publishing.read()).toMatchObject({
        publishing: null,
        stop: { why: "offline" },
      }),
    );
    expect(editions(id)).toEqual([]);
  });

  it("does not go on saying it is offline once it is not", async () => {
    const { here, puzzle, publishing } = await begin();
    here.online.is = false;
    puzzle.store.run(says("Offline"));
    press(puzzle, publishing);
    await until(() =>
      expect(publishing.read().stop).toEqual({ why: "offline" }),
    );
    here.online.is = true;
    await until(() => expect(publishing.read().stop).toBeNull());
  });

  it("INV-S12: says what is not ready in what the account holds", async () => {
    const document = ready();
    const { id, puzzle, publishing } = await begin({
      document: { ...document, meta: { ...document.meta, title: "" } },
    });
    press(puzzle, publishing);
    await until(() =>
      expect(publishing.read().stop).toMatchObject({
        why: "notReady",
        errors: [{ code: "TITLE_MISSING" }],
      }),
    );
    expect(editions(id)).toEqual([]);
  });
});

describe("what people solve now", () => {
  it("does not change with a note, and does with a clue or a title", async () => {
    const { puzzle, publishing } = await begin();
    press(puzzle, publishing);
    await until(() => expect(publishing.read().editions).toHaveLength(1));
    const now = () => printOf(puzzle.store.read().document);
    const { print } = publishing.read();
    puzzle.store.run({ type: "setNotes", notes: "Too easy?" });
    puzzle.store.run({
      type: "setAnswer",
      letters: "CAT",
      fields: { note: "private" },
    });
    expect(now()).toBe(print);
    puzzle.store.run(says("Another clue"));
    expect(now()).not.toBe(print);
    puzzle.store.undo();
    expect(now()).toBe(print);
    puzzle.store.run({ type: "setMeta", meta: { title: "Cats" } });
    expect(now()).not.toBe(print);
  });

  it("a new title joins the edition there is, and is not a change after that, on the next page too", async () => {
    const { here, id, puzzle, publishing } = await begin();
    press(puzzle, publishing);
    await until(() => expect(publishing.read().editions).toHaveLength(1));
    puzzle.store.run({ type: "setMeta", meta: { title: "Cats" } });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().publishing).toBeNull());
    expect(editions(id)).toHaveLength(1);
    const now = printOf(puzzle.store.read().document);
    expect(publishing.read().print).toBe(now);
    publishing.close();
    puzzle.close();
    const again = await begin({}, here, id);
    await until(() => expect(again.publishing.read().print).toBe(now));
  });

  it("is read from the version kept at publishing, on a device that did not publish", async () => {
    const { id, puzzle, publishing } = await begin();
    press(puzzle, publishing);
    await until(() => expect(publishing.read().editions).toHaveLength(1));
    const { print } = publishing.read();
    const { revision } = account.puzzles.get(id)!;
    puzzle.store.run(says("Changed since"));
    await until(() =>
      expect(account.puzzles.get(id)!.revision).toBeGreaterThan(revision),
    );
    // More versions than fit a page come after it.
    for (let i = 0; i < 6; i += 1)
      server.keep(id, "automatic", account.puzzles.get(id)!.document, 9 + i);
    kept = new Map();
    const there = await begin({}, openBrowser(account, ME), id);
    await until(() => expect(there.publishing.read().print).toBe(print));
    expect(printOf(there.puzzle.store.read().document)).not.toBe(print);
  });

  it("goes back to none when the edition is withdrawn, and publishing again is a new one", async () => {
    const { id, puzzle, publishing } = await begin();
    press(puzzle, publishing);
    await until(() => expect(publishing.read().editions).toHaveLength(1));
    void publishing.withdraw();
    await until(() => expect(publishing.read().print).toBeNull());
    expect(editions(id)[0]!.withdrawnAt).not.toBeNull();
    expect(publishing.read().room).toEqual({ step: "none" });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().editions).toHaveLength(2));
  });
});

describe("a room on what was published", () => {
  it("starts one, and finds it again on the next page", async () => {
    const { here, id, puzzle, publishing } = await begin();
    press(puzzle, publishing);
    await until(() => expect(publishing.read().room).toEqual({ step: "none" }));
    await publishing.startRoom();
    const open = { step: "open", room: { gameId: "g1", code: "CODE1" } };
    expect(publishing.read().room).toEqual(open);
    publishing.close();
    puzzle.close();
    const again = await begin({}, here, id);
    await until(() => expect(again.publishing.read().room).toEqual(open));
  });

  it("looks for the room when the answer is lost, and never starts a second", async () => {
    let lost = false;
    const carry: Carry = (deliver) => {
      const answer = deliver();
      if (!lost) return Promise.resolve(answer);
      lost = false;
      return Promise.resolve({ status: "offline" });
    };
    const { puzzle, publishing } = await begin({ carry });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().room).toEqual({ step: "none" }));
    lost = true;
    await publishing.startRoom();
    expect(publishing.read().room).toMatchObject({ step: "open" });
    expect(server.rooms).toHaveLength(1);
  });

  it("says so when none was started, and offers it again", async () => {
    let down = false;
    const carry: Carry = (deliver) => {
      if (!down) return Promise.resolve(deliver());
      down = false;
      return Promise.resolve({ status: "offline" });
    };
    const { puzzle, publishing } = await begin({ carry });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().room).toEqual({ step: "none" }));
    down = true;
    await publishing.startRoom();
    expect(publishing.read()).toMatchObject({
      room: { step: "none" },
      stop: { why: "noRoom" },
    });
    await publishing.startRoom();
    expect(publishing.read()).toMatchObject({
      room: { step: "open" },
      stop: null,
    });
  });

  it("keeps the room there is when another does not start", async () => {
    let down = false;
    const carry: Carry = (deliver) => {
      if (!down) return Promise.resolve(deliver());
      down = false;
      return Promise.resolve({ status: "offline" });
    };
    const { puzzle, publishing } = await begin({ carry });
    press(puzzle, publishing);
    await until(() => expect(publishing.read().room).toEqual({ step: "none" }));
    await publishing.startRoom();
    const first = publishing.read().room;
    expect(first).toMatchObject({ step: "open" });
    down = true;
    await publishing.startRoom();
    expect(publishing.read()).toMatchObject({
      room: first,
      stop: { why: "noRoom" },
    });
  });

  it("belongs to its edition: a correction starts without one", async () => {
    const { puzzle, publishing } = await begin();
    press(puzzle, publishing);
    await until(() => expect(publishing.read().room).toEqual({ step: "none" }));
    await publishing.startRoom();
    puzzle.store.run(says("Corrected"));
    press(puzzle, publishing);
    await until(() => expect(publishing.read().editions).toHaveLength(2));
    await until(() => expect(publishing.read().room).toEqual({ step: "none" }));
  });
});

describe("publishing over a poor network", () => {
  it("INV-S6: makes one edition a press at most, each what the maker had when they pressed", async () => {
    let lostAnswers = 0;
    let made = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const random = randomFrom(seed);
      const carry: Carry = (deliver) => {
        if (random.chance(0.3)) return Promise.resolve({ status: "offline" });
        const answer = deliver();
        if (random.chance(0.7)) return Promise.resolve(answer);
        lostAnswers += 1;
        return Promise.resolve({ status: "offline" });
      };
      kept = new Map();
      let page = await begin({ carry });
      const { here, id } = page;
      const pressed: string[] = [];
      for (let i = 0; i < 14; i += 1) {
        const what = random.under(6);
        if (what < 2) page.puzzle.store.run(says(`${seed} ${i}`));
        else if (what < 4 && page.publishing.read().publishing === null) {
          pressed.push(printOf(page.puzzle.store.read().document)!);
          press(page.puzzle, page.publishing);
        } else if (what === 4) {
          page.publishing.close();
          page.puzzle.close();
          page = await begin({ carry }, here, id);
        } else await pass(random.under(20_000));
        if (random.chance(0.5)) await pass(random.under(3000));
      }
      await until(() =>
        expect(page.publishing.read().publishing, `seed ${seed}`).toBeNull(),
      );
      const all = editions(id);
      made += all.length;
      expect(all.length, `seed ${seed}`).toBeLessThanOrEqual(pressed.length);
      const versions = server.versions.get(id) ?? [];
      const published = all.map(({ revision }) => {
        const version = versions.find(
          (v) => v.kind === "edition" && v.revision === revision,
        )!;
        compile(version.document);
        return printOf(version.document);
      });
      for (const print of published)
        expect(pressed, `seed ${seed}`).toContain(print);
      // The same puzzle twice running would be a press that counted twice.
      published.forEach((print, i) =>
        expect(print, `seed ${seed}`).not.toBe(published[i + 1]),
      );
      page.publishing.close();
      page.puzzle.close();
      here.puzzles.close();
    }
    expect(lostAnswers).toBeGreaterThan(60);
    expect(made).toBeGreaterThan(60);
  }, 60_000);
});
