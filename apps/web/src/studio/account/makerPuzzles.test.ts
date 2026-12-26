// A maker's puzzles, on this device and in their account: who sees which, and that everything
// reaches the account by itself, with IndexedDB (in memory) and a server that is not there.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawing, drawn } from "../contracts/fakes";
import type {
  MakerSession,
  PublishedEdition,
  PublishingPort,
} from "../contracts";
import { ME, NOBODY, openBrowser } from "./browser.test-util";
import type { Browser } from "./browser.test-util";
import { hearing } from "./hearing";
import { createMakerPuzzles } from "./makerPuzzles";
import type { MakerPuzzles } from "./makerPuzzles";
import { alwaysClash, createMemoryAccount } from "./memoryAccount.test-util";
import type { MemoryAccount } from "./memoryAccount.test-util";

const CAT = drawn(["CAT"]);
const DOG = drawn(["DOG"]);

let account: MemoryAccount;
let open: Browser[] = [];
beforeEach(() => {
  account = createMemoryAccount();
  open = [];
});
afterEach(() => {
  for (const { puzzles } of open) puzzles.close();
});
function browser(first: MakerSession = ME): Browser {
  const made = openBrowser(account, first);
  open.push(made);
  return made;
}

const inAccount = (id: string): string | undefined => {
  const kept = account.puzzles.get(id);
  return kept && drawing(kept.document)[0];
};
const row = async (from: MakerPuzzles, id: string): Promise<string> =>
  drawing((await from.open(id))!.document)[0]!;

