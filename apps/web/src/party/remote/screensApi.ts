// The room menu's calls for TVs (PROTOCOL.md §12b), with the member's bearer through the authed
// seam: redeem a code from inside the room, list the room's live seats, disconnect one. A seat
// belongs to the room, so any member may disconnect any of them.
import type { ScreenSeatView } from "@crossy/protocol";
import { authedFetch } from "../../net/authedFetch";
import type { Bearer } from "../../net/authedFetch";

/** Where the room's REST calls go: the room admin wiring LiveApp already threads to the toolbar. */
export interface ScreensApi {
  readonly apiBase: string;
  readonly gameId: string;
  readonly bearer: Bearer;
}

/** Why a code did not put the room on a TV, as the field says it. */
export type PairRefusal =
  "invalid" | "limit" | "windowClosed" | "rateLimited" | "failed";

const REFUSALS: Readonly<Record<string, PairRefusal>> = {
  SCREEN_CODE_INVALID: "invalid",
  SCREEN_LIMIT: "limit",
  SCREEN_WINDOW_CLOSED: "windowClosed",
  RATE_LIMITED: "rateLimited",
};

const screensUrl = (api: ScreensApi) =>
  `${api.apiBase}/games/${encodeURIComponent(api.gameId)}/screens`;

async function errorCode(res: Response): Promise<string | null> {
  try {
    const body = (await res.json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

/** `POST /games/{id}/screens {code}`: the code a member typed, already read (screenCode.ts). */
export async function pairScreen(
  api: ScreensApi,
  code: string,
): Promise<{ ok: true } | { ok: false; reason: PairRefusal }> {
  try {
    const res = await authedFetch(api.bearer, screensUrl(api), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    if (res.ok) return { ok: true };
    const c = await errorCode(res);
    return { ok: false, reason: (c !== null && REFUSALS[c]) || "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

function isSeat(x: unknown): x is ScreenSeatView {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.seatId === "string" &&
    typeof o.pairedBy === "string" &&
    typeof o.createdAt === "string" &&
    typeof o.expiresAt === "string"
  );
}

/** `GET /games/{id}/screens`: the room's live seats, oldest first, or null when unreadable. */
export async function listScreens(
  api: ScreensApi,
): Promise<readonly ScreenSeatView[] | null> {
  try {
    const res = await authedFetch(api.bearer, screensUrl(api));
    if (!res.ok) return null;
    const body = (await res.json()) as { screens?: unknown };
    if (!Array.isArray(body.screens) || !body.screens.every(isSeat))
      return null;
    return body.screens;
  } catch {
    return null;
  }
}

/** `DELETE /games/{id}/screens/{seatId}`: true once the room no longer shows on that TV. */
export async function disconnectScreen(
  api: ScreensApi,
  seatId: string,
): Promise<boolean> {
  try {
    const res = await authedFetch(
      api.bearer,
      `${screensUrl(api)}/${encodeURIComponent(seatId)}`,
      { method: "DELETE" },
    );
    return res.ok;
  } catch {
    return false;
  }
}
