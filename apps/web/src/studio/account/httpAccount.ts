// One maker's account over HTTP (PROTOCOL.md section 12c). The only file of the Studio that knows a
// route or a status code: everything it hears is said again in the Studio's own terms.
import type {
  AccountPuzzle,
  PuzzleList,
  PuzzleOpened,
  PuzzleSaved,
  PutPuzzleRequest,
  StudioErrorBody,
} from "@crossy/protocol/studio";
import { authedFetch } from "../../net/authedFetch";
import type { Bearer } from "../../net/authedFetch";
import type {
  AccountPort,
  AccountSaveAnswer,
  ListedPuzzle,
  NoAnswer,
  StudioDocument,
} from "../contracts";

/** An answer that has not come by now is not waited for. The call may have landed all the same. */
const WAIT_MS = 30_000;
const PAGE = 100;

export interface HttpAccountDeps {
  apiBase: string;
  bearer: Bearer;
  /** Who is signed in at this moment. */
  signedIn: () => string | null;
}

const NOT_SIGNED_IN: NoAnswer = { status: "notSignedIn" };
const revisionTag = (revision: number): string => `"r${revision}"`;

/** What a refusal means, whatever was asked. Null: nothing is said here of this one. */
async function meaningOf(
  response: Response,
): Promise<Exclude<AccountSaveAnswer, { status: "saved" }> | null> {
  const { status } = response;
  if (status === 401) return NOT_SIGNED_IN;
  if (status === 429 || status >= 500) {
    const seconds = Number(response.headers.get("retry-after"));
    return seconds > 0
      ? { status: "offline", retryAfterMs: seconds * 1000 }
      : { status: "offline" };
  }
  const { error } = (await response.json().catch(() => ({}))) as {
    error?: StudioErrorBody["error"] | "FULL_ACCOUNT_REQUIRED";
  };
  switch (error) {
    case "FULL_ACCOUNT_REQUIRED":
      return NOT_SIGNED_IN;
    case "PUZZLE_DELETED":
      return { status: "deleted" };
    case "STUDIO_PUZZLE_NOT_FOUND":
      return { status: "gone" };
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
      return status === 404 ? null : { status: "refused", reason: "other" };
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
    ...(puzzle.deletedAt !== undefined && {
      deletedAt: Date.parse(puzzle.deletedAt),
    }),
  };
}

export function httpAccount(
  account: string,
  { apiBase, bearer, signedIn }: HttpAccountDeps,
): AccountPort {
  /** The token of this maker or none: the session may change while a token is being fetched. */
  const mine: Bearer = {
    getToken: async () => ofMine(await bearer.getToken()),
    refresh: async () => ofMine(await bearer.refresh()),
  };
  const ofMine = (token: string | null): string | null =>
    signedIn() === account ? token : null;

  /** Ask, and read what came back. Whatever goes wrong on the way is no answer. */
  async function ask<T>(
    path: string,
    init: RequestInit,
    read: (response: Response) => Promise<T>,
  ): Promise<T | NoAnswer> {
    if (signedIn() !== account) return NOT_SIGNED_IN;
    try {
      return await read(
        await authedFetch(mine, `${apiBase}/studio/puzzles${path}`, {
          ...init,
          signal: AbortSignal.timeout(WAIT_MS),
        }),
      );
    } catch {
      return signedIn() === account ? { status: "offline" } : NOT_SIGNED_IN;
    }
  }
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
  /** To the trash, or out of it. */
  const move = <T extends "removed" | "restored">(
    path: string,
    method: string,
    done: T,
  ): Promise<{ readonly status: T | "gone" } | NoAnswer> =>
    ask<{ readonly status: T | "gone" } | NoAnswer>(
      path,
      { method },
      async (response) => {
        if (response.ok) return { status: done };
        const meaning = await meaningOf(response);
        return meaning?.status === "gone" ||
          meaning?.status === "offline" ||
          meaning?.status === "notSignedIn"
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
    remove: (id) => move(`/${id}`, "DELETE", "removed"),
    restore: (id) => move(`/${id}/undelete`, "POST", "restored"),
  };
}