describe("a maker's puzzles", () => {
  it("saves a new puzzle to the account by itself, and what is typed in it later", async () => {
    const { puzzles } = browser();
    const id = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    await puzzles.save(id, DOG, 1);
    await vi.waitFor(() => expect(inAccount(id)).toBe("DOG"));
    expect(account.puzzles.get(id)!.revision).toBe(2);
  });

  it("lists a puzzle made on another device, and opens it here", async () => {
    const [laptop, phone] = [browser(), browser()];
    const id = await laptop.puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    phone.tell("look");
    await vi.waitFor(async () => expect(await phone.titles()).toContain(id));
    expect(await row(phone.puzzles, id)).toBe("CAT");
    // It is on this device from now on, and nothing about it is waiting to be sent.
    phone.online.is = false;
    expect(await row(phone.puzzles, id)).toBe("CAT");
    expect((await phone.device.rows())[0]!.account!.saved).toBe(1);
  });

  it("says the account cannot be reached, and not that there is no such puzzle", async () => {
    const { puzzles, online } = browser();
    await expect(puzzles.open("nowhere")).resolves.toBeNull();
    online.is = false;
    await expect(puzzles.open("nowhere")).rejects.toMatchObject({
      name: "AccountUnreachable",
    });
  });

  it("lists a puzzle as published from the moment it is, and not once it is withdrawn", async () => {
    const { puzzles } = browser();
    const edition: PublishedEdition = {
      number: 1,
      puzzleId: "z1",
      revision: 1,
      publishedAt: 1,
      withdrawnAt: null,
    };
    const port = hearing(
      {
        publish: async () => ({
          status: "published",
          edition,
          unchanged: false,
        }),
        withdraw: async () => ({
          status: "withdrawn",
          edition: { ...edition, withdrawnAt: 2 },
        }),
      } as unknown as PublishingPort,
      puzzles,
    );
    const id = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    const published = async () => (await puzzles.list())[0]!.published === true;
    // The account's list has been read by now, and is not asked for again for a while.
    await vi.waitFor(async () => expect(await published()).toBe(false));
    const heard = vi.fn();
    puzzles.subscribe(heard);
    await port.publish(id, 1, "key");
    expect(heard).toHaveBeenCalled();
    expect(await published()).toBe(true);
    await port.withdraw(id, 1);
    expect(await published()).toBe(false);
  });

  /** The next page in the same browser, with no way to ask the account anything. */
  function offlinePage(here: Browser): MakerPuzzles {
    const puzzles = createMakerPuzzles({
      device: here.device,
      portOf: (maker) =>
        account.port(maker, () => Promise.resolve({ status: "offline" })),
      merge: alwaysClash,
      session: here.session,
      moments: here.moments,
      locks: here.locks,
      now: Date.now,
    });
    open.push({ ...here, puzzles });
    return puzzles;
  }

  it.each(["published here", "listed as published by the account"])(
    "still lists a puzzle %s as published on a page that starts offline, until it is withdrawn",
    async (how) => {
      const here = browser();
      const published = new Set<string>();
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
                  puzzles: answer.puzzles.map((p) =>
                    published.has(p.id) ? { ...p, published: true } : p,
                  ),
                };
          },
        };
      };
      const isPublished = async (puzzles: MakerPuzzles) =>
        (await puzzles.list())[0]!.published === true;
      const id = await here.puzzles.create(CAT);
      await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
      const say = (is: boolean): void => {
        if (is) published.add(id);
        else published.delete(id);
        if (how === "published here") here.puzzles.publishedNow(id, is);
        else here.tell("look");
      };
      say(true);
      await vi.waitFor(async () =>
        expect(await isPublished(here.puzzles)).toBe(true),
      );
      await here.puzzles.save(id, DOG, 1);
      await vi.waitFor(() => expect(inAccount(id)).toBe("DOG"));
      await vi.waitFor(async () =>
        expect(await isPublished(offlinePage(here))).toBe(true),
      );
      say(false);
      await vi.waitFor(async () =>
        expect(await isPublished(offlinePage(here))).toBe(false),
      );
    },
  );

  it("INV-S6: keeps working offline, and sends everything once back", async () => {
    const { puzzles, online, tell } = browser();
    online.is = false;
    const id = await puzzles.create(CAT);
    await puzzles.save(id, DOG, 1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(account.puzzles.size).toBe(0);
    online.is = true;
    tell("online");
    await vi.waitFor(() => expect(inAccount(id)).toBe("DOG"));
  });

  it("leaves a puzzle alone while a tab has it open", async () => {
    const { puzzles, locks, tell } = browser();
    const id = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    let close = (): void => {};
    void locks.request(`crossy-studio:${id}`, {}, () => {
      return new Promise<void>((resolve) => (close = resolve));
    });
    await puzzles.save(id, DOG, 1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(inAccount(id)).toBe("CAT");
    close();
    tell("look");
    await vi.waitFor(() => expect(inAccount(id)).toBe("DOG"));
  });
});

describe("a puzzle the account refuses", () => {
  const pause = () => new Promise((resolve) => setTimeout(resolve, 50));
  /** The puzzles sent, in order. Every new one is refused while this has a reason. */
  function refusing(reason: "tooLarge" | "tooMany") {
    const sent: string[] = [];
    const now: { reason: typeof reason | null } = { reason };
    const port = account.port;
    account.port = (...of) => {
      const real = port(...of);
      return {
        ...real,
        create(id, document) {
          sent.push(id);
          return now.reason === null
            ? real.create(id, document)
            : Promise.resolve({ status: "refused", reason: now.reason });
        },
      };
    };
    return { sent, now };
  }

  it("is sent once, and again only when it has changed", async () => {
    const { sent } = refusing("tooLarge");
    const { puzzles, tell } = browser();
    const id = await puzzles.create(CAT);
    await vi.waitFor(() => expect(sent).toEqual([id]));
    for (const moment of ["tick", "look", "online"] as const) {
      await pause();
      tell(moment);
    }
    await pause();
    expect(sent).toEqual([id]);
    await puzzles.save(id, DOG, 1);
    await vi.waitFor(() => expect(sent).toEqual([id, id]));
  });

  it("INV-S6: goes to an account that was full once a puzzle there is deleted, here or elsewhere", async () => {
    const { puzzles, tell } = browser();
    const kept = [await puzzles.create(CAT), await puzzles.create(CAT)];
    await vi.waitFor(() => expect(account.puzzles.size).toBe(2));
    // Reads the account's list, so that a shorter one is news.
    tell("look");
    await pause();
    const { sent, now } = refusing("tooMany");
    const id = await puzzles.create(CAT);
    await vi.waitFor(() => expect(sent).toEqual([id]));
    await puzzles.remove(kept[0]!);
    await vi.waitFor(() => expect(sent).toEqual([id, id]));
    account.puzzles.get(kept[1]!)!.deletedAt = Date.now();
    now.reason = null;
    tell("look");
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
  });

  it("is sent when its maker asks for it to be saved to their account", async () => {
    const { puzzles, signIn } = browser(NOBODY);
    const { sent } = refusing("tooLarge");
    const id = await puzzles.create(CAT);
    signIn(ME);
    await puzzles.saveToAccount(id);
    await vi.waitFor(() => expect(sent).toEqual([id]));
    await puzzles.saveToAccount(id);
    await vi.waitFor(() => expect(sent).toEqual([id, id]));
  });
});

