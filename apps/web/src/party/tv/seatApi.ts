// The TV's REST calls (PROTOCOL.md §12b). Pairing needs no credential: `POST /screens` mints a code
// and `POST /screens/{pairingId}/poll` collects the seat's token once a member redeems the code from
// inside the room. From then on every read carries `Authorization: Seat <token>`, never `Bearer`, so
// a seat token never reaches the identity provider's verifier and never travels in a URL.
//
// Each answer is read into what the TV does next and nothing more: keep waiting, keep the seat,
// forget it and pair again, or try again later. The TV holds no member credential and never reads
// one (docs/security/screen-seat-threat-model.md).
import {
  SCREEN_CODE_PATTERN,
  SEAT_AUTH_SCHEME,
  SEAT_TOKEN_PATTERN,
} from "@crossy/protocol";
import type { ScreenPairing } from "@crossy/protocol";
import type { ClueRun } from "../../domain/types";
import type { StoredSeat } from "./seatStorage";

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type Pairing = ScreenPairing;

/** A structured clue as the game view carries it (ClientPuzzle, PROTOCOL.md §12). */
export interface ViewClue {
  readonly number: number;
  readonly text: string;
  readonly runs?: readonly ClueRun[];
}

/** The solution-free puzzle on the game view (ClientPuzzle, INV-6). */
export interface ViewPuzzle {
  readonly rows: number;
  readonly cols: number;
  readonly blocks: readonly number[];
  readonly circles?: readonly number[];
  readonly clues?: {
    readonly across: readonly ViewClue[];
    readonly down: readonly ViewClue[];
  };
}

/** What the TV reads off `GET /games/{id}`: the member's view, the invite code in the lobby only. */
export interface SeatGameView {
  readonly puzzle: ViewPuzzle;
  readonly session: { readonly ws: string };
  readonly name?: string | null;
  readonly inviteCode?: string | null;
}

const isString = (x: unknown): x is string => typeof x === "string";

/** `Retry-After` in seconds, as ms; null when absent or not a number. */
function retryAfter(res: Response): number | null {
  const raw = res.headers.get("retry-after");
  if (raw === null) return null;
  const s = Number(raw);
  return Number.isFinite(s) && s >= 0 ? s * 1000 : null;
}

async function body(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const o = (await res.json()) as unknown;
    return typeof o === "object" && o !== null
      ? (o as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function asPairing(o: Record<string, unknown> | null): Pairing | null {
  if (o === null) return null;
  const { pairingId, code, pollSecret, expiresAt } = o;
  if (
    !isString(pairingId) ||
    pairingId === "" ||
    !isString(code) ||
    !SCREEN_CODE_PATTERN.test(code) ||
    !isString(pollSecret) ||
    !SEAT_TOKEN_PATTERN.test(pollSecret) ||
    !isString(expiresAt) ||
    Number.isNaN(Date.parse(expiresAt))
  )
    return null;
  return { pairingId, code, pollSecret, expiresAt };
}

/** `POST /screens`: a code to show. A refusal says how long to wait, when the API said. */
export async function requestPairing(
  apiBase: string,
  fetchFn: Fetch,
): Promise<
  { ok: true; pairing: Pairing } | { ok: false; retryAfterMs: number | null }
> {
  try {
    const res = await fetchFn(`${apiBase}/screens`, { method: "POST" });
    if (res.status === 429) return { ok: false, retryAfterMs: retryAfter(res) };
    if (!res.ok) return { ok: false, retryAfterMs: null };
    const pairing = asPairing(await body(res));
    return pairing === null
      ? { ok: false, retryAfterMs: null }
      : { ok: true, pairing };
  } catch {
    return { ok: false, retryAfterMs: null };
  }
}

export type PollResult =
  | { readonly status: "pending" }
  | { readonly status: "paired"; readonly seat: StoredSeat }
  /** Spent, expired or unknown (one `404` for all, §12b): ask for a new code. */
  | { readonly status: "gone" }
  | { readonly status: "wait"; readonly retryAfterMs: number | null }
  | { readonly status: "failed" };

/** `POST /screens/{pairingId}/poll {pollSecret}`. The secret rides the body, never the URL. */
export async function pollPairing(
  apiBase: string,
  pairing: Pairing,
  fetchFn: Fetch,
): Promise<PollResult> {
  try {
    const res = await fetchFn(
      `${apiBase}/screens/${encodeURIComponent(pairing.pairingId)}/poll`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pollSecret: pairing.pollSecret }),
        cache: "no-store",
      },
    );
    if (res.status === 404) return { status: "gone" };
    if (res.status === 429)
      return { status: "wait", retryAfterMs: retryAfter(res) };
    if (!res.ok) return { status: "failed" };
    const o = await body(res);
    if (o?.status === "pending") return { status: "pending" };
    if (o?.status !== "paired") return { status: "failed" };
    const { gameId, seatId, token } = o;
    if (
      !isString(gameId) ||
      gameId === "" ||
      !isString(seatId) ||
      seatId === "" ||
      !isString(token) ||
      !SEAT_TOKEN_PATTERN.test(token)
    )
      return { status: "failed" };
    return { status: "paired", seat: { gameId, seatId, token } };
  } catch {
    return { status: "failed" };
  }
}

