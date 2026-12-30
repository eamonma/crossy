// For tests: a browser with someone signed in, storage and locks of its own, and an account that is
// not there.
import { IDBFactory } from "fake-indexeddb";
import type {
  DeviceRepository,
  MakerSession,
  Merge,
  Moment,
  SessionSource,
} from "../contracts";
import { createDeviceRepository } from "../storage/deviceRepository";
import { fakeLocks, tabRow } from "../storage/testTabs";
import { createUnsavedStore } from "../storage/unsaved";
import { createListeners } from "@crossy/studio-desk";
import { openPuzzle } from "../store/openPuzzle";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { createMakerPuzzles } from "./makerPuzzles";
import { alwaysClash } from "./memoryAccount.test-util";
import type { Carry, MemoryAccount } from "./memoryAccount.test-util";

export const ME: MakerSession = { account: "me", mayStart: true };
export const NOBODY: MakerSession = { account: null, mayStart: false };
let ids = 0;

/** One browser, with its own storage. */
export function openBrowser(
  account: MemoryAccount,
  first: MakerSession = ME,
  merge: Merge = alwaysClash,
  /** Who is signed in, when `signIn` is not to say. */
  source?: SessionSource,
) {
  const indexedDB = new IDBFactory();
  const channel = tabRow();
  const mine = channel();
  const locks = fakeLocks();
  const online = { is: true };
  let session = first;
  const signedIn = createListeners();
  const moments = createListeners<Moment>();
  /** Calls that wait to be let through. */
  let held: (() => void)[] | null = null;
  const carry: Carry = async (deliver) => {
    if (held !== null)
      await new Promise<void>((resolve) => held!.push(resolve));
    return online.is ? deliver() : { status: "offline" };
  };
  const device: DeviceRepository = createDeviceRepository({
    indexedDB,
    now: Date.now,
    newId: () => `p${++ids}`,
    channel: mine,
  });
  const newTab = channel;
  const sessions: SessionSource = source ?? {
    read: () => session,
    subscribe: signedIn.subscribe,
  };
  const puzzles = createMakerPuzzles({
    device,
    portOf: (maker) => account.port(maker, carry),
    merge,
    session: sessions,
    moments: moments.subscribe,
    locks,
    now: Date.now,
    settleMs: 5,
  });
  return {
    puzzles,
    device,
    locks,
    newTab,
    session: sessions,
    moments: moments.subscribe,
    online,
    tell: moments.tell,
    hold: () => (held = []) as readonly (() => void)[],
    signIn(next: MakerSession): void {
      session = next;
      signedIn.tell();
    },
    /** Open a puzzle in a tab of this browser, as its page does. */
    async page(id: string): Promise<OpenedPuzzle> {
      const result = await openPuzzle(id, {
        repository: puzzles,
        account: puzzles,
        channel: channel(),
        locks,
        now: Date.now,
        unsaved: createUnsavedStore(null),
      });
      if (result.status !== "open") throw new Error(result.status);
      return result.puzzle;
    },
    titles: async () => (await puzzles.list()).map(({ id }) => id),
  };
}
export type Browser = ReturnType<typeof openBrowser>;