describe("what the list knows of the account", () => {
  it("has not heard from the account until it answers, and says when it could not", async () => {
    const { puzzles, online, hold, tell, signIn } = browser();
    let calls = hold();
    const answer = (): void => {
      const waiting = calls;
      calls = hold();
      for (const call of waiting) call();
    };
    expect(await puzzles.list()).toEqual([]);
    expect(puzzles.listing()).toBe("asking");
    online.is = false;
    await vi.waitFor(() => expect(calls.length).toBe(2));
    const told = vi.fn();
    puzzles.subscribe(told);
    answer();
    await vi.waitFor(() => expect(puzzles.listing()).toBe("unreachable"));
    expect(told).toHaveBeenCalled();
    // A look that finds nothing better leaves it as it is, and asking for it says so at once.
    tell("look");
    expect(puzzles.listing()).toBe("unreachable");
    online.is = true;
    puzzles.askAgain();
    expect(puzzles.listing()).toBe("asking");
    await vi.waitFor(() => {
      answer();
      expect(puzzles.listing()).toBe("heard");
    });
    // Once heard it stays heard: what the account said last is still the best there is.
    online.is = false;
    tell("look");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(puzzles.listing()).toBe("heard");
    signIn({ account: "other", mayStart: true });
    expect(puzzles.listing()).not.toBe("heard");
    signIn(NOBODY);
    expect(puzzles.listing()).toBeNull();
  });

  it.each(["tooLarge", "tooMany", "other"] as const)(
    "names a puzzle the account refuses (%s), until the account takes it",
    async (reason) => {
      let refusing = true;
      const port = account.port;
      account.port = (...of) => {
        const real = port(...of);
        return {
          ...real,
          create: (id, document) =>
            refusing
              ? Promise.resolve({ status: "refused", reason })
              : real.create(id, document),
        };
      };
      const { puzzles } = browser();
      const id = await puzzles.create(CAT);
      const told = vi.fn();
      puzzles.subscribe(told);
      await vi.waitFor(async () =>
        expect((await puzzles.list())[0]).toMatchObject({
          id,
          refused: reason,
        }),
      );
      expect(told).toHaveBeenCalled();
      // Saving there is what was just tried.
      expect((await puzzles.list())[0]).not.toHaveProperty("canSaveToAccount");
      refusing = false;
      await puzzles.save(id, DOG, 1);
      await vi.waitFor(() => expect(inAccount(id)).toBe("DOG"));
      await vi.waitFor(async () =>
        expect((await puzzles.list())[0]).not.toHaveProperty("refused"),
      );
    },
  );

  it("names a puzzle the account refused while it was open", async () => {
    const port = account.port;
    account.port = (...of) => ({
      ...port(...of),
      create: () => Promise.resolve({ status: "refused", reason: "tooLarge" }),
    });
    const here = browser();
    here.online.is = false;
    const id = await here.puzzles.create(CAT);
    const page = await here.page(id);
    here.online.is = true;
    here.tell("online");
    await vi.waitFor(async () =>
      expect((await here.puzzles.list())[0]).toMatchObject({
        refused: "tooLarge",
      }),
    );
    await page.close();
  });

  it("names a puzzle brought back that a full account would not", async () => {
    const { puzzles } = browser();
    const id = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    await puzzles.remove(id);
    await vi.waitFor(() =>
      expect(account.puzzles.get(id)!.deletedAt).not.toBeNull(),
    );
    const port = account.port;
    account.port = (...of) => ({
      ...port(...of),
      restore: () => Promise.resolve({ status: "refused", reason: "tooMany" }),
    });
    await puzzles.restore(id);
    await vi.waitFor(async () =>
      expect((await puzzles.list())[0]).toMatchObject({
        id,
        refused: "tooMany",
      }),
    );
  });

  it("says the account is full when that is why a puzzle there cannot be restored", async () => {
    const [laptop, phone] = [browser(), browser()];
    const id = await laptop.puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    account.puzzles.get(id)!.deletedAt = Date.now();
    const port = account.port;
    account.port = (...of) => ({
      ...port(...of),
      restore: () => Promise.resolve({ status: "refused", reason: "tooMany" }),
    });
    await expect(phone.puzzles.restore(id)).rejects.toMatchObject({
      name: "AccountFull",
    });
  });
});

