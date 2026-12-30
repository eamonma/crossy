// Action popup. Signed out: one button per provider; the click requests both host
// origins (inside the gesture) and hands the flow to the service worker, because
// this popup closes when the auth window takes focus. Signed in on a supported
// page: Play in Crossy is the sole action (ingest, then open the web app's play
// intent in a new tab). On a page whose on-page pill this solver has hidden, a
// quiet footer line offers to show it again, in either auth state.
// Every word comes from the copy catalog (@crossy/copy/extension). A failure arrives as a
// code (an extraction, a sign-in, the API's named rejection; PROTOCOL.md section 12) and
// reads one catalog line for it (popup-lines.ts, rejection.ts), never the server's prose.

import * as Copy from "@crossy/copy/extension";
import { postPuzzle } from "./api";
import type { AlignmentState } from "./auth/alignment";
import { alignmentState } from "./auth/alignment";
import { emailAttemptWaiting } from "./auth/email";
import type { SignInMethod } from "./auth/flow";
import type {
  SignInReply,
  SilentSignInReply,
  TokenReply,
} from "./auth/messages";
import {
  AUTH_EMAIL_START,
  AUTH_SIGN_IN,
  AUTH_SIGN_OUT,
  AUTH_SILENT_SIGN_IN,
  AUTH_TOKEN,
} from "./auth/messages";
import {
  chromeLocalArea,
  chromeSessionArea,
  loadSession,
  loadWebIdentity,
  SESSION_KEY,
} from "./auth/store";
import { silentSignInThenRender } from "./popup-silent";
import { buildEnvelope } from "./envelope";
import { namedPictures, withPictures } from "./pictures";
import { requestExtraction } from "./messaging";
import type { ExtractResponse } from "./messaging";
import { applyPageText, popupText } from "./page-text";
import {
  loadPillDisabled,
  pillReSummonSite,
  setPillDisabled,
} from "./pill/toggle";
import type { PillSite } from "./pill/toggle";
import {
  extractFailureLine,
  identityLine,
  signInFailureLine,
} from "./popup-lines";
import { rejectionSentence } from "./rejection";
import {
  hasPuzzleSitePermissions,
  loadBases,
  pictureOrigins,
  requestIngestPermissions,
  requestOriginPermissions,
  requestPuzzleSitePermissions,
  selectPlayUrl,
  signInOrigins,
} from "./settings";
import type { Bases } from "./settings";

// Resolved once at init so click handlers never await before their permission
// request (Firefox drops the gesture after any await; settings.ts).
let bases: Bases;

const identityEl = document.getElementById("identity") as HTMLParagraphElement;
const statusEl = document.getElementById("status") as HTMLParagraphElement;
const actionsEl = document.getElementById("actions") as HTMLDivElement;
const resultEl = document.getElementById("result") as HTMLParagraphElement;
const pillNoteEl = document.getElementById("pill-note") as HTMLParagraphElement;
const siteAccessEl = document.getElementById(
  "site-access",
) as HTMLParagraphElement;
const alignNoteEl = document.getElementById(
  "align-note",
) as HTMLParagraphElement;

const popup = Copy.browserExtension.popup;

applyPageText(document, Copy.common.appName, popupText());

interface Way {
  readonly method: SignInMethod;
  readonly tone: "primary" | "quiet";
}
/** Two in front and two behind "Continue another way", as on the website (root DESIGN.md D30). */
const FIRST_WAYS: readonly Way[] = [
  { method: "discord", tone: "primary" },
  { method: "apple", tone: "quiet" },
];
const OTHER_WAYS: readonly Way[] = [
  { method: "hisbaan", tone: "quiet" },
  { method: "email", tone: "quiet" },
];

// The silent attempt is time-boxed in the popup too, so a hung worker request still
// drops to the provider buttons promptly rather than sitting on the checking state.
const SILENT_TIMEOUT_MS = 4000;

function showResult(text: string, isError: boolean): void {
  resultEl.classList.toggle("error", isError);
  resultEl.textContent = text;
}

/** The quiet transient state while a silent sign-in runs: status text, no buttons. */
function renderChecking(): void {
  identityEl.textContent = "";
  statusEl.textContent = popup.signIn.checking;
  showResult("", false);
  alignNoteEl.replaceChildren();
  actionsEl.replaceChildren();
}

async function extractFromActiveTab(): Promise<ExtractResponse | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  const tabId = tab.id;
  return requestExtraction((message, options) =>
    options === undefined
      ? chrome.tabs.sendMessage(tabId, message)
      : chrome.tabs.sendMessage(tabId, message, options),
  );
}

