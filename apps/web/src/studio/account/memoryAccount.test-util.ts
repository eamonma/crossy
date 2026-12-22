// For tests: the accounts of a server that is not there. It keeps the rules the real one keeps:
// a save names the revision it replaces, the same document again is already saved, and a puzzle in
// the trash takes no save.
import { canonical, diff, patch } from "@crossy/studio";
import type {
  AccountPort,
  AccountPuzzle,
  Merge,
  NoAnswer,
  StudioDocument,
} from "../contracts";
import { summarize } from "../storage/summary";

export interface Kept {
  readonly owner: string;
  revision: number;
  document: StudioDocument;
  createdAt: number;
  savedAt: number;
  deletedAt: number | null;
  /** Documents a clash replaced. */
  readonly versions: StudioDocument[];
}

/** How a call gets there and back. `deliver` may run late, twice, or never. */
export type Carry = <T>(deliver: () => T) => Promise<T | NoAnswer>;
const atOnce: Carry = (deliver) => Promise.resolve(deliver());

const equal = (a: unknown, b: unknown): boolean =>
  canonical(a) === canonical(b);

export function createMemoryAccount(now: () => number = Date.now) {
  const puzzles = new Map<string, Kept>();

  function port(owner: string, carry: Carry = atOnce): AccountPort {
    const mine = (id: string): Kept | undefined => {
      const kept = puzzles.get(id);
      return kept?.owner === owner ? kept : undefined;
    };
    const listed = (id: string, kept: Kept): AccountPuzzle => ({
      id,
      ...summarize(kept.document),
      filled: [],
      createdAt: kept.createdAt,
      savedAt: kept.savedAt,
      revision: kept.revision,
      ...(kept.deletedAt !== null && { deletedAt: kept.deletedAt }),
    });
    return {
      list: (which) =>
        carry(() => ({
          status: "listed",
          puzzles: [...puzzles]
            .filter(([, kept]) => kept.owner === owner)
            .filter(
              ([, { deletedAt }]) =>
                (deletedAt !== null) === (which === "deleted"),
            )
            .map(([id, kept]) => listed(id, kept)),
        })),
      open: (id, known) =>
        carry(() => {
          const kept = mine(id);
          if (kept === undefined) return { status: "gone" };
          if (kept.deletedAt !== null) return { status: "deleted" };
          const { revision, document, savedAt } = kept;
          return revision === known
            ? { status: "unchanged" }
            : { status: "opened", revision, document, savedAt };
        }),
      create: (id, document) =>
        carry(() => {
          const kept = puzzles.get(id);
          if (kept === undefined) {
            puzzles.set(id, {
              owner,
              revision: 1,
              document,
              createdAt: now(),
              savedAt: now(),
              deletedAt: null,
              versions: [],
            });
            return { status: "saved", revision: 1 };
          }
          if (kept.owner !== owner)
            return { status: "refused", reason: "notAllowed" };
          if (kept.deletedAt !== null) return { status: "deleted" };
          return equal(kept.document, document)
            ? { status: "saved", revision: kept.revision }
            : { status: "changedElsewhere" };
        }),
      save: (id, document, from, keepPrevious) =>
        carry(() => {
          const kept = mine(id);
          if (kept === undefined) return { status: "gone" };
          if (kept.deletedAt !== null) return { status: "deleted" };
          if (equal(kept.document, document))
            return { status: "saved", revision: kept.revision };
          if (kept.revision !== from) return { status: "changedElsewhere" };
          if (keepPrevious) kept.versions.push(kept.document);
          kept.document = document;
          kept.revision += 1;
          kept.savedAt = now();
          return { status: "saved", revision: kept.revision };
        }),
      remove: (id) =>
        carry(() => {
          const kept = mine(id);
          if (kept === undefined) return { status: "gone" };
          kept.deletedAt ??= now();
          return { status: "removed" };
        }),
      restore: (id) =>
        carry(() => {
          const kept = mine(id);
          if (kept === undefined) return { status: "gone" };
          kept.deletedAt = null;
          return { status: "restored" };
        }),
    };
  }
  return { puzzles, port };
}

export type MemoryAccount = ReturnType<typeof createMemoryAccount>;

/** The merge that merges nothing. */
export const alwaysClash: Merge = () => ({ status: "clash" });

/** Joins changes to different addresses. The real merge asks more; this one is enough to send
 * every road through the loop. */
export const byAddress: Merge = (base, mine, theirs) => {
  const there = new Map(diff(base, theirs).map((c) => [c.path, c.after]));
  const here = diff(base, mine).filter(
    (c) => !(there.has(c.path) && there.get(c.path) === c.after),
  );
  if (here.some((c) => there.has(c.path))) return { status: "clash" };
  return { status: "merged", document: patch(theirs, here) };
};