describe("whose puzzle it is", () => {
  it("INV-S10: keeps a puzzle made signed out on the device until its maker says otherwise, and then for them alone", async () => {
    const { puzzles, signIn, device } = browser(NOBODY);
    const id = await puzzles.create(CAT);
    expect((await puzzles.list())[0]).not.toHaveProperty("canSaveToAccount");
    signIn(ME);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(account.puzzles.size).toBe(0);
    expect((await puzzles.list())[0]).toMatchObject({
      id,
      canSaveToAccount: true,
    });
    await puzzles.saveToAccount(id);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    expect((await puzzles.list())[0]).not.toHaveProperty("canSaveToAccount");
    // It is theirs now, and no second person who signs in here sees it or can take it.
    signIn({ account: "other", mayStart: true });
    expect(await puzzles.list()).toEqual([]);
    expect(await puzzles.open(id)).toBeNull();
    await puzzles.saveToAccount(id);
    expect((await device.record(id))!.owner).toBe("me");
  });

  it("does not show one maker's puzzles to another, or to nobody, and drops none", async () => {
    const { puzzles, signIn, online, device } = browser();
    online.is = false;
    const mine = await puzzles.create(CAT);
    const other = { account: "other", mayStart: true };
    for (const someone of [NOBODY, other]) {
      signIn(someone);
      expect(await puzzles.list()).toEqual([]);
      expect(await puzzles.listDeleted()).toEqual([]);
      if (someone === NOBODY) expect(await puzzles.open(mine)).toBeNull();
    }
    online.is = true;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(account.puzzles.size).toBe(0);
    expect(await puzzles.open(mine)).toBeNull();
    expect(await device.rows()).toHaveLength(1);
    signIn(ME);
    expect((await puzzles.list()).map((p) => p.id)).toEqual([mine]);
    await vi.waitFor(() => expect(inAccount(mine)).toBe("CAT"));
    expect(account.puzzles.get(mine)!.owner).toBe("me");
  });

  it("changes nothing for a maker without the feature, until it is on for them", async () => {
    const without: MakerSession = { account: "me", mayStart: false };
    const { puzzles, signIn } = browser(without);
    const id = await puzzles.create(CAT);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(account.puzzles.size).toBe(0);
    for (const someone of [without, NOBODY]) {
      signIn(someone);
      const [listed] = await puzzles.list();
      expect(listed!.id).toBe(id);
      expect(listed).not.toHaveProperty("canSaveToAccount");
    }
    signIn(ME);
    expect((await puzzles.list())[0]).toMatchObject({
      id,
      canSaveToAccount: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(account.puzzles.size).toBe(0);
  });

  it("INV-S10: a copy of a puzzle belongs to whoever the puzzle does", async () => {
    const { puzzles, signIn, device } = browser();
    const id = await puzzles.create(CAT);
    signIn({ account: "me", mayStart: false });
    const copy = await puzzles.create(CAT, id);
    expect((await device.record(copy))!.owner).toBe("me");
    signIn(NOBODY);
    expect(await puzzles.list()).toEqual([]);
  });

  it("when the feature goes, new puzzles stay here and the ones there still save", async () => {
    const { puzzles, signIn } = browser();
    const old = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(old)).toBe("CAT"));
    signIn({ account: "me", mayStart: false });
    const fresh = await puzzles.create(CAT);
    await puzzles.save(old, DOG, 1);
    await vi.waitFor(() => expect(inAccount(old)).toBe("DOG"));
    expect(inAccount(fresh)).toBeUndefined();
    const listed = await puzzles.list();
    expect(listed.map((p) => p.id).sort()).toEqual([old, fresh].sort());
    expect(listed.some((p) => "canSaveToAccount" in p)).toBe(false);
  });
});

