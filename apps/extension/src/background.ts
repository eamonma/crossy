// The auth service worker: runs the OAuth flow (the popup closes when the auth
// window takes focus, so launchWebAuthFlow cannot live there), owns every refresh
// (single-flight, so rotation never races between contexts), and keeps the session
// fresh across MV3 teardowns with chrome.alarms plus an on-demand check when the
// popup asks for a token. It also answers the inline pill's play request (D22):
// token, POST, new tab, all things a content script cannot do itself.

import { postPuzzle } from "./api";
import { runPkceAttempt } from "./auth/attempt";
import type { AuthCallbackRequest } from "./auth/callback";
import { AUTH_CALLBACK, PendingCaptures } from "./auth/callback";
import { EmailSignIn } from "./auth/email";
import type { Provider } from "./auth/flow";
import type { AuthTarget } from "./auth/gotrue";
import { revokeSession } from "./auth/gotrue";
import type { AuthLauncher } from "./auth/launcher";
import { identityLauncher, tabRedirectLauncher } from "./auth/launcher";
import type {
  SignInReply,
  SilentSignInReply,
  TokenReply,
  WebIdentity,
  WebSignalRequest,
} from "./auth/messages";
import {
  AUTH_EMAIL_CODE,
  AUTH_EMAIL_START,
  AUTH_EMAIL_STATE,
  AUTH_SIGN_IN,
  AUTH_SIGN_OUT,
  AUTH_SILENT_SIGN_IN,
  AUTH_TOKEN,
  AUTH_WEB_SIGNAL,
} from "./auth/messages";
import type { RefreshOutcome } from "./auth/refresh";
import { refreshStoredSession } from "./auth/refresh";
import { needsRefresh, refreshAlarmWhenMs } from "./auth/session";
import { SilentSignIn, silentProviderFor } from "./auth/silent";
import {
  chromeLocalArea,
  chromeSessionArea,
  clearSession,
  loadSession,
  loadWebIdentity,
  saveWebIdentity,
} from "./auth/store";
import { warnDiagnostic } from "./diagnostic";
import { buildEnvelope } from "./envelope";
import { withPictures } from "./pictures";
import { PILL_ASK, PILL_REPORT, PLAY_REQUEST } from "./pill/messages";
import type { PlayReply, PlayRequest } from "./pill/messages";
import { handlePlayRequest } from "./pill/play-handler";
import { relayPill } from "./pill/relay";
import {
  AUTH_CALLBACK_URL,
  loadBases,
  mayAskForPictures,
  selectPlayUrl,
} from "./settings";

// Firefox exposes the promise-based API on `browser`; Chrome promisifies `chrome`
// itself in MV3. One shim, no polyfill dependency.
declare const browser: typeof chrome | undefined;
const ext = typeof browser === "undefined" ? chrome : browser;

const REFRESH_ALARM = "crossy/auth/refresh";
/** The dev-auth storage key from before this design; cleared on update. */
const LEGACY_SETTINGS_KEY = "settings";

const area = chromeLocalArea();

// The redirect capture differs by browser: Chrome and Firefox have identity, Safari does
// not, so Safari opens a tab to the hosted callback and awaits its report (auth/launcher.ts,
// auth/callback.ts). Everything downstream of the capture is byte-identical, so the
// extension keeps its own independent, rotating session on every browser. Chosen once at
// worker start; capability does not change at runtime.
const AUTH_TAB_TIMEOUT_MS = 5 * 60_000;
const pending = new PendingCaptures();

function selectLauncher(): AuthLauncher {
  const identity = (ext as typeof chrome).identity as
    typeof chrome.identity | undefined;
  if (
    identity !== undefined &&
    typeof identity.launchWebAuthFlow === "function" &&
    typeof identity.getRedirectURL === "function"
  ) {
    return identityLauncher(identity);
  }
  // Safari: no identity API. Mint the extension's own session via a hosted-callback tab.
  return tabRedirectLauncher({
    redirectUri: AUTH_CALLBACK_URL,
    pending,
    createTab: async (url) => (await ext.tabs.create({ url })).id,
    removeTab: async (tabId) => {
      try {
        await ext.tabs.remove(tabId);
      } catch {
        // The tab is already gone (closed, or navigated away); nothing to close.
      }
    },
    timeoutMs: AUTH_TAB_TIMEOUT_MS,
    startTimer: (ms, onFire) => {
      const handle = setTimeout(onFire, ms);
      return () => clearTimeout(handle);
    },
  });
}

const launcher = selectLauncher();

function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

async function authTarget(): Promise<AuthTarget> {
  const bases = await loadBases(__CROSSY_DEV__);
  return {
    authBaseUrl: bases.authBaseUrl,
    publishableKey: bases.publishableKey,
  };
}

function armAlarm(expiresAt: number): void {
  void ext.alarms.create(REFRESH_ALARM, {
    when: refreshAlarmWhenMs(expiresAt, nowSec()),
  });
}

// One refresh at a time per worker instance; every caller shares the outcome.
let inflightRefresh: Promise<RefreshOutcome> | null = null;

