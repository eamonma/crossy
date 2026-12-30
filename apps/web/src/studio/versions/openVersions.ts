// The kept versions of one open puzzle: listing them, looking at one, naming what is here now, and
// making one the puzzle again. Naming and using work on what the account holds, so each waits for the
// puzzle to be saved first, and each can be asked again when an answer is lost.
import { DocumentUnreadable, SchemaTooNew, migrate } from "@crossy/studio";
import type {
  AccountCopy,
  NoAnswer,
  RemoveAnswer,
  RenameAnswer,
  Version,
  Versions,
  VersionsPort,
  VersionsState,
} from "../contracts";
import { createAsking } from "../account/asking";
import { whenSaved, whenThere } from "../account/saved";
import type { Later } from "../account/runSync";
import { createListeners } from "@crossy/studio-desk";

/** How often to look for the puzzle a used version has become, until it is here. */
const LOOK_AGAIN_MS = 1_000;

const later: Later = (ms, run) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

export function openVersions({
  id,
  port,
  copy,
  after = later,
}: {
  id: string;
  port: VersionsPort;
  copy: AccountCopy;
  after?: Later;
}): Versions {
  const told = createListeners();
  let closed = false;
  let next: string | null = null;
  let state: VersionsState = {
    versions: null,
    older: false,
    chosen: null,
    busy: null,
    named: null,
    stop: null,
    trouble: null,
  };
  const put = (change: Partial<VersionsState>): void => {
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
  const over = (): boolean => closed;

  let refreshing: Promise<void> | null = null;
  const refresh = (): Promise<void> =>
    (refreshing ??= list().finally(() => {
      refreshing = null;
    }));
  /** The account has had a copy of the puzzle, so it can be asked about it. */
  let there = false;
  async function list(): Promise<void> {
    if (!there) {
      const hurdle = await whenThere(copy);
      if (closed) return;
      if (hurdle !== null) return put({ stop: hurdle });
      there = true;
    }
    const page = await asking.ask(() => port.list(id, null));
    if (page === null) return;
    if (page.status !== "listed")
      return put({ versions: [], older: false, stop: page.status });
    next = page.next;
    put({ versions: page.versions, older: next !== null });
  }
  /** What stood in the way of a list that is on screen may be gone. */
  const stopHeeding = copy.subscribe(() => {
    const { versions, stop } = state;
    if (versions !== null || stop === null || copy.hurdle() !== null) return;
    put({ stop: null });
    void refresh();
  });

  async function choose(version: Version | null): Promise<void> {
    if (state.busy === "using") return;
    if (version === null) return put({ chosen: null, stop: null });
    if (state.chosen?.version.id === version.id) return;
    put({
      chosen: { version, document: null, unreadable: false },
      stop: null,
      named: null,
    });
    const answer = await asking.ask(() => port.open(id, version.id));
    // Another was chosen while this one was on its way.
    if (answer === null || state.chosen?.version.id !== version.id) return;
    if (answer.status !== "opened") {
      put({ chosen: null, stop: answer.status });
      return refresh();
    }
    try {
      const document = migrate(answer.document);
      put({ chosen: { version, document, unreadable: false } });
    } catch (error) {
      if (!(
        error instanceof SchemaTooNew || error instanceof DocumentUnreadable
      ))
        throw error;
      put({ chosen: { version, document: null, unreadable: true } });
    }
  }

  /** Resolves once the page shows what the account now has. */
  const arrived = (revision: number): Promise<void> =>
    new Promise((resolve) => {
      let cancel = (): void => {};
      const look = (): void => {
        copy.look();
        cancel = after(LOOK_AGAIN_MS, look);
      };
      const heed = (): void => {
        const here =
          closed ||
          copy.hurdle() !== null ||
          (copy.held()?.revision ?? 0) >= revision;
        if (!here) return;
        cancel();
        stop();
        resolve();
      };
      const stop = copy.subscribe(heed);
      look();
      heed();
    });

  /** Rename or delete a named version. What comes of it is put in the list that is on screen, which may
   * hold older pages. */
  async function alter<T extends { readonly status: string }>(
    call: () => Promise<T | NoAnswer>,
    done: (answer: T) => Partial<VersionsState>,
  ): Promise<void> {
    if (state.busy !== null) return;
    put({ busy: "changing", stop: null, named: null });
    const answer = await asking.ask<T>(call);
    if (answer !== null) put({ busy: null, ...done(answer) });
  }
  const without = ({ id }: Version): Partial<VersionsState> => ({
    versions: state.versions?.filter((version) => version.id !== id) ?? null,
    ...(state.chosen?.version.id === id && { chosen: null }),
  });

  return {
    read: () => state,
    subscribe: told.subscribe,
    refresh,
    async more() {
      const from = next;
      if (from === null) return;
      next = null;
      const page = await asking.ask(() => port.list(id, from));
      if (page?.status !== "listed") {
        next = from;
        return;
      }
      next = page.next;
      const known = new Set(state.versions?.map((version) => version.id));
      put({
        versions: [
          ...(state.versions ?? []),
          ...page.versions.filter((version) => !known.has(version.id)),
        ],
        older: next !== null,
      });
    },
    choose,
    async chooseClash() {
      await refresh();
      const clash = state.versions?.find(({ kind }) => kind === "clash");
      if (clash !== undefined) await choose(clash);
      else put({ stop: "none" });
    },
    async use() {
      const { chosen, busy } = state;
      if (chosen?.document == null || busy !== null) return;
      put({ busy: "using", stop: null });
      const held = await whenSaved(copy, over);
      if (held === null) return;
      if (typeof held === "string") return put({ busy: null, stop: held });
      const answer = await asking.ask(() =>
        port.use(id, chosen.version.id, held.revision),
      );
      if (answer === null) return;
      if (answer.status !== "used") {
        put({ busy: null, stop: answer.status });
        if (answer.status === "movedOn") copy.look();
        return refresh();
      }
      await arrived(answer.revision);
      put({ busy: null, chosen: null });
      return refresh();
    },
    async name(name) {
      const wanted = name.trim();
      if (wanted === "" || state.busy !== null) return;
      put({ busy: "naming", stop: null, named: null });
      const held = await whenSaved(copy, over);
      if (held === null) return;
      if (typeof held === "string") return put({ busy: null, stop: held });
      const answer = await asking.ask(() =>
        port.name(id, held.revision, wanted),
      );
      if (answer === null) return;
      if (answer.status === "named") put({ busy: null, named: answer.version });
      else {
        put({ busy: null, stop: answer.status });
        if (answer.status === "movedOn") copy.look();
      }
      return refresh();
    },
    async rename(version, name) {
      const wanted = name.trim();
      if (wanted === "" || wanted === version.name) return;
      await alter<Exclude<RenameAnswer, NoAnswer>>(
        () => port.rename(id, version.id, wanted),
        (answer) => {
          if (answer.status !== "renamed")
            return {
              stop: answer.status,
              ...(answer.status === "none" && without(version)),
            };
          const { chosen } = state;
          return {
            versions:
              state.versions?.map((each) =>
                each.id === version.id ? answer.version : each,
              ) ?? null,
            ...(chosen?.version.id === version.id && {
              chosen: { ...chosen, version: answer.version },
            }),
          };
        },
      );
    },
    remove: (version) =>
      alter<Exclude<RemoveAnswer, NoAnswer>>(
        () => port.remove(id, version.id),
        ({ status }) =>
          status === "removed" ? without(version) : { stop: status },
      ),
    wake: () => asking.wake(),
    close() {
      closed = true;
      stopHeeding();
      asking.stop();
      told.tell();
    },
  };
}
