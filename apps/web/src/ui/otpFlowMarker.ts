// The same-browser marker for the email OTP flow. It lives in the UI/session layer, never in the
// Supabase adapter, so the vendor boundary stays clean (dependency-cruiser bars @supabase/* here).
// The marker is set when this browser starts an email sign-in (sendEmailOtp), and read on the
// /auth/confirm landing to decide whether a magic-link click began in THIS browser: present means
// verify silently (Claude.ai behavior), absent means a different device started the flow and we
// guide rather than auto-verify. It also keeps the page the sign-in was asked for on, so the link can
// lead back there: the link itself always lands on /auth/confirm. The email, the time and a page of
// ours are all it holds, so a stale marker is harmless and simply ages out.
//
// This is not identity state, so it does not sit behind the Identity port; it is a local hint the
// confirm route consults. All reads and writes guard for an absent or throwing localStorage
// (private mode, storage disabled), degrading to "absent" rather than throwing.

/** The localStorage key. Namespaced so it never collides with another crossy.* value. */
const MARKER_KEY = "crossy.otp.pending";

/** A marker older than this reads as absent: a link clicked long after starting is treated as
 *  cross-device, so a day-old tab never silently verifies. One hour is generous for one sitting. */
const MARKER_TTL_MS = 60 * 60 * 1000;

/** The stored shape: the email the code was sent to, when the flow started (epoch ms), and the page
 *  it started on, as a path of ours with its query. */
export interface OtpFlowMarker {
  email: string;
  ts: number;
  from?: string;
}

/** A path on this site. Two slashes, or a slash and a backslash, name another one. */
const OUR_PATH = /^\/(?![/\\])/;

/** localStorage, or null when it is absent or throws on access (private mode, disabled storage). */
function safeStorage(): Storage | null {
  try {
    if (typeof globalThis.localStorage === "undefined") return null;
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/**
 * Record that this browser started an email OTP flow. Called from the modal the instant a code is
 * requested, before sendEmailOtp, so the marker is in place if the user finishes on a magic link.
 * A failed write is swallowed: the flow still works, the confirm route simply falls to the
 * cross-device guidance, which is the safe default.
 */
export function setOtpFlowMarker(
  email: string,
  now: number = Date.now(),
  from?: string,
): void {
  const storage = safeStorage();
  if (storage === null) return;
  try {
    storage.setItem(MARKER_KEY, JSON.stringify({ email, ts: now, from }));
  } catch {
    // Quota or a serialization error: leave no marker rather than throw.
  }
}

/**
 * Read the marker if this browser started the flow within the TTL, else null. A missing, malformed,
 * or aged-out value is null (absent): the confirm route then shows the cross-device guidance and
 * its explicit escape hatch, never a silent verify. A validated marker is returned so the caller
 * can, if it likes, show the email it belongs to.
 */
export function readOtpFlowMarker(
  now: number = Date.now(),
): OtpFlowMarker | null {
  const storage = safeStorage();
  if (storage === null) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(MARKER_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  const { email, ts, from } = record;
  if (typeof email !== "string" || typeof ts !== "number") return null;
  if (now - ts > MARKER_TTL_MS) return null;
  return typeof from === "string" && OUR_PATH.test(from)
    ? { email, ts, from }
    : { email, ts };
}

/** True when a valid, in-window marker exists: this browser began the flow. */
export function hasOtpFlowMarker(now: number = Date.now()): boolean {
  return readOtpFlowMarker(now) !== null;
}

/** Clear the marker. Called on a successful sign-in, so a later link click does not re-verify. */
export function clearOtpFlowMarker(): void {
  const storage = safeStorage();
  if (storage === null) return;
  try {
    storage.removeItem(MARKER_KEY);
  } catch {
    // Nothing to do: an unremovable marker simply ages out on its own.
  }
}

// The browser extension's email sign-in, begun on a page of ours (extensionEmail/). Its email holds the
// same link as any other, and the link can sign in this website but never the extension; using it also
// spends the code. So the note says whose email it was, and the confirm route sends the person back to
// the code. It takes the marker's own place: whichever sign-in asked last is the one the newest email
// belongs to, and an older website marker can no longer let the link through. It holds no address.

/** Record that this browser asked for a code to sign in the extension. */
export function setExtensionOtpMarker(now: number = Date.now()): void {
  try {
    safeStorage()?.setItem(
      MARKER_KEY,
      JSON.stringify({ extension: true, ts: now }),
    );
  } catch {
    // Leave no marker: the confirm route falls to its other-device guidance.
  }
}

/** True when the last email this browser asked for, within the hour, was the extension's. */
export function hasExtensionOtpMarker(now: number = Date.now()): boolean {
  try {
    const kept = JSON.parse(safeStorage()?.getItem(MARKER_KEY) ?? "null") as {
      extension?: unknown;
      ts?: unknown;
    } | null;
    return (
      kept?.extension === true &&
      typeof kept.ts === "number" &&
      now - kept.ts <= MARKER_TTL_MS
    );
  } catch {
    return false;
  }
}

/** Clear the note, and only the note: a website sign-in begun since keeps its own marker. */
export function clearExtensionOtpMarker(): void {
  if (hasExtensionOtpMarker()) clearOtpFlowMarker();
}