function singleFlightRefresh(): Promise<RefreshOutcome> {
  inflightRefresh ??= (async () => {
    try {
      return await refreshStoredSession({ target: await authTarget(), area });
    } finally {
      inflightRefresh = null;
    }
  })();
  return inflightRefresh;
}

async function runScheduledRefresh(): Promise<void> {
  const outcome = await singleFlightRefresh();
  if (outcome.ok) {
    armAlarm(outcome.session.expiresAt);
    return;
  }
  if (outcome.failure === "retry") {
    // Transient: keep the session, try again shortly. Never sign out on these.
    void ext.alarms.create(REFRESH_ALARM, { delayInMinutes: 1 });
  }
  // "signed_out" cleared storage in refreshStoredSession; "no_session" needs nothing.
}

function randomBytes(out: Uint8Array): void {
  crypto.getRandomValues(out);
}

// True while an interactive sign-in is mid-flight, so a concurrent silent attempt
// stands down: two OAuth flows racing to persist a session would clobber each other.
let interactiveInFlight = false;

// The email attempt (auth/email.ts): a tab on the hosted page, and the code it hands over.
/** Long enough to read that it worked; the page says the tab may be closed, should this not do it. */
const EMAIL_TAB_LINGER_MS = 1200;
/** Shorter than the page waits for its answer (apps/web extensionEmail/bridge.ts). */
const EMAIL_VERIFY_TIMEOUT_MS = 20_000;

const email = new EmailSignIn({
  attempts: chromeSessionArea(),
  sessions: area,
  target: authTarget,
  openTab: async (url) => (await ext.tabs.create({ url })).id,
  showTab: async (tabId, url) => {
    try {
      const tab = await ext.tabs.update(tabId, { active: true, url });
      if (tab === undefined) return false;
      // Its window may be behind. iPhone Safari has no windows to raise.
      await ext.windows?.update(tab.windowId, { focused: true });
      return true;
    } catch {
      return false;
    }
  },
  nowMs: () => Date.now(),
  fetchFn: (input, init) =>
    fetch(input, {
      ...init,
      signal: AbortSignal.timeout(EMAIL_VERIFY_TIMEOUT_MS),
    }),
  onSignedIn: (session, tabId) => {
    armAlarm(session.expiresAt);
    setTimeout(() => {
      // Already closed by hand: nothing to do.
      ext.tabs.remove(tabId).catch(() => undefined);
    }, EMAIL_TAB_LINGER_MS);
  },
});

async function signIn(provider: Provider): Promise<SignInReply> {
  interactiveInFlight = true;
  try {
    // The person chose another way: a code typed later must not replace what this one signs in.
    await email.cancel();
    const result = await runPkceAttempt(provider, {
      target: await authTarget(),
      area,
      redirectUri: launcher.redirectUri,
      launch: (url) => launcher.capture(url, true),
      randomBytes,
      nowSec,
    });
    if (!result.ok) {
      // The popup words the code; the worker's console keeps what failed (diagnostic.ts).
      warnDiagnostic("signIn", { reason: result.reason, ...result.detail });
      return { ok: false, reason: result.reason };
    }
    armAlarm(result.session.expiresAt);
    return { ok: true };
  } finally {
    interactiveInFlight = false;
  }
}

/**
 * Sign in with no UI by running the normal PKCE flow with interactive:false, which
 * completes only when the provider (Discord) still has a live browser session. The
 * extension is signed OUT when this runs, so a failure has no session to lose: it
 * NEVER signs anything out and NEVER surfaces an error. It just resolves failed. This
 * is deliberately unlike the interactive flow's definitive-versus-transient handling,
 * which exists to decide when to drop an existing session.
 *
 * Single-flight and the stand-down guards (never while interactive is in flight, never
 * while already signed in) live in SilentSignIn; the attempt itself is here.
 */
const silent = new SilentSignIn({
  interactiveInFlight: async () =>
    interactiveInFlight || (await email.waiting()),
  alreadySignedIn: async () => (await loadSession(area)) !== null,
  attempt: async () => {
    const provider = silentProviderFor(await loadWebIdentity(area));
    if (provider === null) return { ok: false };
    const result = await runPkceAttempt(provider, {
      target: await authTarget(),
      area,
      redirectUri: launcher.redirectUri,
      launch: (url) => launcher.capture(url, false),
      randomBytes,
      nowSec,
    });
    if (!result.ok) return { ok: false };
    armAlarm(result.session.expiresAt);
    return { ok: true };
  },
});

/**
 * The crossy.party content script's web-account report. Stash it (so the popup can
 * offer "continue as <name>" or warn on a mismatch), then, when an account is present,
 * drive a steered silent attempt. The attempt stands down when the extension is already
 * signed in or an interactive flow is running; on Firefox interactive:false throws and
 * it quietly fails, leaving the popup to offer the one-click connect.
 */
async function handleWebSignal(
  identity: WebIdentity | null,
): Promise<SilentSignInReply> {
  await saveWebIdentity(identity, area);
  if (identity === null) return { ok: false };
  return silent.run();
}

