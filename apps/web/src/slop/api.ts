// The Slop routes from the browser (PROTOCOL.md section 12e). The one place in Slop that knows a route or
// a status. The gallery's routes come with the gallery.
import {
  isSlopToken,
  readJoinedSlop,
  readSlopAsking,
  readSlopLink,
  readSlopWait,
} from "@crossy/protocol";
import type {
  AskSlopRequest,
  JoinedSlop,
  SlopAsking,
  SlopErrorBody,
  SlopErrorCode,
  SlopLinkView,
  SlopWait,
} from "@crossy/protocol";
import { answersWith, nothing, WAIT_MS } from "../net/answers";
import type { Answer as AnswerOf, WhyNotOf } from "../net/answers";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";

type Code =
  SlopErrorCode | "CREW_NOT_FOUND" | "DENIED" | "FULL_ACCOUNT_REQUIRED";

/** Why a call came to nothing. `notOpen`: only asking is behind the feature. */
export type WhyNot = WhyNotOf<Code, SlopErrorBody>;
export type Answer<T> = AnswerOf<T, WhyNot>;

const { of: answerOf } = answersWith<Code, SlopErrorBody>([
  "SLOP_NOT_FOUND",
  "SLOP_LINK_NOT_FOUND",
  "SLOP_RUNNING",
  "SLOP_OVER",
  "SLOP_WORDS",
  "SLOP_DAY_FULL",
  "SLOP_BUSY",
  "SLOP_CLOSED",
  "CREW_NOT_FOUND",
  "DENIED",
  "FULL_ACCOUNT_REQUIRED",
]);

/** The waiting room, and the tag to ask with next time. `wait` is null when it is as that tag had it. */
export interface WaitRead {
  readonly wait: SlopWait | null;
  readonly tag: string | null;
}

export interface SlopApi {
  /** Whether this person can ask now, and how many more they can ask for. */
  asking(): Promise<Answer<SlopAsking>>;
  /** Ask in a waiting room of its own, or for another try in one that is there. */
  ask(request: AskSlopRequest, roomId?: string): Promise<Answer<SlopWait>>;
  room(roomId: string, tag?: string | null): Promise<Answer<WaitRead>>;
  /** The square to start on, or null to take it back. */
  start(roomId: string, start: number | null): Promise<Answer<true>>;
  stop(roomId: string): Promise<Answer<SlopWait>>;
  join(token: string): Promise<Answer<JoinedSlop>>;
  keepWords(askId: string, wordsPrivate: boolean): Promise<Answer<true>>;
}

export function slopApi(apiBase: string, bearer: Bearer): SlopApi {
  const send = (
    method: string,
    path: string,
    { body, tag }: { body?: unknown; tag?: string | null } = {},
  ): Promise<Response> =>
    authedFetch(bearer, `${apiBase}/slop${path}`, {
      method,
      signal: AbortSignal.timeout(WAIT_MS),
      headers: {
        ...(body !== undefined && { "content-type": "application/json" }),
        ...(typeof tag === "string" && { "if-none-match": tag }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const room = (id: string): string => `/rooms/${encodeURIComponent(id)}`;
  return {
    asking: () => answerOf(send("GET", "/asking"), readSlopAsking),
    ask: (request, roomId) =>
      answerOf(
        send("POST", roomId === undefined ? "/rooms" : `${room(roomId)}/asks`, {
          body: request,
        }),
        readSlopWait,
      ),
    room: async (roomId, tag = null) => {
      const asked = send("GET", room(roomId), { tag });
      const response = await asked.catch(() => null);
      return response?.status === 304
        ? { ok: true, value: { wait: null, tag } }
        : answerOf(asked, (body, { headers }): WaitRead | null => {
            const wait = readSlopWait(body);
            return wait && { wait, tag: headers.get("etag") };
          });
    },
    start: (roomId, start) =>
      answerOf(
        send("PATCH", `${room(roomId)}/me`, { body: { start } }),
        nothing,
      ),
    stop: (roomId) =>
      answerOf(send("DELETE", `${room(roomId)}/ask`), readSlopWait),
    join: (token) =>
      isSlopToken(token)
        ? answerOf(send("POST", `/link/${token}/join`), readJoinedSlop)
        : Promise.resolve(noSuchLink),
    keepWords: (askId, wordsPrivate) =>
      answerOf(
        send("PATCH", `/asks/${encodeURIComponent(askId)}`, {
          body: { wordsPrivate },
        }),
        nothing,
      ),
  };
}

/** An address that could not be a link is not sent anywhere. */
const noSuchLink = {
  ok: false,
  why: "SLOP_LINK_NOT_FOUND",
  body: {},
} as const;

/** What a stranger who holds the link may read. It asks as nobody: the answer is the same for everyone,
 * and someone signed out has no token to send. */
export function readSlopByLink(
  apiBase: string,
  token: string,
): Promise<Answer<SlopLinkView>> {
  return isSlopToken(token)
    ? answerOf(
        globalThis.fetch(`${apiBase}/slop/link/${token}`, {
          signal: AbortSignal.timeout(WAIT_MS),
        }),
        readSlopLink,
      )
    : Promise.resolve(noSuchLink);
}

/** The token at the end of a waiting room's link, or null for a link this build cannot read. */
export function tokenOf(link: string): string | null {
  const last = link.split("/").at(-1) ?? "";
  return isSlopToken(last) ? last : null;
}