describe("deleting a puzzle that is in the account", () => {
  it("deletes it there and on the other devices, and brings it back everywhere", async () => {
    const [laptop, phone] = [browser(), browser()];
    const id = await laptop.puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    await phone.puzzles.open(id);
    laptop.online.is = false;
    await laptop.puzzles.remove(id);
    expect(await laptop.titles()).toEqual([]);
    laptop.online.is = true;
    laptop.tell("online");
    await vi.waitFor(() =>
      expect(account.puzzles.get(id)!.deletedAt).not.toBeNull(),
    );
    phone.tell("look");
    await vi.waitFor(async () => expect(await phone.titles()).toEqual([]));
    expect((await phone.puzzles.listDeleted()).map((p) => p.id)).toEqual([id]);

    await phone.puzzles.restore(id);
    await vi.waitFor(() =>
      expect(account.puzzles.get(id)!.deletedAt).toBeNull(),
    );
    laptop.tell("look");
    await vi.waitFor(async () => expect(await laptop.titles()).toEqual([id]));
  });

  it("INV-S6: a full account that takes one puzzle no more still gets the others", async () => {
    const { puzzles } = browser();
    const trashed = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(trashed)).toBe("CAT"));
    const typedIn = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(typedIn)).toBe("CAT"));
    await puzzles.remove(trashed);
    await vi.waitFor(() =>
      expect(account.puzzles.get(trashed)!.deletedAt).not.toBeNull(),
    );
    const port = account.port;
    account.port = (...of) => ({
      ...port(...of),
      restore: () => Promise.resolve({ status: "refused", reason: "tooMany" }),
    });
    await puzzles.restore(trashed);
    await puzzles.save(typedIn, DOG, 1);
    await vi.waitFor(() => expect(inAccount(typedIn)).toBe("DOG"));
  });

  it("deletes and restores one that is only in the account", async () => {
    const [laptop, phone] = [browser(), browser()];
    const id = await laptop.puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    phone.tell("look");
    await vi.waitFor(async () => expect(await phone.titles()).toEqual([id]));
    await phone.puzzles.remove(id);
    expect(await phone.titles()).toEqual([]);
    expect((await phone.puzzles.listDeleted()).map((p) => p.id)).toEqual([id]);
    await phone.puzzles.restore(id);
    expect(await phone.titles()).toEqual([id]);
    phone.online.is = false;
    await expect(phone.puzzles.remove(id)).rejects.toMatchObject({
      name: "AccountUnreachable",
    });
  });

  it("tells a deleted puzzle from one there is not, wherever it is, and to its maker alone", async () => {
    const [laptop, phone] = [browser(), browser()];
    const id = await laptop.puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    for (const { puzzles } of [laptop, phone])
      expect(await puzzles.isDeleted(id)).toBe(false);
    await laptop.puzzles.remove(id);
    await vi.waitFor(() =>
      expect(account.puzzles.get(id)!.deletedAt).not.toBeNull(),
    );
    // The phone has never had it, and has not read the list.
    for (const { puzzles } of [laptop, phone]) {
      expect(await puzzles.open(id)).toBeNull();
      expect(await puzzles.isDeleted(id)).toBe(true);
      expect(await puzzles.isDeleted("nowhere")).toBe(false);
    }
    phone.online.is = false;
    await expect(phone.puzzles.isDeleted(id)).rejects.toMatchObject({
      name: "AccountUnreachable",
    });
    for (const someone of [NOBODY, { account: "other", mayStart: true }]) {
      laptop.signIn(someone);
      expect(await laptop.puzzles.isDeleted(id)).toBe(false);
    }
  });

  it("INV-S6: a puzzle with work the account lacks is not deleted here with it", async () => {
    const { puzzles, online, tell, titles } = browser();
    const id = await puzzles.create(CAT);
    await vi.waitFor(() => expect(inAccount(id)).toBe("CAT"));
    online.is = false;
    await puzzles.save(id, DOG, 1);
    account.puzzles.get(id)!.deletedAt = Date.now();
    online.is = true;
    tell("online");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await titles()).toEqual([id]);
    expect(await row(puzzles, id)).toBe("DOG");
  });
});

