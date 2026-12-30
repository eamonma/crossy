// A maker's puzzles, wherever they are: the device's storage and their account behind the one
// `PuzzleRepository` the screens know. Everything is read from and written to the device first.
// What the account lacks is sent by itself: an open puzzle by the tab that has it, the others from
// here, one after another.
import { NO_HISTORY, migrate } from "@crossy/studio";
import { AccountFull, AccountUnreachable } from "../contracts";
import type {
  AccountPort,
  ListedPuzzle,
  DevicePuzzle,
  DeviceRepository,
  MakerSession,
  Merge,
  Moment,
  NoAnswer,
  PuzzleRepository,
  PuzzleSummary,
  Refusal,
  SessionSource,
  SyncStatus,
} from "../contracts";
import { lockName } from "../storage/editLock";
import type { Locks } from "../storage/editLock";
import { createListeners } from "@crossy/studio-desk";
import { allInAccount, isMine, listWith, trashNews, workFor } from "./belongs";
import { runSync } from "./runSync";
import type { RunningSync, WorkingCopy } from "./runSync";

/** The account's list is asked for again after this long, when someone looks. */
const LIST_AGAIN_MS = 30_000;
/** How long after a change on the device what is not open is sent. */
const SETTLE_MS = 2_000;

export interface MakerPuzzles extends PuzzleRepository {
  /** Keep the open puzzle in step with the account, while this tab may edit it. One that is not in
   * the account of a maker who keeps puzzles there says so, and nothing is sent. Null: whoever is
   * here keeps puzzles on this device. */
  follow(id: string, copy: WorkingCopy): Promise<RunningSync | null>;
  /** Someone signed in or out, or may do more or less than before. */
  onSession(listener: () => void): () => void;
  /** Puzzles go to an account by themselves, for whoever is here now. */
  isKeeping(): boolean;
  /** Put a puzzle that is on this device only in the account too. */
  saveToAccount(id: string): Promise<void>;
  /** Whether the account has said which puzzles it has: until then the list is what is here, and an
   * empty one says nothing. Null: whoever is here has no account to ask. */
  listing(): "asking" | "heard" | "unreachable" | null;
  /** Ask the account for its puzzles now. */
  askAgain(): void;
  /** Whether people can start a room on a puzzle, heard from publishing it or withdrawing it here. */
  publishedNow(id: string, published: boolean): void;
  close(): void;
}

/** A puzzle with nothing to send, and where it stands. */
const still = (status: "here" | "gone"): RunningSync => {
  const nothing = (): void => {};
  return {
    read: () => ({ status: { status }, clashes: 0, there: false, held: null }),
    subscribe: () => nothing,
    look: nothing,
    now: nothing,
    restore: nothing,
    rest: () => Promise.resolve(),
    stop: nothing,
  };
};

