// For tests and the lab: publishing, versions and rooms on a server that is not there, over the
// accounts of memoryAccount.test-util. It keeps the rules of the real one: a key makes one edition
// however often it is asked, the same puzzle again adds none, and a withdrawn edition is not played.
import { NotPublishable, canonical, compile } from "@crossy/studio";
import type {
  PublishedEdition,
  PublishingPort,
  Room,
  StudioDocument,
  Version,
  VersionsPort,
} from "../contracts";
import type {
  Carry,
  Kept,
  MemoryAccount,
} from "../account/memoryAccount.test-util";
import { drawing } from "../contracts/fakes";

type KeptVersion = Version & { readonly document: StudioDocument };
interface Rooms extends Room {
  readonly puzzleId: string;
}
const atOnce: Carry = (deliver) => Promise.resolve(deliver());
const PAGE = 4;

export function createMemoryPublishing(
  account: MemoryAccount,
  now: () => number = Date.now,
) {
  const editions = new Map<string, PublishedEdition[]>();
  const keys = new Map<string, { id: string; number: number }>();
  const versions = new Map<string, KeptVersion[]>();
  const rooms: Rooms[] = [];
  /** What each published puzzle is, by its content without the title and byline. */
  const library = new Map<string, string>();
  let made = 0;

  const listOf = <T>(map: Map<string, T[]>, id: string): T[] => {
    const list = map.get(id) ?? [];
    map.set(id, list);
    return list;
  };
  const standing = (id: string): Kept | { status: "gone" | "deleted" } => {
    const kept = account.puzzles.get(id);
    if (kept === undefined) return { status: "gone" };
    return kept.deletedAt === null ? kept : { status: "deleted" };
  };
  function keep(
    id: string,
    kind: Version["kind"],
    document: StudioDocument,
    revision: number,
    name: string | null = null,
  ): KeptVersion {
    const letters = drawing(document).join("");
    const version: KeptVersion = {
      id: `v${++made}`,
      kind,
      name,
      revision,
      keptAt: now(),
      entries: 0,
      clued: 0,
      squares: letters.replace(/[# ]/g, "").length,
      filled: letters.replace(/[#. ]/g, "").length,
      document,
    };
    listOf(versions, id).unshift(version);
    return version;
  }

  function publishing(carry: Carry = atOnce): PublishingPort {
    return {
      publish: (id, revision, key) =>
        carry(() => {
          const known = keys.get(key);
          if (known !== undefined)
            return {
              status: "published",
              edition: listOf(editions, id).find(
                ({ number }) => number === known.number,
              )!,
              unchanged: false,
            };
          const kept = standing(id);
          if ("status" in kept) return kept;
          if (kept.revision !== revision) return { status: "movedOn" };
          let content: string;
          try {
            const { puzzle } = compile(kept.document);
            const plain = (clue: object) => ({ ...clue, runs: undefined });
            content = canonical({
              ...puzzle,
              clues: {
                across: puzzle.clues.across.map(plain),
                down: puzzle.clues.down.map(plain),
              },
            });
          } catch (error) {
            if (!(error instanceof NotPublishable)) throw error;
            return { status: "notReady", errors: error.problems };
          }
          const all = listOf(editions, id);
          const puzzleId = library.get(content) ?? `z${library.size + 1}`;
          library.set(content, puzzleId);
          const [latest] = all;
          if (latest?.puzzleId === puzzleId && latest.withdrawnAt === null)
            return { status: "published", edition: latest, unchanged: true };
          const edition: PublishedEdition = {
            number: all.length + 1,
            puzzleId,
            revision,
            publishedAt: now(),
            withdrawnAt: null,
          };
          all.unshift(edition);
          keys.set(key, { id, number: edition.number });
          keep(id, "edition", kept.document, revision);
          return { status: "published", edition, unchanged: false };
        }),
      editions: (id) =>
        carry(() => ({
          status: "listed",
          editions: [...listOf(editions, id)],
        })),
      withdraw: (id, number) =>
        carry(() => {
          const all = listOf(editions, id);
          const at = all.findIndex((edition) => edition.number === number);
          if (at < 0) return { status: "gone" };
          const edition = {
            ...all[at]!,
            withdrawnAt: all[at]!.withdrawnAt ?? now(),
          };
          all[at] = edition;
          return { status: "withdrawn", edition };
        }),
      startRoom: (puzzleId) =>
        carry(() => {
          const live = [...editions.values()].some(
            ([latest]) =>
              latest?.puzzleId === puzzleId && latest.withdrawnAt === null,
          );
          if (!live) return { status: "none" };
          const room = {
            gameId: `g${rooms.length + 1}`,
            code: `CODE${rooms.length + 1}`,
          };
          rooms.unshift({ ...room, puzzleId });
          return { status: "open", room };
        }),
      room: (puzzleId) =>
        carry(() => {
          const found = rooms.find((room) => room.puzzleId === puzzleId);
          return found === undefined
            ? { status: "none" }
            : {
                status: "open",
                room: { gameId: found.gameId, code: found.code },
              };
        }),
    };
  }

  function versionsPort(carry: Carry = atOnce): VersionsPort {
    const plain = (kept: KeptVersion): Version => {
      const version = { ...kept };
      delete (version as { document?: StudioDocument }).document;
      return version;
    };
    /** Clashes are kept by the account itself. */
    function all(id: string, kept: Kept): KeptVersion[] {
      const list = listOf(versions, id);
      for (const document of kept.versions)
        if (!list.some((version) => version.document === document))
          keep(id, "clash", document, kept.revision - 1);
      return list;
    }
    return {
      list: (id, after) =>
        carry(() => {
          const kept = standing(id);
          if ("status" in kept) return kept;
          const from = Number(after ?? 0);
          const list = all(id, kept);
          return {
            status: "listed",
            versions: list.slice(from, from + PAGE).map(plain),
            next: list.length > from + PAGE ? String(from + PAGE) : null,
          };
        }),
      open: (id, versionId) =>
        carry(() => {
          const kept = standing(id);
          if ("status" in kept) return kept;
          const found = all(id, kept).find((v) => v.id === versionId);
          return found === undefined
            ? { status: "none" }
            : { status: "opened", document: found.document };
        }),
      name: (id, revision, name) =>
        carry(() => {
          const kept = standing(id);
          if ("status" in kept) return kept;
          if (kept.revision !== revision) return { status: "movedOn" };
          const same = listOf(versions, id).find(
            (v) => v.name === name && v.document === kept.document,
          );
          return {
            status: "named",
            version: plain(
              same ?? keep(id, "named", kept.document, revision, name),
            ),
          };
        }),
      rename: (id, versionId, name) =>
        carry(() => {
          const kept = standing(id);
          if ("status" in kept) return kept;
          const list = all(id, kept);
          const at = list.findIndex((v) => v.id === versionId);
          if (at < 0) return { status: "none" };
          const version: KeptVersion = { ...list[at]!, kind: "named", name };
          list[at] = version;
          return { status: "renamed", version: plain(version) };
        }),
      remove: (id, versionId) =>
        carry(() => {
          const kept = standing(id);
          if ("status" in kept) return kept;
          const list = all(id, kept);
          const at = list.findIndex((v) => v.id === versionId);
          if (at >= 0) list.splice(at, 1);
          return { status: "removed" };
        }),
      use: (id, versionId, from) =>
        carry(() => {
          const kept = standing(id);
          if ("status" in kept) return kept;
          const found = all(id, kept).find((v) => v.id === versionId);
          if (found === undefined) return { status: "none" };
          if (canonical(found.document) === canonical(kept.document))
            return { status: "used", revision: kept.revision };
          if (kept.revision !== from) return { status: "movedOn" };
          keep(id, "restore", kept.document, kept.revision);
          kept.document = found.document;
          kept.revision += 1;
          kept.savedAt = now();
          return { status: "used", revision: kept.revision };
        }),
    };
  }
  return { editions, versions, rooms, keep, publishing, versionsPort };
}
export type MemoryPublishing = ReturnType<typeof createMemoryPublishing>;