// The interactive sign-in gesture, shared by the provider buttons, the "continue as
// <name>" connect button, and the mismatch "switch" button. It requests both origins
// synchronously (Firefox drops the gesture after any await; settings.ts), optionally
// signs the current session out first (the account switch), then hands the flow to the
// worker. The popup closes when the auth window takes focus, so on that path the
// reopened popup reads the stored session; where it survives, init runs here.
function startSignIn(method: SignInMethod, signOutFirst: boolean): void {
  void (async () => {
    const granted = await requestOriginPermissions(
      signInOrigins(method, bases),
    );
    if (!granted) {
      statusEl.textContent = popup.signIn.needsAccess;
      return;
    }
    if (signOutFirst) {
      await chrome.runtime.sendMessage({ type: AUTH_SIGN_OUT });
    }
    if (method === "email") {
      // Answered once the tab is open. The session lands later, through storage.onChanged.
      statusEl.textContent = popup.signIn.finishInTab;
      const opened = (await chrome.runtime.sendMessage({
        type: AUTH_EMAIL_START,
      })) as SignInReply;
      if (!opened.ok) statusEl.textContent = signInFailureLine(opened.reason);
      return;
    }
    statusEl.textContent = popup.signIn.finishInWindow;
    const reply = (await chrome.runtime.sendMessage({
      type: AUTH_SIGN_IN,
      provider: method,
    })) as SignInReply;
    if (reply.ok) {
      void init();
    } else {
      statusEl.textContent = signInFailureLine(reply.reason);
    }
  })();
}

function signInButton(
  label: string,
  tone: string,
  method: SignInMethod,
  signOutFirst = false,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.className = tone;
  button.textContent = label;
  // The click stays a gesture: startSignIn's first await is the permission request.
  button.addEventListener("click", () => startSignIn(method, signOutFirst));
  return button;
}

function wayButtons(ways: readonly Way[]): HTMLButtonElement[] {
  return ways.map(({ method, tone }) =>
    signInButton(
      Copy.arrival.welcome.continueWith({ provider: method }),
      tone,
      method,
    ),
  );
}

function quietLink(label: string, onClick: () => void): HTMLButtonElement {
  const link = document.createElement("button");
  link.className = "linklike";
  link.textContent = label;
  link.addEventListener("click", onClick);
  return link;
}

function renderSignedOut(line: string = popup.signIn.prompt): void {
  identityEl.textContent = "";
  statusEl.textContent = line;
  showResult("", false);
  alignNoteEl.replaceChildren();
  actionsEl.replaceChildren(
    ...wayButtons(FIRST_WAYS),
    quietLink(Copy.arrival.welcome.anotherWay, renderOtherWays),
  );
}

/** The other two ways in, in place of the first two, with a way back. */
function renderOtherWays(): void {
  statusEl.textContent = Copy.arrival.welcome.anotherWayHint;
  const ways = wayButtons(OTHER_WAYS);
  actionsEl.replaceChildren(
    ...ways,
    quietLink(Copy.arrival.email.back, () => renderSignedOut()),
  );
  // The link that was pressed is gone, and the focus with it.
  ways[0]?.focus();
}

// Signed out, but crossy.party is signed in: offer a one-click "continue as <name>"
// at the web account's provider (so the extension lands the SAME account), with a
// quiet path back to the full provider list.
function renderConnect(
  state: Extract<AlignmentState, { kind: "connect" }>,
): void {
  identityEl.textContent = "";
  statusEl.textContent = popup.connect.webAccount({ name: state.name });
  showResult("", false);
  alignNoteEl.replaceChildren();
  const cont = signInButton(
    popup.connect.continueAs({ name: state.name }),
    "primary",
    state.provider,
  );
  const other = quietLink(popup.connect.otherAccount, () => renderSignedOut());
  actionsEl.replaceChildren(cont, other);
}

// Signed in as a DIFFERENT account than crossy.party: warn (non-blocking; ingest still
// works) and offer a one-click switch to the web account. Empty in every aligned state.
function renderAlignNote(state: AlignmentState): void {
  if (state.kind !== "mismatch") {
    alignNoteEl.replaceChildren();
    return;
  }
  alignNoteEl.className = "align-warn";
  const warn = document.createElement("span");
  warn.textContent = popup.mismatch.warning({ name: state.name });
  const swtch = signInButton(
    popup.mismatch.switchAccount({ name: state.name }),
    "linklike",
    state.provider,
    true,
  );
  alignNoteEl.replaceChildren(warn, swtch);
}

