// The address a code was just sent to, kept for this tab alone, so a page that reloads while the
// person is in their mail asks for the code again rather than sending another. Never the code. Lasts
// as long as a code can: an hour. A browser that keeps nothing starts over at the address.
const KEY = "crossy.extensionEmail.sentTo";
const TTL_MS = 60 * 60 * 1000;

export function rememberSentTo(email: string, now: number = Date.now()): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ email, ts: now }));
  } catch {
    // Storage is off or full.
  }
}

export function sentTo(now: number = Date.now()): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as {
      email?: unknown;
      ts?: unknown;
    } | null;
    return typeof kept?.email === "string" &&
      typeof kept.ts === "number" &&
      now - kept.ts <= TTL_MS
      ? kept.email
      : null;
  } catch {
    return null;
  }
}

export function forgetSentTo(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage is off.
  }
}
