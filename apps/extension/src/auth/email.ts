// Signing in with a code from an email (DESIGN.md, "Email"). Sending the email needs a captcha, and an
// extension's page may not load one, so a tab on a hosted page sends it and asks for the code. That
// page hands over the address and the code; this checks the code with GoTrue and keeps the session,
// the extension's own like every other. The page is never told a token.
//
// One attempt waits at a time, bound to the tab the worker opened. It is a record in session storage,
// not a promise, because the person is away reading mail for minutes and the worker is torn down
// meanwhile. The record is the tab and the time: never the address or the code.

import { warnDiagnostic } from "../diagnostic";
import { EMAIL_PAGE_URL } from "../settings";
import type { AuthTarget } from "./gotrue";
import { revokeSession, verifyEmailCode } from "./gotrue";
import type { EmailCodeResult, SignInReply } from "./messages";
import type { StoredSession } from "./session";
import { sessionFromTokenResponse } from "./session";
import type { StorageAreaLike } from "./store";
import { saveSession } from "./store";

const ATTEMPT_KEY = "emailAttempt";
/** As long as a code can last. */
const ATTEMPT_TTL_MS = 60 * 60 * 1000;

/** The longest address there is (RFC 5321). */
const MAX_EMAIL = 320;
/** The lengths Supabase can be set to issue; ours is eight. The page holds the person to that. */
const CODE = /^\d{6,10}$/;

interface Attempt {
  readonly tabId: number;
  readonly startedAtMs: number;
}

async function loadAttempt(
  area: StorageAreaLike,
  nowMs: number,
): Promise<Attempt | null> {
  const raw = (await area.get(ATTEMPT_KEY))[ATTEMPT_KEY];
  if (typeof raw !== "object" || raw === null) return null;
  const { tabId, startedAtMs } = raw as Partial<Attempt>;
  if (typeof tabId !== "number" || typeof startedAtMs !== "number") return null;
  return nowMs - startedAtMs <= ATTEMPT_TTL_MS ? { tabId, startedAtMs } : null;
}

/** For the popup, which only words it. The worker asks its EmailSignIn, which knows of a tab still
 *  being opened. */
export async function emailAttemptWaiting(
  area: StorageAreaLike,
  nowMs: number,
): Promise<boolean> {
  return (await loadAttempt(area, nowMs)) !== null;
}

/** The hosted page itself: its top frame, at its one address, as the browser reports the sender. */
function emailPageTab(sender: chrome.runtime.MessageSender): number | null {
  if (sender.frameId !== 0 || sender.url === undefined) return null;
  let url: URL;
  try {
    url = new URL(sender.url);
  } catch {
    return null;
  }
  if (`${url.origin}${url.pathname}` !== EMAIL_PAGE_URL) return null;
  return sender.tab?.id ?? null;
}

export interface EmailSignInDeps {
  /** Session storage: it outlives the worker and, like a tab's id, not the browser. */
  readonly attempts: StorageAreaLike;
  /** Where the signed-in session is kept (store.ts). */
  readonly sessions: StorageAreaLike;
  readonly target: () => Promise<AuthTarget>;
  readonly openTab: (url: string) => Promise<number | undefined>;
  /** Bring a tab forward, on this address. False when it is gone. */
  readonly showTab: (tabId: number, url: string) => Promise<boolean>;
  readonly nowMs: () => number;
  readonly fetchFn?: typeof fetch;
  readonly onSignedIn: (session: StoredSession, tabId: number) => void;
}

export class EmailSignIn {
  /** The page may ask before the tab it is in is on record; everyone waits for that. */
  private starting: Promise<unknown> = Promise.resolve();
  private delivering = false;

  constructor(private readonly deps: EmailSignInDeps) {}

  /** Open the page and wait for its code. A page already waiting comes forward instead: it may hold
   *  an address whose code is on its way, and it keeps that across the reload. */
  start(): Promise<SignInReply> {
    const started = this.starting.then(() => this.open());
    this.starting = started.catch(() => undefined);
    return started;
  }

  private async open(): Promise<SignInReply> {
    const { attempts, openTab, showTab, nowMs } = this.deps;
    const now = await loadAttempt(attempts, nowMs());
    let tabId = now?.tabId;
    if (tabId === undefined || !(await showTab(tabId, EMAIL_PAGE_URL)))
      tabId = await openTab(EMAIL_PAGE_URL).catch(() => undefined);
    if (tabId === undefined) {
      await attempts.remove(ATTEMPT_KEY);
      return { ok: false, reason: "failed" };
    }
    const attempt: Attempt = { tabId, startedAtMs: nowMs() };
    await attempts.set({ [ATTEMPT_KEY]: attempt });
    return { ok: true };
  }

  private async current(): Promise<Attempt | null> {
    await this.starting;
    return loadAttempt(this.deps.attempts, this.deps.nowMs());
  }

  /** Whether any code is awaited. */
  async waiting(): Promise<boolean> {
    return (await this.current()) !== null;
  }

  /** Whether a code is awaited from this sender. */
  async awaits(sender: chrome.runtime.MessageSender): Promise<boolean> {
    const tabId = emailPageTab(sender);
    return tabId !== null && (await this.current())?.tabId === tabId;
  }

  /** Stop waiting: another sign-in took over. */
  async cancel(): Promise<void> {
    await this.starting;
    await this.deps.attempts.remove(ATTEMPT_KEY);
  }

  /** A closed tab gives up, unless its code is already being checked: that one was sent. */
  async tabClosed(tabId: number): Promise<void> {
    if (this.delivering) return;
    if ((await this.current())?.tabId === tabId) await this.cancel();
  }

  /**
   * Check the code the page handed over and, if it is good, keep the session and stop waiting. Any
   * other answer leaves the attempt as it was, so the person can correct the code or ask for another.
   */
  async deliver(
    sender: chrome.runtime.MessageSender,
    email: unknown,
    code: unknown,
  ): Promise<EmailCodeResult> {
    if (this.delivering) return "ended";
    this.delivering = true;
    try {
      const attempt = await this.current();
      if (attempt === null || emailPageTab(sender) !== attempt.tabId)
        return "ended";
      if (typeof email !== "string" || email === "" || email.length > MAX_EMAIL)
        return "rejected";
      if (typeof code !== "string" || !CODE.test(code)) return "rejected";
      return await this.verify(attempt, email, code);
    } finally {
      this.delivering = false;
    }
  }

  private async verify(
    attempt: Attempt,
    email: string,
    code: string,
  ): Promise<EmailCodeResult> {
    const { attempts, sessions, nowMs, fetchFn, onSignedIn } = this.deps;
    const target = await this.deps.target();
    const result = await verifyEmailCode(target, email, code, fetchFn);
    if (!result.ok) {
      const { status } = result;
      warnDiagnostic("emailSignIn", { step: "verify", status });
      if (status === null || status >= 500) return "network";
      return status === 429 ? "rate_limited" : "rejected";
    }
    const session = sessionFromTokenResponse(
      result.body,
      Math.floor(nowMs() / 1000),
    );
    if (session === null) {
      warnDiagnostic("emailSignIn", { step: "session" });
      return "rejected";
    }
    // Another sign-in may have been chosen while GoTrue answered. Then this session is nobody's.
    const now = await loadAttempt(attempts, attempt.startedAtMs);
    if (now?.tabId !== attempt.tabId) {
      await revokeSession(target, session.accessToken, fetchFn);
      return "ended";
    }
    await saveSession(session, sessions);
    await attempts.remove(ATTEMPT_KEY);
    onSignedIn(session, attempt.tabId);
    return "ok";
  }
}