export function createMakerPuzzles({
  device,
  portOf,
  merge,
  session,
  moments,
  locks,
  now,
  settleMs = SETTLE_MS,
}: {
  device: DeviceRepository;
  /** One maker's account. A call made once someone else has signed in answers `notSignedIn`, so
   * one maker's puzzle never lands in another's account. */
  portOf: (account: string) => AccountPort;
  merge: Merge;
  session: SessionSource;
  moments: (listener: (moment: Moment) => void) => () => void;
  /** Null in a browser without locks: a puzzle is then sent only while it is open. */
  locks: Locks | null;
  now: () => number;
  settleMs?: number;
}): MakerPuzzles {
  const changed = createListeners();
  const following = new Set<RunningSync>();
  /** What the account last listed, and for whom. */
  let seen: {
    account: string;
    kept: readonly ListedPuzzle[];
    deleted: readonly ListedPuzzle[];
  } | null = null;
  let askedAt = -Infinity;
  /** Whose account could not be asked for its list, and has not said one since. */
  let missed: string | null = null;
  /** What publishing has said since the account last listed anything. */
  const heard = new Map<string, boolean>();
  /** What the account would not take, as it is here. The same again would be refused again, unless a
   * full account has room since. */
  const refused = new Map<
    string,
    {
      /** Null: it was refused while it was open, and what is here now may be another one. */
      readonly revision: number | null;
      readonly reason: Refusal | "tooNew";
    }
  >();
  /** The puzzle being sent from here. */
  let sending: { id: string; sync: RunningSync } | null = null;
  let closed = false;
  /** Counts sign-ins and sign-outs. */
  let turn = 0;
  /** One maker's account until someone signs in or out. After that nothing is sent for them, from
   * wherever the asking had got to. */
  function whileSignedIn(account: string): AccountPort {
    const mine = turn;
    const port = portOf(account);
    const ask = <T>(call: () => Promise<T>): Promise<T | NoAnswer> =>
      mine === turn && !closed && !session.read().paused
        ? call()
        : Promise.resolve({ status: "notSignedIn" });
    return {
      list: (which) => ask(() => port.list(which)),
      open: (...of) => ask(() => port.open(...of)),
      create: (...of) => ask(() => port.create(...of)),
      save: (...of) => ask(() => port.save(...of)),
      remove: (id) => ask(() => port.remove(id)),
      restore: (id) => ask(() => port.restore(id)),
    };
  }

  /** The account has room for one puzzle more. */
  function hasRoom(): void {
    const waiting = [...refused].filter(
      ([, { reason }]) => reason === "tooMany",
    );
    for (const [id] of waiting) refused.delete(id);
    if (waiting.length > 0) goRound();
  }
  /** What came of sending a puzzle, for the list to say. */
  function answered(id: string, to: SyncStatus, revision: number | null): void {
    const was = refused.get(id)?.reason;
    if (to.status === "refused" || to.status === "tooNew")
      refused.set(id, {
        revision,
        reason: to.status === "refused" ? to.reason : "tooNew",
      });
    else if (to.status === "saved") refused.delete(id);
    if (refused.get(id)?.reason !== was) changed.tell();
  }

  // ---- the account's list
  async function readList(account: string, port: AccountPort): Promise<void> {
    askedAt = now();
    const known = new Map(heard);
    const [kept, deleted] = await Promise.all([
      port.list("kept"),
      port.list("deleted"),
    ]);
    if (closed || session.read().account !== account) return;
    if (kept.status !== "listed" || deleted.status !== "listed") {
      missed = account;
      changed.tell();
      return;
    }
    missed = null;
    const before = seen?.kept.length ?? Infinity;
    seen = { account, kept: kept.puzzles, deleted: deleted.puzzles };
    if (kept.puzzles.length < before) hasRoom();
    // What was heard while it was asked is later than what it says.
    for (const [id, published] of known)
      if (heard.get(id) === published) heard.delete(id);
    const listed = new Map(
      [...kept.puzzles, ...deleted.puzzles].map((puzzle) => [
        puzzle.id,
        puzzle,
      ]),
    );
    for (const row of await device.rows()) {
      if (!isMine(row, account)) continue;
      const news = trashNews(row, kept.puzzles, deleted.puzzles);
      if (news !== null)
        await device.accountDeleted(row.id, news.deletedAt !== undefined, news);
      const there = listed.get(row.id);
      if (there === undefined || heard.has(row.id)) continue;
      const published = there.published === true;
      if (published !== (row.account?.published === true))
        await device.accountPublished(row.id, published);
    }
    changed.tell();
  }

  // ---- sending what is not open
  /** False: the account cannot be asked, so there is no point in going on. */
  async function send(
    row: DevicePuzzle,
    who: MakerSession,
    port: AccountPort,
  ): Promise<boolean> {
    const { id } = row;
    switch (workFor(row, who)) {
      case null:
        return true;
      case "remove": {
        const { status } = await port.remove(id);
        if (status === "removed") {
          await device.accountDeleted(id, true);
          hasRoom();
        } else if (status === "gone") await device.forgetAccount(id);
        else return false;
        return true;
      }
      case "restore": {
        const answer = await port.restore(id);
        if (answer.status === "restored") {
          await device.accountDeleted(id, false);
          answered(id, { status: "saved" }, null);
        } else if (answer.status === "gone") await device.forgetAccount(id);
        // A full account may still take what is typed in the puzzles it has.
        else if (answer.status === "refused") answered(id, answer, null);
        else return false;
        return true;
      }
      case "save":
        return refused.get(id)?.revision === row.revision ? true : save(id);
    }
  }
  async function save(id: string): Promise<boolean> {
    if (locks === null) return true;
    const goOn = await locks.request(
      lockName(id),
      { ifAvailable: true },
      async (lock) => {
        // A tab has it open, and sends it.
        if (lock === null) return true;
        const stored = await device.open(id);
        if (stored === null) return true;
        let { revision } = stored;
        let shown = migrate(stored.document);
        let kept = shown;
        const sync = await start(id, {
          read: () => shown,
          subscribe: () => () => {},
          show(document) {
            shown = document;
          },
          async store() {
            if (shown === kept) return revision;
            const saving = shown;
            // What came from another device ends the undo steps, as it does in an open puzzle.
            const result = await device.save(id, saving, revision, NO_HISTORY);
            if (result.status !== "saved") return null;
            ({ revision } = result);
            kept = saving;
            return revision;
          },
        });
        if (sync === null) return true;
        sending = { id, sync };
        await sync.rest();
        sync.stop();
        sending = null;
        const { status } = sync.read();
        answered(id, status, revision);
        return status.status !== "offline" && status.status !== "notSignedIn";
      },
    );
    return goOn as boolean;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let going = false;
  /** Asked for while a round was going: another follows, and this says whether to list first. */
  let next: { look: boolean } | null = null;
  /** Send everything the account lacks, one puzzle at a time. */
  async function round(look: boolean): Promise<void> {
    const who = session.read();
    if (who.account === null || closed) return;
    // One port for the round, so a round that someone signs out of ends there.
    const port = whileSignedIn(who.account);
    if (look) await readList(who.account, port);
    for (const row of await device.rows()) {
      if (closed) return;
      // One that cannot be read stays where it is, and its own page says so.
      if (!(await send(row, who, port).catch(() => true))) return;
    }
  }
  function goRound(look = false): void {
    if (closed) return;
    clearTimeout(timer);
    if (going) {
      next = { look: look || next?.look === true };
      return;
    }
    going = true;
    void round(look)
      .catch(() => {}) // The device's storage said no. The next round asks again.
      .then(() => {
        going = false;
        const again = next;
        next = null;
        if (again !== null) goRound(again.look);
      });
  }
  const goSoon = (): void => {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(goRound, settleMs);
  };

  // ---- one puzzle
  async function start(
    id: string,
    copy: WorkingCopy,
  ): Promise<RunningSync | null> {
    const who = session.read();
    if (who.account === null) return null;
    const port = whileSignedIn(who.account);
    const known = await device.record(id);
    if (known === null || known.gone || known.owner !== who.account)
      return null;
    const { base, sent } = known.record;
    if (base === null && sent === null && !who.mayStart) return null;
    return runSync({
      id,
      port,
      merge,
      copy,
      storage: device,
      record: known.record,
      now,
    });
  }

  // ---- what the screens ask
  async function shelf(which: "kept" | "deleted"): Promise<PuzzleSummary[]> {
    const who = session.read();
    const rows = await device.rows();
    const here = await (which === "kept"
      ? device.list()
      : device.listDeleted());
    if (who.account !== null && now() - askedAt > LIST_AGAIN_MS) goRound(true);
    const there = seen !== null && seen.account === who.account ? seen : null;
    return listWith(here, rows, there?.[which] ?? [], who).map((listed) => {
      const reason = refused.get(listed.id)?.reason;
      const puzzle: PuzzleSummary =
        reason === undefined || reason === "tooNew"
          ? listed
          : { ...listed, refused: reason };
      const published = heard.get(puzzle.id);
      if (published === undefined) return puzzle;
      const now = { ...puzzle, published };
      if (!published) delete (now as { published?: boolean }).published;
      return now as PuzzleSummary;
    });
  }
  /** Do it to a puzzle that is in the account and not on this device. */
  async function inAccount(
    what: "remove" | "restore",
    id: string,
  ): Promise<void> {
    const { account } = session.read();
    if (account === null) return;
    const port = whileSignedIn(account);
    const { status } = await port[what](id);
    if (status === "offline" || status === "notSignedIn")
      throw new AccountUnreachable();
    if (status === "refused") throw new AccountFull();
    await readList(account, port);
  }
  const rowOf = async (id: string): Promise<DevicePuzzle | undefined> =>
    (await device.rows()).find((row) => row.id === id);

  const stops = [
    device.subscribe(() => {
      changed.tell();
      goSoon();
    }),
    session.subscribe(() => {
      turn += 1;
      heard.clear();
      refused.clear();
      for (const sync of following) sync.stop();
      following.clear();
      sending?.sync.stop();
      changed.tell();
      goRound(true);
    }),
    moments((moment) => {
      for (const sync of following)
        if (
          moment === "online" ||
          // A sign-in may work now that did not before.
          (moment === "look" && sync.read().status.status === "notSignedIn")
        )
          sync.now();
        else sync.look();
      goRound(moment !== "tick");
    }),
  ];

  return {
    list: () => shelf("kept"),
    listDeleted: () => shelf("deleted"),
    async open(id) {
      if (sending?.id === id) sending.sync.stop();
      const row = await rowOf(id);
      if (row !== undefined)
        return row.account === undefined || isMine(row, session.read().account)
          ? device.open(id)
          : null;
      const { account } = session.read();
      if (account === null) return null;
      const answer = await whileSignedIn(account).open(id, null);
      if (answer.status === "offline" || answer.status === "notSignedIn")
        throw new AccountUnreachable();
      if (answer.status !== "opened") return null;
      const { revision, savedAt } = answer;
      const held = { revision, document: migrate(answer.document) };
      const createdAt =
        seen?.kept.find((puzzle) => puzzle.id === id)?.createdAt ?? savedAt;
      await device.put(id, account, held, { createdAt, savedAt });
      return device.open(id);
    },
    async isDeleted(id) {
      const { account } = session.read();
      const row = await rowOf(id);
      if (row !== undefined)
        return (
          (row.account === undefined || isMine(row, account)) &&
          device.isDeleted(id)
        );
      if (account === null) return false;
      const { status } = await whileSignedIn(account).open(id, null);
      if (status === "offline" || status === "notSignedIn")
        throw new AccountUnreachable();
      return status === "deleted";
    },
    save: device.save,
    async create(document, copyOf) {
      const who = session.read();
      // A copy holds someone's work as much as the puzzle did, whoever is here by now (INV-S10).
      const whose = copyOf && (await device.record(copyOf))?.owner;
      const owner = whose || (allInAccount(who) ? who.account : undefined);
      return owner === undefined
        ? device.create(document)
        : device.createFor(document, owner);
    },
    async remove(id) {
      if ((await rowOf(id)) === undefined) return inAccount("remove", id);
      await device.remove(id);
      goRound();
    },
    async restore(id) {
      if ((await rowOf(id)) === undefined) return inAccount("restore", id);
      await device.restore(id);
      goRound();
    },
    subscribe: changed.subscribe,

    async follow(id, copy) {
      const sync = await start(id, copy);
      if (sync === null) {
        const known = await device.record(id);
        if (known === null)
          return allInAccount(session.read()) ? still("here") : null;
        return known.gone ? still("gone") : null;
      }
      following.add(sync);
      const stopHearing = sync.subscribe(() => {
        // What a round heard of this very revision stands.
        const { status } = sync.read();
        if (status.status !== "refused" || !refused.has(id))
          answered(id, status, null);
      });
      sync.look();
      return {
        ...sync,
        stop() {
          following.delete(sync);
          stopHearing();
          sync.stop();
        },
      };
    },
    onSession: session.subscribe,
    isKeeping: () => allInAccount(session.read()),
    async saveToAccount(id) {
      const who = session.read();
      if (!allInAccount(who)) return;
      await device.give(id, who.account);
      refused.delete(id);
      goRound();
    },
    listing() {
      const { account, paused } = session.read();
      if (account === null || paused) return null;
      if (seen?.account === account) return "heard";
      return missed === account ? "unreachable" : "asking";
    },
    askAgain() {
      missed = null;
      changed.tell();
      goRound(true);
    },
    publishedNow(id, published) {
      heard.set(id, published);
      changed.tell();
      // For a page that starts where the account cannot be asked.
      void device.accountPublished(id, published).catch(() => {});
    },
    close() {
      closed = true;
      clearTimeout(timer);
      sending?.sync.stop();
      for (const sync of following) sync.stop();
      for (const stop of stops) stop();
    },
  };
}
