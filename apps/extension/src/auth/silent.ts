// The silent sign-in single-flight and its stand-down guards, factored out of the
// worker so the concurrency rules are testable without a chrome-stubbed background.
// The worker owns a SilentSignIn and calls run(); it also reports whether an
// interactive sign-in is in flight, and supplies the attempt itself. The rules:
//
//   - never run two silent attempts at once (single-flight; a second run() shares
//     the first's promise),
//   - never run while an interactive sign-in is in flight (it would race to persist),
//   - never run while already signed in (there is a session; nothing to attempt).
//
// A stood-down or failed run resolves { ok: false }. It NEVER signs out and NEVER
// throws: the extension was signed out before the attempt, so a failure loses nothing.

import type { Provider } from "./flow";
import type { SilentSignInReply, WebIdentity } from "./messages";

/**
 * Which provider a silent attempt tries: the web account's own, so a success lands the same account.
 * With no web account, Discord, which keeps a live browser session across visits where Apple rarely
 * does. Null when the web account signed in by email: there is no code without the person, and
 * another provider would sign in to a different account.
 */
export function silentProviderFor(web: WebIdentity | null): Provider | null {
  if (web === null) return "discord";
  return web.provider === "email" ? null : web.provider;
}

export interface SilentDeps {
  /** True while a sign-in the person asked for is under way: a window, or an email code awaited. */
  readonly interactiveInFlight: () => boolean | Promise<boolean>;
  /** True when a session is already stored (loadSession(area) !== null). */
  readonly alreadySignedIn: () => Promise<boolean>;
  /**
   * Run one interactive:false PKCE attempt and, on success, arm the alarm. Resolves
   * ok on a persisted session, failed otherwise. This is where runPkceAttempt lives.
   */
  readonly attempt: () => Promise<SilentSignInReply>;
}

/** Holds the in-flight silent attempt so concurrent callers share one flow. */
export class SilentSignIn {
  private inflight: Promise<SilentSignInReply> | null = null;

  constructor(private readonly deps: SilentDeps) {}

  run(): Promise<SilentSignInReply> {
    this.inflight ??= this.once().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async once(): Promise<SilentSignInReply> {
    try {
      if (await this.deps.interactiveInFlight()) return { ok: false };
      if (await this.deps.alreadySignedIn()) return { ok: false };
      return await this.deps.attempt();
    } catch {
      // Belt and suspenders: any unexpected throw is still a silent non-event.
      return { ok: false };
    }
  }
}
