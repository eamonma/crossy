// What one maker's open page does once someone else has signed in on the same browser: the work it
// still has to save or send stays its maker's, and nothing is asked in the other's name.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { waitFor } from "@crossy/waits";
import { drawing, drawn } from "../contracts/fakes";
import type {
  MakerSession,
  PublishingPort,
  StudioDocument,
} from "../contracts";
import { createMemoryPublishing } from "../publishing/memoryPublishing.test-util";
import { createPressStore } from "../publishing/pressStore";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { ME, openBrowser } from "./browser.test-util";
import type { Browser } from "./browser.test-util";
import { createMemoryAccount } from "./memoryAccount.test-util";
import type { MemoryAccount } from "./memoryAccount.test-util";
import { openOnline } from "./openOnline";
import { whoeverIsHere } from "./whoever";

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
/** CAT with nothing in the way of publishing it. */
const READY: StudioDocument = {
  ...CAT,
  meta: { ...CAT.meta, title: "Pets" },
  answers: {
    CAT: {
      clues: [
        { id: "c", parts: [{ t: "A pet" }], source: "maker", accepted: true },
      ],
    },
  },
};
async function begin(
  document = CAT,
): Promise<{ id: string; puzzle: OpenedPuzzle }> {
  const id = await here.puzzles.create(document);
  const puzzle = await here.page(id);
  open.unshift(puzzle);
  await waitFor(() => {
    expect(puzzle.store.read().editable).toBe(true);
    expect(puzzle.notice.read().account?.held).toBeTruthy();
  });
  return { id, puzzle };
}

/** Publishing beside an open puzzle, over a server that hears who asks. */
function publishingFor(puzzle: OpenedPuzzle) {
  const server = createMemoryPublishing(account);
  const answers = { now: true };
  const asked: { what: "publish" | "withdraw"; maker: string }[] = [];
  const presses = createPressStore(null);
  const publishingOf = (maker: string): PublishingPort => {
    const port = server.publishing((deliver) =>
      Promise.resolve(answers.now ? deliver() : { status: "offline" }),
    );
    // The API answers for someone else's puzzle as for one that is not there.
    const as = <T>(
      what: "publish" | "withdraw",
      call: () => Promise<T>,
    ): Promise<T | { status: "gone" }> => {
      asked.push({ what, maker });
      return maker === "me" ? call() : Promise.resolve({ status: "gone" });
    };
    return {
      ...port,
      publish: (...of) => as("publish", () => port.publish(...of)),
      withdraw: (...of) => as("withdraw", () => port.withdraw(...of)),
    };
  };
  const online = openOnline(
    puzzle,
    {
      ...whoeverIsHere(here.session, (maker) => ({
        publishing: publishingOf(maker),
        versions: server.versionsPort(),
      })),
      session: here.session,
      moments: here.moments,
      presses,
      newKey: () => "k1",
      now: Date.now,
      signIn: () => {},
    },
    {
      saveToAccount: () => {},
      inviteHref: () => "/",
      roomHref: () => "/",
    },
  );
  open.unshift(online);
  const { publishing } = online;
  return {
    answers,
    presses,
    publishing,
    publish: () => void publishing.publish(puzzle.store.read().document),
    /** Who asked for this, once each. */
    askers: (what: "publish" | "withdraw") => [
      ...new Set(asked.filter((a) => a.what === what).map((a) => a.maker)),
    ],
  };
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("a page whose maker is no longer the one signed in", () => {
  it("INV-S10: the copy two saves leave behind is its maker's, whoever has signed in since", async () => {
    const { id, puzzle } = await begin();
    puzzle.store.run({ type: "fill", squares: [0], values: ["R"] });
    // Another tab saves first, and someone else signs in before this page has saved.
    const { revision } = (await here.device.open(id))!;
    await here.device.save(id, drawn(["DOG"]), revision);
    here.signIn(OTHER);
    await puzzle.save();
    await waitFor(() => expect(puzzle.notice.read().copyId).not.toBeNull());
    const copy = puzzle.notice.read().copyId!;
    expect((await here.device.record(copy))?.owner).toBe("me");
    expect(await here.puzzles.list()).toEqual([]);
    expect(await here.puzzles.open(copy)).toBeNull();
    // It is all there for its maker, in their own account.
    here.signIn(ME);
    await waitFor(() => {
      const kept = account.puzzles.get(copy);
      expect(kept?.owner).toBe("me");
      expect(drawing(kept!.document)).toEqual(["RAT"]);
    });
  });

  it("INV-S10: a new puzzle, and a copy, is its maker's from the moment it is on the device", async () => {
    const { device, puzzles } = here;
    // The page dies as soon as the puzzle is stored.
    device.give = () => new Promise(() => {});
    const seen: (string | undefined)[] = [];
    const look = async (): Promise<void> => {
      for (const row of await device.rows()) seen.push(row.account?.owner);
    };
    void puzzles.create(CAT).catch(() => {});
    await waitFor(async () => {
      await look();
      expect(seen.length).toBeGreaterThan(0);
    });
    expect(new Set(seen)).toEqual(new Set(["me"]));
  });

  it("INV-S10: a press of Publish that is not answered is never asked in another's name, and waits for its maker", async () => {
    const { id, puzzle } = await begin();
    const page = publishingFor(puzzle);
    page.answers.now = false;
    page.publish();
    await waitFor(() => expect(page.askers("publish")).toEqual(["me"]));
    here.signIn(OTHER);
    here.tell("online");
    await pause();
    expect(page.askers("publish")).toEqual(["me"]);
    expect(page.presses.sent(id)).toMatchObject({ key: "k1" });
    // Its maker is back, and hears what came of it.
    page.answers.now = true;
    here.signIn(ME);
    await waitFor(() => expect(page.presses.sent(id)).toBeNull());
    expect(page.askers("publish")).toEqual(["me"]);
  });

  it("INV-S10: nor is taking an edition back", async () => {
    const { puzzle } = await begin(READY);
    const page = publishingFor(puzzle);
    page.publish();
    await waitFor(() =>
      expect(page.publishing.read().editions).toHaveLength(1),
    );
    page.answers.now = false;
    void page.publishing.withdraw();
    await waitFor(() => expect(page.askers("withdraw")).toEqual(["me"]));
    here.signIn(OTHER);
    here.tell("online");
    await pause();
    expect(page.askers("withdraw")).toEqual(["me"]);
  });
});