/** A fetch that carries the seat's credential on every request, for the seat's reads. */
export function seatFetch(token: string, fetchFn: Fetch): Fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `${SEAT_AUTH_SCHEME} ${token}`);
    return fetchFn(input, { ...init, headers });
  };
}

function asView(o: Record<string, unknown> | null): SeatGameView | null {
  if (o === null) return null;
  const p = o.puzzle as Record<string, unknown> | null | undefined;
  const s = o.session as Record<string, unknown> | null | undefined;
  if (
    typeof p !== "object" ||
    p === null ||
    typeof p.rows !== "number" ||
    typeof p.cols !== "number" ||
    !Array.isArray(p.blocks) ||
    typeof s !== "object" ||
    s === null ||
    !isString(s.ws)
  )
    return null;
  return o as unknown as SeatGameView;
}

/**
 * `GET /games/{id}` with the seat's credential: the seat's first use (it closes the pairing's
 * collection, so it comes before the socket). Every refusal that names the seat (`401`, `403`,
 * `404`) forgets it; a rate limit, a server error or no network keeps it for another try.
 */
export async function fetchSeatView(
  apiBase: string,
  seat: StoredSeat,
  fetchFn: Fetch,
): Promise<{ ok: true; view: SeatGameView } | { ok: false; forget: boolean }> {
  try {
    const res = await seatFetch(
      seat.token,
      fetchFn,
    )(`${apiBase}/games/${encodeURIComponent(seat.gameId)}`);
    if (res.status === 401 || res.status === 403 || res.status === 404)
      return { ok: false, forget: true };
    if (!res.ok) return { ok: false, forget: false };
    const view = asView(await body(res));
    return view === null ? { ok: false, forget: false } : { ok: true, view };
  } catch {
    return { ok: false, forget: false };
  }
}

/**
 * `DELETE /screens/self` with the seat's credential: the TV takes the room off itself (§12b
 * Revocation). `204` is left. So is `401`, a token that names no seat: there is nothing left to
 * hold. Anything else (a rate limit, a server error, no network) has not left, and the TV keeps
 * the room so it can try again.
 */
export async function leaveSeat(
  apiBase: string,
  token: string,
  fetchFn: Fetch,
): Promise<"left" | "failed"> {
  try {
    const res = await seatFetch(token, fetchFn)(`${apiBase}/screens/self`, {
      method: "DELETE",
    });
    return res.status === 204 || res.status === 401 ? "left" : "failed";
  } catch {
    return "failed";
  }
}