type IngestRun =
  | { readonly ok: true; readonly puzzleId: string }
  | {
      readonly ok: false;
      readonly sessionEnded: boolean;
      readonly line: string;
    };

// Callers reach this synchronously from their click handler, so the permission
// request inside stays the gesture's first await (Firefox law; settings.ts). It is
// a silent fallback: sign-in already asked for this origin, and request resolves
// without prompting when it is granted.
async function ingest(
  extraction: ExtractResponse & { ok: true },
): Promise<IngestRun> {
  const envelope = buildEnvelope(extraction.format, extraction.document);
  const granted = await requestIngestPermissions(
    bases.apiBaseUrl,
    pictureOrigins(namedPictures(envelope)),
  );
  if (!granted) {
    return {
      ok: false,
      sessionEnded: false,
      line: popup.ingest.needsAccess,
    };
  }
  const token = (await chrome.runtime.sendMessage({
    type: AUTH_TOKEN,
  })) as TokenReply;
  if (!token.ok) {
    if (token.reason === "signed_out") {
      return { ok: false, sessionEnded: true, line: "" };
    }
    return {
      ok: false,
      sessionEnded: false,
      line: Copy.common.errors.network,
    };
  }
  let outcome;
  try {
    outcome = await postPuzzle(
      bases.apiBaseUrl,
      token.accessToken,
      await withPictures(envelope),
    );
  } catch {
    return {
      ok: false,
      sessionEnded: false,
      line: Copy.common.errors.network,
    };
  }
  if (outcome.ok) return { ok: true, puzzleId: outcome.puzzleId };
  // The named rejection's code, worded by the catalog (PROTOCOL.md section 12).
  return {
    ok: false,
    sessionEnded: false,
    line: rejectionSentence(outcome.code),
  };
}

function renderIngest(extraction: ExtractResponse & { ok: true }): void {
  statusEl.textContent = popup.found;
  const play = document.createElement("button");
  play.className = "primary";
  play.textContent = Copy.pill.play;
  const setBusy = (busy: boolean): void => {
    play.disabled = busy;
  };
  const fail = (run: IngestRun & { ok: false }): void => {
    if (run.sessionEnded) {
      renderSignedOut();
      statusEl.textContent = Copy.common.errors.unauthorized;
      return;
    }
    showResult(run.line, true);
    setBusy(false);
  };

  play.addEventListener("click", () => {
    setBusy(true);
    showResult(Copy.pill.opening, false);
    void (async () => {
      // No await before ingest: its permission request opens the gesture.
      const run = await ingest(extraction);
      if (!run.ok) {
        fail(run);
        return;
      }
      // Deep-link the app on iOS (the extension lives inside it), web intent elsewhere;
      // the same selection the pill uses, so the two surfaces never diverge (settings.ts).
      await chrome.tabs.create({
        url: selectPlayUrl(navigator.userAgent)(run.puzzleId),
      });
      window.close();
    })();
  });

  actionsEl.replaceChildren(play);
}

async function renderSignedIn(who: {
  displayName: string;
  email: string | null;
}): Promise<void> {
  const signOut = document.createElement("button");
  signOut.className = "linklike";
  signOut.textContent = Copy.common.signOut;
  signOut.addEventListener("click", () => {
    signOut.disabled = true;
    void (async () => {
      await chrome.runtime.sendMessage({ type: AUTH_SIGN_OUT });
      renderSignedOut();
    })();
  });
  const name = document.createElement("span");
  name.textContent = identityLine(who.displayName, who.email);
  identityEl.replaceChildren(name, signOut);

  const extraction = await extractFromActiveTab();
  if (extraction === null) {
    statusEl.textContent = popup.unsupported;
    actionsEl.replaceChildren();
    return;
  }
  if (!extraction.ok) {
    statusEl.textContent = extractFailureLine(extraction.reason);
    actionsEl.replaceChildren();
    return;
  }
  renderIngest(extraction);
}

// Set while a silent attempt runs so the storage.onChanged listener does not re-enter
// init and double-render underneath it; the silent flow calls init itself on success.
let silentInFlight = false;

async function activeTabUrl(): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.url ?? null;
}

