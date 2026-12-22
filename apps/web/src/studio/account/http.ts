// How the account, publishing and versions ask the API (PROTOCOL.md section 12c): as one maker, for
// a bounded time, and never by throwing. The files that use this one are the only ones in the Studio
// that know a route or a status code.
import type { StudioErrorBody } from "@crossy/protocol/studio";
import { authedFetch } from "../../net/authedFetch";
import type { Bearer } from "../../net/authedFetch";
import type { NoAnswer, NotThere } from "../contracts";

/** An answer that has not come by now is not waited for. The call may have landed all the same. */
const WAIT_MS = 30_000;

export interface HttpDeps {
  apiBase: string;
  bearer: Bearer;
  /** Who is signed in at this moment. */
  signedIn: () => string | null;
}

const NOT_SIGNED_IN: NoAnswer = { status: "notSignedIn" };
export const OFFLINE: NoAnswer = { status: "offline" };

/** Ask, and read what came back. Whatever goes wrong on the way is no answer. */
export type Ask = <T>(
  path: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
) => Promise<T | NoAnswer>;

export function askAs(
  account: string,
  { apiBase, bearer, signedIn }: HttpDeps,
): Ask {
  /** The token of this maker or none: the session may change while a token is being fetched. */
  const mine: Bearer = {
    getToken: async () => ofMine(await bearer.getToken()),
    refresh: async () => ofMine(await bearer.refresh()),
  };
  const ofMine = (token: string | null): string | null =>
    signedIn() === account ? token : null;
  return async (path, init, read) => {
    if (signedIn() !== account) return NOT_SIGNED_IN;
    try {
      return await read(
        await authedFetch(mine, `${apiBase}${path}`, {
          ...init,
          signal: AbortSignal.timeout(WAIT_MS),
        }),
      );
    } catch {
      return signedIn() === account ? OFFLINE : NOT_SIGNED_IN;
    }
  };
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Why a call was refused. `code` is null for an answer with none, as from a route that is not
 * there: an API older than this page. */
export interface Refused {
  readonly status: "refused";
  readonly http: number;
  readonly code: string | null;
  readonly body: Partial<StudioErrorBody>;
}
/** What a refusal means whatever was asked, or the refusal itself for the caller to read. */
export async function whyNot(
  response: Response,
): Promise<NoAnswer | NotThere | Refused> {
  const { status } = response;
  if (status === 401) return NOT_SIGNED_IN;
  if (status === 429 || status >= 500) {
    const seconds = Number(response.headers.get("retry-after"));
    return seconds > 0
      ? { status: "offline", retryAfterMs: seconds * 1000 }
      : OFFLINE;
  }
  const body = (await response
    .json()
    .catch(() => ({}))) as Partial<StudioErrorBody>;
  switch (body.error as string | undefined) {
    case "FULL_ACCOUNT_REQUIRED":
      return NOT_SIGNED_IN;
    case "PUZZLE_DELETED":
      return { status: "deleted" };
    case "STUDIO_PUZZLE_NOT_FOUND":
      return { status: "gone" };
    default:
      return {
        status: "refused",
        http: status,
        code: body.error ?? null,
        body,
      };
  }
}
/** The refusal, when nothing this caller knows how to say: ask again later. */
export const orOffline = <T extends { readonly status: string }>(
  why: T | Refused,
): Exclude<T, Refused> | NoAnswer =>
  why.status === "refused" ? OFFLINE : (why as Exclude<T, Refused>);
