// Publishing one open puzzle: from a press of Publish to the edition it made, the rooms played on it,
// and taking it back. Nothing here is lost with an answer: a press is written down under a key of its
// own before it is sent, and asked again with that key until the account says what came of it, on
// the next page if this one ends first.
import type {
  AccountCopy,
  NoAnswer,
  PublishedEdition,
  Publishing,
  PublishingPort,
  PublishingState,
  PublishStop,
  StudioDocument,
  VersionsAnswer,
  VersionsPort,
} from "../contracts";
import { createAsking } from "../account/asking";
import { whenSaved, whenThere } from "../account/saved";
import type { Later } from "../account/runSync";
import { createListeners } from "@crossy/studio-desk";
import type { PressStore, SentPress } from "./pressStore";
import { printOf } from "./print";

type Heard<T> = Exclude<T, NoAnswer> | null;
const NOT_SIGNED_IN: NoAnswer = { status: "notSignedIn" };
const later: Later = (ms, run) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

export function openPublishing({
  id,
  port,
  versions,
  copy,
  presses,
  newKey,
  signedIn,
  after = later,
}: {
  id: string;
  port: PublishingPort;
  versions: Pick<VersionsPort, "list" | "open">;
  copy: AccountCopy;
  presses: PressStore;
  newKey: () => string;
  /** Who is signed in at this moment. */
  signedIn: () => string | null;
  after?: Later;
}): Publishing {
  const told = createListeners();
  let closed = false;
  let state: PublishingState = {
    editions: null,
    publishing: null,
    withdrawing: false,
    room: { step: "looking" },
    print: null,
    stop: null,
    trouble: null,
  };
  const put = (change: Partial<PublishingState>): void => {
    if (closed) return;
    state = { ...state, ...change };
    told.tell();
  };
  const asking = createAsking({
    after,
    changed: () => {
      if (asking.trouble() !== state.trouble)
        put({ trouble: asking.trouble() });
    },
  });
  /** Ask until there is an answer, in this maker's name alone: the asking may outlast their being
   * signed in (INV-S10). */
  const askFor = <T extends { readonly status: string }>(
    maker: string | null,
    call: () => Promise<T | NoAnswer>,
  ): Promise<T | null> =>
    asking.ask(() =>
      signedIn() === maker ? call() : Promise.resolve(NOT_SIGNED_IN),
    );
  const over = (): boolean => closed;
  /** The edition people solve now. */
  const live = (): PublishedEdition | null => {
    const latest = state.editions?.[0];
    return latest === undefined || latest.withdrawnAt !== null ? null : latest;
  };

  // ---- what is published
  /** The puzzle is in the account: hear what was published from it. */
  async function list(): Promise<void> {
    const answer = await asking.ask(() => port.editions(id));
    if (answer === null) return;
    show(answer.status === "listed" ? answer.editions : []);
  }
  /** Another device may have published the puzzle since, or withdrawn it. */
  let listingAgain = false;
  async function listAgain(): Promise<void> {
    if (state.editions === null || listingAgain) return;
    listingAgain = true;
    let before: readonly PublishedEdition[];
    do {
      before = state.editions;
      const answer = await asking.ask(() => port.editions(id));
      if (answer?.status !== "listed") break;
      // What was published or withdrawn here while this was asked is later than what it says.
      if (state.editions === before) {
        const [was] = before;
        const [is] = answer.editions;
        // Most looks bring no news, and what is known of the latest one stands.
        if (is?.number !== was?.number || is?.withdrawnAt !== was?.withdrawnAt)
          show(answer.editions);
        break;
      }
    } while (!closed);
    listingAgain = false;
  }
  function show(editions: readonly PublishedEdition[]): void {
    const before = live();
    put({ editions });
    const now = live();
    if (now?.puzzleId !== before?.puzzleId || before === null) {
      put({ room: { step: now === null ? "none" : "looking" } });
      if (now !== null) void findRoom(now.puzzleId);
    }
    void learn();
  }
  /** With one edition in, or in place of the one with its number. */
  const withEdition = (
    edition: PublishedEdition,
  ): readonly PublishedEdition[] =>
    [
      edition,
      ...(state.editions ?? []).filter(
        ({ number }) => number !== edition.number,
      ),
    ].sort((a, b) => b.number - a.number);

  /** What people solve now, to tell what has changed since. */
  async function learn(): Promise<void> {
    const edition = live();
    if (edition === null) return put({ print: null });
    const last = presses.published(id);
    if (last?.number === edition.number) return put({ print: last.print });
    const held = copy.held();
    if (held?.revision === edition.revision)
      return put({ print: printOf(held.document) });
    const document = await asPublished(edition);
    if (document !== null && live()?.number === edition.number)
      put({ print: printOf(document) });
  }
  /** The version kept when this edition was published. */
  async function asPublished(
    edition: PublishedEdition,
  ): Promise<StudioDocument | null> {
    let after: string | null = null;
    do {
      const from: string | null = after;
      const page: Heard<VersionsAnswer> = await asking.ask<
        Heard<VersionsAnswer> & object
      >(() => versions.list(id, from));
      if (page?.status !== "listed") return null;
      const kept = page.versions.find(
        ({ kind, revision }) =>
          kind === "edition" && revision === edition.revision,
      );
      if (kept !== undefined) {
        const opened = await asking.ask(() => versions.open(id, kept.id));
        return opened?.status === "opened" ? opened.document : null;
      }
      after = page.next;
    } while (after !== null);
    return null;
  }

  // ---- a press
  async function finish(press: SentPress): Promise<void> {
    put({ publishing: "sent" });
    const answer = await askFor(press.account ?? signedIn(), () =>
      port.publish(id, press.revision, press.key),
    );
    if (answer === null) return; // The next page asks, with the same key.
    presses.forget(id);
    if (answer.status === "published") {
      const { edition } = answer;
      if (press.print !== null)
        presses.keepPublished(id, {
          number: edition.number,
          print: press.print,
        });
      put({ publishing: null, stop: null });
      show(withEdition(edition));
      return;
    }
    put({ publishing: null, stop: stopFor(answer) });
    // What the account holds is not what this page thought.
    if (answer.status === "movedOn") copy.look();
  }

  // ---- rooms
  async function findRoom(
    puzzleId: string,
    /** One that is known already is not the one just asked for. It is still there to go to. */
    not?: string,
  ): Promise<boolean> {
    const answer = await asking.ask(() => port.room(puzzleId));
    if (answer === null || live()?.puzzleId !== puzzleId) return true;
    // One was started while this was asked.
    if (state.room.step !== "looking") return true;
    put({
      room:
        answer.status === "open"
          ? { step: "open", room: answer.room }
          : { step: "none" },
    });
    return answer.status === "open" && answer.room.gameId !== not;
  }

  /** Hear what was published once the puzzle is in the account, whatever was in the way. */
  let listing = false;
  async function heed(): Promise<void> {
    if (listing || closed) return;
    listing = true;
    const hurdle = await whenThere(copy);
    // Asked again when the copy next changes.
    if (hurdle === null) await list();
    else listing = false;
  }
  /** The last press came to nothing for want of the account's copy, which may be had by now. */
  let waited: PublishingState["stop"] = null;
  const stopHeeding = copy.subscribe(() => {
    void heed();
    if (waited !== null && state.stop === waited && copy.hurdle() === null)
      put({ stop: null });
  });
  void heed();
  const left = presses.sent(id);
  if (left !== null) void finish(left);

  return {
    read: () => state,
    subscribe: told.subscribe,
    async publish(document) {
      if (state.publishing !== null || closed) return;
      const print = printOf(document);
      const key = newKey();
      const maker = signedIn();
      put({ publishing: "saving", stop: null });
      const held = await whenSaved(copy, over);
      if (held === null) return;
      if (typeof held === "string") {
        const stop = { why: held };
        waited = held === "clash" ? null : stop;
        return put({ publishing: null, stop });
      }
      if (printOf(held.document) !== print)
        return put({ publishing: null, stop: { why: "movedOn" } });
      const press = {
        key,
        ...(maker !== null && { account: maker }),
        revision: held.revision,
        print,
      };
      presses.keepSent(id, press);
      await finish(press);
    },
    async withdraw() {
      const edition = live();
      if (edition === null || state.withdrawing) return;
      put({ withdrawing: true, stop: null });
      const answer = await askFor(signedIn(), () =>
        port.withdraw(id, edition.number),
      );
      if (answer === null) return;
      put({ withdrawing: false });
      if (answer.status === "withdrawn") show(withEdition(answer.edition));
      else await list();
    },
    async startRoom() {
      const edition = live();
      if (edition === null || state.room.step === "starting") return;
      const { puzzleId } = edition;
      const { room } = state;
      const before = room.step === "open" ? room.room.gameId : undefined;
      put({ room: { step: "starting" }, stop: null });
      const answer = await port.startRoom(puzzleId);
      if (closed || live()?.puzzleId !== puzzleId) return;
      if (answer.status === "open")
        return put({ room: { step: "open", room: answer.room } });
      if (answer.status === "notSignedIn")
        return put({ room, stop: { why: "signIn" } });
      if (answer.status === "none") {
        // Withdrawn or replaced from another device.
        put({ room: { step: "none" }, stop: { why: "noRoom" } });
        return list();
      }
      // It may have started. Asking again could start two, so look for it.
      put({ room: { step: "looking" } });
      if (!(await findRoom(puzzleId, before))) put({ stop: { why: "noRoom" } });
    },
    wake() {
      asking.wake();
      void listAgain();
    },
    close() {
      closed = true;
      stopHeeding();
      asking.stop();
    },
  };
}

function stopFor(
  answer: Exclude<
    Awaited<ReturnType<PublishingPort["publish"]>>,
    { status: "published" | "offline" | "notSignedIn" }
  >,
): PublishStop {
  switch (answer.status) {
    case "notReady":
      return { why: "notReady", errors: answer.errors };
    case "tooNew":
      return { why: "newer" };
    default:
      return { why: answer.status };
  }
}
