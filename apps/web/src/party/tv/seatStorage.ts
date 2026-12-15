// The seat a paired TV keeps (PROTOCOL.md §12b step 4): `{gameId, seatId, token}` in localStorage,
// so a reload reconnects without a new code. On a fatal error the TV forgets it and returns to
// pairing. The token is a credential: it is never logged and never put in a URL
// (docs/security/screen-seat-threat-model.md). A stored value that is not a seat reads as none.
import { SEAT_TOKEN_PATTERN } from "@crossy/protocol";

export const SEAT_KEY = "crossy.tv.seat";

export interface StoredSeat {
  readonly gameId: string;
  readonly seatId: string;
  readonly token: string;
}

export function readSeat(storage: Storage): StoredSeat | null {
  try {
    const raw = storage.getItem(SEAT_KEY);
    if (raw === null) return null;
    const o = JSON.parse(raw) as Record<string, unknown> | null;
    if (typeof o !== "object" || o === null) return null;
    const { gameId, seatId, token } = o;
    if (
      typeof gameId !== "string" ||
      gameId === "" ||
      typeof seatId !== "string" ||
      seatId === "" ||
      typeof token !== "string" ||
      !SEAT_TOKEN_PATTERN.test(token)
    )
      return null;
    return { gameId, seatId, token };
  } catch {
    return null;
  }
}

export function writeSeat(storage: Storage, seat: StoredSeat): void {
  try {
    const { gameId, seatId, token } = seat;
    storage.setItem(SEAT_KEY, JSON.stringify({ gameId, seatId, token }));
  } catch {
    // A browser that refuses storage pairs again after a reload; nothing else changes.
  }
}

export function forgetSeat(storage: Storage): void {
  try {
    storage.removeItem(SEAT_KEY);
  } catch {
    // Nothing stored, or nothing that can be removed: either way the TV pairs again.
  }
}