// The re-summon line: on a pill site whose on-page button this solver has hidden,
// offer to show it. About page UI, not auth, so it runs in either state. Nothing
// renders off a pill site or where the pill is already showing (pillReSummonSite).
async function renderPillNote(): Promise<void> {
  const url = await activeTabUrl();
  const site =
    url === null ? null : pillReSummonSite(url, await loadPillDisabled());
  if (site === null) {
    pillNoteEl.replaceChildren();
    return;
  }
  const text = document.createElement("span");
  text.textContent = popup.pillHidden.status;
  const show = document.createElement("button");
  show.className = "linklike";
  show.textContent = popup.pillHidden.show;
  show.addEventListener("click", () => {
    show.disabled = true;
    void showAgain(site);
  });
  pillNoteEl.replaceChildren(text, show);
}

async function showAgain(site: PillSite): Promise<void> {
  await setPillDisabled(site, false);
  // The pill mounts at page load, so a reload is the honest instruction.
  pillNoteEl.replaceChildren(popup.pillHidden.shown);
}

// The site-access offer: whenever host access to the crossword sites is not yet held, one
// tap grants every crossword origin (PUZZLE_SITE_ORIGINS) so the extractor can inject.
// Self-hiding, so it needs no browser sniff: a user who already granted access (including a
// broad "every website" grant) never sees it, and Safari, which withholds access until
// asked, does. Page-capability UI, not auth, so it runs on every init in either state (the
// renderPillNote precedent).
async function renderSiteAccess(): Promise<void> {
  let held: boolean;
  try {
    held = await hasPuzzleSitePermissions();
  } catch {
    // A browser that rejects the contains query still deserves the offer.
    held = false;
  }
  if (held) {
    siteAccessEl.replaceChildren();
    return;
  }
  const text = document.createElement("span");
  text.textContent = popup.siteAccess.prompt;
  const turnOn = document.createElement("button");
  turnOn.className = "linklike";
  turnOn.textContent = popup.siteAccess.turnOn;
  turnOn.addEventListener("click", () => {
    turnOn.disabled = true;
    void (async () => {
      // No await before the request: it opens the gesture (Firefox law; settings.ts).
      const granted = await requestPuzzleSitePermissions();
      if (granted) {
        // Declared content scripts mount at page load, so an already-open puzzle page
        // needs a reload before the extractor is there; that is the honest instruction.
        siteAccessEl.replaceChildren(popup.siteAccess.granted);
        return;
      }
      // Denied or dismissed: keep the offer, retryable, with a nudge toward the grant.
      text.textContent = popup.siteAccess.declined;
      turnOn.disabled = false;
    })();
  });
  siteAccessEl.replaceChildren(text, turnOn);
}

async function init(): Promise<void> {
  bases = await loadBases(__CROSSY_DEV__);
  // The pill note and the site-access offer are page-capability UI, not auth, so they
  // render on every init in either state, outside the silent flow's control path below.
  await renderPillNote();
  await renderSiteAccess();
  const area = chromeLocalArea();
  const session = await loadSession(area);
  const state = alignmentState(session, await loadWebIdentity(area));
  if (session !== null) {
    await renderSignedIn({
      displayName: session.displayName,
      email: session.email,
    });
    // Warn (non-blocking) when this account differs from the crossy.party account.
    renderAlignNote(state);
    return;
  }
  // A code is awaited in a tab: say so. The buttons stay, and the same one brings the tab back.
  if (await emailAttemptWaiting(chromeSessionArea(), Date.now())) {
    renderSignedOut(popup.signIn.finishInTab);
    return;
  }
  // Signed out: try a silent sign-in (steered at the web account) before committing to
  // any buttons. On success the worker persists a session and onSignedIn re-runs init
  // into signed-in; on failure or timeout, offer "continue as <name>" when the web app
  // is signed in, otherwise the plain provider buttons.
  silentInFlight = true;
  await silentSignInThenRender({
    requestSilent: () =>
      chrome.runtime.sendMessage({
        type: AUTH_SILENT_SIGN_IN,
      }) as Promise<SilentSignInReply>,
    showChecking: renderChecking,
    onSignedIn: () => {
      silentInFlight = false;
      void init();
    },
    onSignedOut: () => {
      silentInFlight = false;
      if (state.kind === "connect") renderConnect(state);
      else renderSignedOut();
    },
    timeoutMs: SILENT_TIMEOUT_MS,
  });
}

// Re-render if the session lands or leaves while the popup is open (sign-in
// completing on platforms that keep the popup alive, sign-out elsewhere). While a
// silent attempt runs, the session it persists is the attempt's own business: it
// calls init itself on success, so skip re-entry here to avoid a double render.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (silentInFlight) return;
  if (areaName === "local" && SESSION_KEY in changes) void init();
});

void init();