async function signOut(): Promise<void> {
  const session = await loadSession(area);
  if (session !== null) {
    // Best-effort revocation; local state clears regardless.
    await revokeSession(await authTarget(), session.accessToken);
  }
  await clearSession(area);
  await ext.alarms.clear(REFRESH_ALARM);
}

async function freshAccessToken(): Promise<TokenReply> {
  const session = await loadSession(area);
  if (session === null) return { ok: false, reason: "signed_out" };
  if (!needsRefresh(session.expiresAt, nowSec())) {
    return { ok: true, accessToken: session.accessToken };
  }
  const outcome = await singleFlightRefresh();
  if (outcome.ok) {
    armAlarm(outcome.session.expiresAt);
    return { ok: true, accessToken: outcome.session.accessToken };
  }
  return {
    ok: false,
    reason: outcome.failure === "retry" ? "network" : "signed_out",
  };
}

// iOS Safari ships this extension inside the Crossy app, so "Play in Crossy" deep-links the
// app (crossy://) instead of opening crossy.party; every other browser has no app and keeps
// the web intent (settings.ts selectPlayUrl, shared with the popup). A tab the worker opens
// never fires a Universal Link, so the custom scheme is the reliable hand-off, and the app
// is guaranteed installed because it hosts this extension.
const playUrl = selectPlayUrl(navigator.userAgent);

// The pill's play click, end to end (src/pill/play-handler.ts holds the decision
// tree). No permission request here: the worker has no user gesture, so a missing
// API-origin grant defers the solver to the popup instead.
async function playFromPill(request: PlayRequest): Promise<PlayReply> {
  const bases = await loadBases(__CROSSY_DEV__);
  return handlePlayRequest(buildEnvelope(request.format, request.document), {
    apiBaseUrl: bases.apiBaseUrl,
    containsOrigins: (origins) =>
      ext.permissions.contains({ origins: [...origins] }),
    freshAccessToken,
    withPictures,
    mayAskFor: mayAskForPictures,
    postPuzzle,
    playUrl,
    openTab: async (url) => {
      await ext.tabs.create({ url });
    },
  });
}

ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = (message as { type?: unknown } | null)?.type;
  if (type === AUTH_CALLBACK) {
    // The Safari callback page reporting the redirect it landed on. Route it to the tab's
    // waiter; the launcher resolves the capture and runPkceAttempt runs the exchange.
    const tabId = sender.tab?.id;
    if (tabId !== undefined) {
      pending.deliver(tabId, (message as AuthCallbackRequest).url);
    }
    sendResponse({ ok: true });
    return false;
  }
  if (type === PLAY_REQUEST) {
    void playFromPill(message as PlayRequest).then(sendResponse);
    return true;
  }
  if (type === PILL_REPORT || type === PILL_ASK) {
    void relayPill(message, sender, ext.runtime.id, {
      toFrame: (tabId, frameId, sent) =>
        ext.tabs.sendMessage(tabId, sent, { frameId }),
    }).then(sendResponse);
    return true;
  }
  if (type === AUTH_SIGN_IN) {
    const { provider } = message as { provider: Provider };
    void signIn(provider).then(sendResponse);
    return true;
  }
  if (type === AUTH_EMAIL_START) {
    void email.start().then(sendResponse);
    return true;
  }
  if (type === AUTH_EMAIL_STATE) {
    void email.awaits(sender).then(sendResponse);
    return true;
  }
  if (type === AUTH_EMAIL_CODE) {
    const handed = message as { email?: unknown; code?: unknown };
    void email.deliver(sender, handed.email, handed.code).then(sendResponse);
    return true;
  }
  if (type === AUTH_SILENT_SIGN_IN) {
    void silent.run().then(sendResponse);
    return true;
  }
  if (type === AUTH_WEB_SIGNAL) {
    void handleWebSignal((message as WebSignalRequest).identity).then(
      sendResponse,
    );
    return true;
  }
  if (type === AUTH_SIGN_OUT) {
    void signOut().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (type === AUTH_TOKEN) {
    void freshAccessToken().then(sendResponse);
    return true;
  }
  return false;
});

ext.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== REFRESH_ALARM) return;
  void runScheduledRefresh();
});

// A user who closes the Safari auth tab before it redirects cancels the capture: resolve
// the waiter undefined so the sign-in settles as a cancel instead of hanging to timeout.
// Any other tab has no capture pending, so this is a no-op there.
ext.tabs.onRemoved.addListener((tabId) => {
  pending.cancel(tabId);
  void email.tabClosed(tabId);
});

async function rearm(): Promise<void> {
  const session = await loadSession(area);
  if (session === null) return;
  if (needsRefresh(session.expiresAt, nowSec())) {
    await runScheduledRefresh();
  } else {
    armAlarm(session.expiresAt);
  }
}

ext.runtime.onStartup.addListener(() => void rearm());
ext.runtime.onInstalled.addListener(() => {
  // The paste-token dev surface is gone; drop its stored credential.
  void chrome.storage.local.remove(LEGACY_SETTINGS_KEY);
  void rearm();
});
