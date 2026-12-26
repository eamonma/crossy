// One maker's puzzles in their account, over HTTP (PROTOCOL.md section 12c). Everything it hears is
// said again in the Studio's own terms.
import type {
  AccountPuzzle,
  PuzzleList,
  PuzzleOpened,
  PuzzleSaved,
  PutPuzzleRequest,
} from "@crossy/protocol/studio";
import { askAs, whyNot } from "./http";
import type { HttpDeps } from "./http";
import type {
  AccountPort,
  AccountSaveAnswer,
  ListedPuzzle,
  NoAnswer,
  RefusedByAccount,
  StudioDocument,
} from "../contracts";

const PAGE = 100;
const revisionTag = (revision: number): string => `"r${revision}"`;

/** What a refusal of a save means. Null: nothing is said here of this one. */
async function meaningOf(
  response: Response,
): Promise<Exclude<AccountSaveAnswer, { status: "saved" }> | null> {
  const why = await whyNot(response);
  if (why.status !== "refused") return why;
  switch (why.code) {
    case "REVISION_MISMATCH":
      return { status: "changedElsewhere" };
    case "SCHEMA_TOO_OLD":
    case "SCHEMA_UNKNOWN":
      return { status: "tooNew" };
    case "DOCUMENT_TOO_LARGE":
      return { status: "refused", reason: "tooLarge" };
    case "LIMIT_REACHED":
      return { status: "refused", reason: "tooMany" };
    default:
      return why.http === 404 ? null : { status: "refused", reason: "other" };
  }
}

/** A puzzle in the list, with the picture's rows read into squares. */
function listed(puzzle: AccountPuzzle): ListedPuzzle {
  const squares = [...puzzle.picture.join("")];
  const where = (kinds: string): number[] =>
    squares.flatMap((kind, i) => (kinds.includes(kind) ? [i] : []));
  return {
    id: puzzle.id,
    title: puzzle.title.trim(),
    rows: puzzle.rows,
    cols: puzzle.cols,
    blocks: where("#_"),
    filled: where("o"),
    openSquares: puzzle.progress.squares,
    revision: puzzle.revision,
    createdAt: Date.parse(puzzle.createdAt),
    savedAt: Date.parse(puzzle.updatedAt),
    ...(puzzle.published && { published: true }),
    ...(puzzle.deletedAt !== undefined && {
      deletedAt: Date.parse(puzzle.deletedAt),
    }),
  };
}

export function httpAccount(account: string, deps: HttpDeps): AccountPort {
  const asked = askAs(account, deps);
  const ask: typeof asked = (path, init, read) =>
    asked(`/studio/puzzles${path}`, init, read);
  const put = (
    id: string,
    condition: Record<string, string>,
    body: PutPuzzleRequest,
    /** What a 404 with no code means here. */
    unknown: AccountSaveAnswer,
  ): Promise<AccountSaveAnswer> =>
    ask<AccountSaveAnswer>(
      `/${id}`,
      {
        method: "PUT",
        headers: { "content-type": "application/json", ...condition },
        body: JSON.stringify(body),
      },
      async (response) => {
        if (!response.ok) return (await meaningOf(response)) ?? unknown;
        const { revision } = (await response.json()) as PuzzleSaved;
        return { status: "saved", revision };
      },
    );
  /** To the trash, or out of it, which a full account refuses. */
  const move = <T extends "removed" | "restored">(
    path: string,
    method: string,
    done: T,
  ): Promise<{ readonly status: T | "gone" } | RefusedByAccount | NoAnswer> =>
    ask<{ readonly status: T | "gone" } | RefusedByAccount | NoAnswer>(
      path,
      { method },
      async (response) => {
        if (response.ok) return { status: done };
        const meaning = await meaningOf(response);
        return meaning?.status === "gone" ||
          meaning?.status === "offline" ||
          meaning?.status === "notSignedIn" ||
          (meaning?.status === "refused" && meaning.reason === "tooMany")
          ? meaning
          : { status: "offline" };
      },
    );

  return {
    async list(which) {
      const puzzles: ListedPuzzle[] = [];
      let cursor: string | null = null;
      do {
        const query = new URLSearchParams({ limit: String(PAGE) });
        if (which === "deleted") query.set("trash", "1");
        if (cursor !== null) query.set("cursor", cursor);
        const page: PuzzleList | NoAnswer = await ask<PuzzleList | NoAnswer>(
          `?${query}`,
          {},
          async (response) => {
            if (response.ok) return (await response.json()) as PuzzleList;
            const meaning = await meaningOf(response);
            return meaning?.status === "notSignedIn"
              ? meaning
              : { status: "offline" };
          },
        );
        if ("status" in page) return page;
        puzzles.push(...page.puzzles.map(listed));
        cursor = page.next;
      } while (cursor !== null);
      return { status: "listed", puzzles };
    },
    open: (id, known) =>
      ask<Awaited<ReturnType<AccountPort["open"]>>>(
        `/${id}`,
        known === null
          ? {}
          : { headers: { "if-none-match": revisionTag(known) } },
        async (response) => {
          if (response.status === 304) return { status: "unchanged" };
          if (response.ok) {
            const { revision, document, updatedAt } =
              (await response.json()) as PuzzleOpened;
            const savedAt = Date.parse(updatedAt);
            return { status: "opened", revision, document, savedAt };
          }
          const meaning = await meaningOf(response);
          switch (meaning?.status) {
            case "deleted":
            case "gone":
            case "offline":
            case "notSignedIn":
              return meaning;
            default:
              return { status: "offline" };
          }
        },
      ),
    create: (id: string, document: StudioDocument) =>
      // A caller without the feature hears what an unknown route says.
      put(
        id,
        { "if-none-match": "*" },
        { document },
        { status: "refused", reason: "other" },
      ),
    save: (id, document, from, keepPrevious) =>
      put(
        id,
        { "if-match": revisionTag(from) },
        { document, ...(keepPrevious && { keepPrevious: "clash" }) },
        // An API older than this page. The puzzle is not gone.
        { status: "offline" },
      ),
    remove: (id) =>
      move(`/${id}`, "DELETE", "removed") as ReturnType<AccountPort["remove"]>,
    restore: (id) => move(`/${id}/undelete`, "POST", "restored"),
  };
}