describe("an account that is deleted", () => {
  const pause = () => new Promise((resolve) => setTimeout(resolve, 50));

  it("is not given its puzzles back by a device whose sign-in still works", async () => {
    const { puzzles, device, tell } = browser();
    const [edited, trashed, still] = [
      await puzzles.create(CAT),
      await puzzles.create(CAT),
      await puzzles.create(CAT),
    ];
    await vi.waitFor(() => expect(account.puzzles.size).toBe(3));
    await puzzles.remove(trashed);
    await vi.waitFor(() =>
      expect(account.puzzles.get(trashed)!.deletedAt).not.toBeNull(),
    );
    account.puzzles.clear(); // on another device
    await puzzles.save(edited, DOG, 1);
    await puzzles.restore(trashed);
    tell("look");
    await pause();
    tell("online");
    await pause();
    expect(account.puzzles.size).toBe(0);
    // They are all still here, and those that asked are in no account.
    expect(await row(puzzles, edited)).toBe("DOG");
    const here = new Map((await puzzles.list()).map((p) => [p.id, p]));
    expect([...here.keys()].sort()).toEqual([edited, trashed, still].sort());
    for (const id of [edited, trashed]) {
      expect(here.get(id)).toMatchObject({
        canSaveToAccount: true,
        goneFromAccount: true,
      });
      expect((await device.record(id))!.gone).toBe(true);
    }
    await puzzles.saveToAccount(edited);
    await vi.waitFor(() => expect(inAccount(edited)).toBe("DOG"));
    expect(account.puzzles.size).toBe(1);
  });

  it("hears nothing more from this device, from the moment it signs out", async () => {
    const { puzzles, signIn, tell, hold } = browser();
    const ids = [await puzzles.create(CAT), await puzzles.create(CAT)];
    await vi.waitFor(() => expect(account.puzzles.size).toBe(2));
    for (const id of ids) await puzzles.save(id, DOG, 1);
    // A round is at its first puzzle, with another to go, when it happens.
    const calls = hold();
    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    signIn(NOBODY);
    const asked = calls.length;
    for (const call of [...calls]) call();
    tell("online");
    await pause();
    expect(calls.length).toBe(asked);
  });

  it("hears nothing more when the sign-out comes while its list is being read", async () => {
    const { puzzles, signIn, tell, hold, online } = browser();
    online.is = false;
    await puzzles.create(CAT);
    await pause();
    online.is = true;
    const calls = hold();
    tell("look");
    await vi.waitFor(() => expect(calls.length).toBe(2));
    signIn(NOBODY);
    for (const call of [...calls]) call();
    await pause();
    expect(calls.length).toBe(2);
    expect(account.puzzles.size).toBe(0);
  });
});
