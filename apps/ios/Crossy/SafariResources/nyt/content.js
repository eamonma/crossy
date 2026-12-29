"use strict";
(() => {
  // src/diagnostic.ts
  var PREFIX = "[Crossy]";
  var MAX_VALUE = 160;
  var SECRET_NAME = /token|authorization|cookie|email|password|secret|apikey/i;
  var URL_TEXT = /\bhttps?:\/\/[^\s"'<>]+/gi;
  var BEARER = /\bbearer\s+\S+/gi;
  var JWT = /\beyJ[\w-]*\.[\w-]*\.[\w-]*/g;
  var EMAIL = /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]+/g;
  var OPAQUE = /[A-Za-z0-9_\-+/=]{32,}/g;
  function originAndPath(url) {
    try {
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return "[url]";
    }
  }
  function scrub(value) {
    const clean = value.replace(URL_TEXT, originAndPath).replace(BEARER, "[redacted]").replace(JWT, "[redacted]").replace(EMAIL, "[email]").replace(OPAQUE, "[redacted]");
    return clean.length > MAX_VALUE ? `${clean.slice(0, MAX_VALUE)}\u2026` : clean;
  }
  function formatDiagnostic(where, detail) {
    const parts = Object.entries(detail).filter(
      ([name, value]) => value !== void 0 && value !== null && value !== "" && !SECRET_NAME.test(name)
    ).map(
      ([name, value]) => `${name}=${typeof value === "number" ? value : scrub(String(value))}`
    );
    return [`${PREFIX} ${where}:`, ...parts].join(" ");
  }
  function warnDiagnostic(where, detail) {
    console.warn(formatDiagnostic(where, detail));
  }

  // src/messaging.ts
  var EXTRACT_REQUEST = "crossy/extract";
  function respondWith(format, result) {
    if (result.ok) return { ok: true, format, document: result.document };
    warnDiagnostic(`${format}.extract`, {
      reason: result.reason,
      detail: result.detail,
      status: result.status
    });
    return { ok: false, reason: result.reason };
  }

  // ../../packages/copy/generated/extension.ts
  var plural = /* @__PURE__ */ new Intl.PluralRules("en");
  var integer = /* @__PURE__ */ new Intl.NumberFormat("en");
  var common = {
    appName: "Crossy",
    signOut: "Sign out",
    errors: {
      network: "Couldn't reach Crossy. Check your connection and try again.",
      unauthorized: "Your sign-in expired. Sign in again.",
      fullAccountRequired: "This needs a signed-in account.",
      unknown: "Something went wrong. Try again."
    },
    someone: "Someone"
  };
  var create = {
    error: {
      invalidPuzzle: "Crossy couldn't read a crossword from the page.",
      unsolvableSquare: "The puzzle has a square no letter can fill, so the puzzle can't be solved in Crossy.",
      rebusTooLong: (args) => {
        switch (plural.select(args.max)) {
          case "one":
            return "One answer is longer than Crossy supports. The cap is " + integer.format(args.max) + " character per square.";
          default:
            return "One answer is longer than Crossy supports. The cap is " + integer.format(args.max) + " characters per square.";
        }
      },
      oversizeGrid: (args) => "The grid is bigger than " + integer.format(args.size) + " by " + integer.format(args.size) + ", the largest size Crossy supports.",
      ambiguousSolution: "The puzzle has more than one answer for a square, which Crossy doesn't support yet.",
      degenerateGrid: "The grid has no squares to fill.",
      diagramless: "The puzzle is diagramless, which Crossy doesn't support yet.",
      solutionMissing: "The crossword's answers aren't published yet, so Crossy can't add the crossword.",
      unknownFormat: "Crossy can't read crosswords from the site yet."
    }
  };
  var pill = {
    play: "Play in Crossy",
    opening: "Opening Crossy\u2026",
    retry: "Couldn't reach Crossy. Try again.",
    finishInPopup: "Open Crossy to finish",
    refused: "Can't open this puzzle",
    hide: "Hide on this site"
  };

  // src/rejection.ts
  var MAX_REBUS_LENGTH = 10;
  var MAX_DIMENSION = 25;
  function rejectionSentence(code) {
    const error = create.error;
    switch (code) {
      case "UNAUTHORIZED":
        return common.errors.unauthorized;
      case "FULL_ACCOUNT_REQUIRED":
        return common.errors.fullAccountRequired;
      case "VALIDATION":
        return error.invalidPuzzle;
      case "UNKNOWN_FORMAT":
        return error.unknownFormat;
      case "SOLUTION_MISSING":
        return error.solutionMissing;
      case "DIAGRAMLESS":
        return error.diagramless;
      case "OVERSIZE_GRID":
        return error.oversizeGrid({ size: MAX_DIMENSION });
      case "DEGENERATE_GRID":
        return error.degenerateGrid;
      case "REBUS_TOO_LONG":
        return error.rebusTooLong({ max: MAX_REBUS_LENGTH });
      case "UNSOLVABLE_CELL":
        return error.unsolvableSquare;
      case "AMBIGUOUS_SOLUTION":
        return error.ambiguousSolution;
      default:
        return common.errors.unknown;
    }
  }

  // src/pill/logic.ts
  function shouldMountPill(site, extraction, disabled) {
    return extraction.ok && disabled[site] !== true;
  }
  var REMOUNT_DEBOUNCE_MS = 250;
  var REMOUNT_WINDOW_MS = 6e4;
  var MAX_REMOUNTS_PER_WINDOW = 3;
  function shouldRemount(removalTimesMs, nowMs) {
    const recent = removalTimesMs.filter((t) => nowMs - t < REMOUNT_WINDOW_MS);
    return recent.length <= MAX_REMOUNTS_PER_WINDOW;
  }
  var IDLE_VIEW = { kind: "idle", label: pill.play };
  var OPENING_VIEW = {
    kind: "opening",
    label: pill.opening
  };
  function isClickable(view) {
    return view.kind === "idle" || view.kind === "retry";
  }
  function pillViewForReply(reply) {
    if (reply.ok) return OPENING_VIEW;
    if (reply.reason === "rejected") {
      return {
        kind: "rejected",
        label: pill.refused,
        title: rejectionSentence(reply.code)
      };
    }
    if (reply.reason === "network") {
      return { kind: "retry", label: pill.retry };
    }
    return { kind: "defer", label: pill.finishInPopup };
  }

  // src/pill/messages.ts
  var PLAY_REQUEST = "crossy/play";

  // src/pill/toggle.ts
  var PILL_DISABLED_KEY = "pillDisabled";
  var SITES = ["guardian", "nyt", "cells-words"];
  function parsePillDisabled(raw) {
    if (typeof raw !== "object" || raw === null) return {};
    const disabled = {};
    for (const site of SITES) {
      if (raw[site] === true) disabled[site] = true;
    }
    return disabled;
  }
  async function loadPillDisabled() {
    const stored = await chrome.storage.local.get(PILL_DISABLED_KEY);
    return parsePillDisabled(stored[PILL_DISABLED_KEY]);
  }
  async function setPillDisabled(site, disabled) {
    const current = await loadPillDisabled();
    const next = { ...current };
    if (disabled) next[site] = true;
    else delete next[site];
    await chrome.storage.local.set({ [PILL_DISABLED_KEY]: next });
  }

  // src/pill/mount.ts
  var IDLE_RETURN_MS = 4e3;
  var HOST_Z_INDEX = 999999;
  var PILL_STYLES = `
  .pill {
    --bg: #fdfdfc;
    --text: #21201c;
    --text-muted: #63635e;
    --text-subtle: #82827c;
    --border: #dad9d6;
    --wash: #f1f0ef;
    --gold-text: #71624b;
    --danger: #ce2c31;
    --shadow: 0 2px 12px rgba(33, 32, 28, 0.14);
    --shadow-hover: 0 4px 16px rgba(33, 32, 28, 0.2);
    display: flex;
    align-items: center;
    gap: 4px;
    max-width: 320px;
    padding: 8px 8px 8px 14px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 999px;
    box-shadow: var(--shadow);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica,
      Arial, sans-serif;
    font-size: 13px;
    line-height: 1.2;
    -webkit-font-smoothing: antialiased;
    opacity: 0;
    transform: translateY(6px);
    transition:
      opacity 180ms ease-out,
      transform 180ms ease-out,
      box-shadow 180ms ease-out;
  }
  .pill.in {
    opacity: 1;
    transform: none;
  }
  .pill:hover {
    box-shadow: var(--shadow-hover);
  }
  @media (prefers-reduced-motion: reduce) {
    .pill {
      transition: none;
    }
  }
  @media (prefers-color-scheme: dark) {
    .pill {
      --bg: #111110;
      --text: #eeeeec;
      --text-muted: #b5b3ad;
      --text-subtle: #7c7b74;
      --border: #3b3a37;
      --wash: #222221;
      --gold-text: #cbb990;
      --danger: #ff9592;
      --shadow: 0 2px 12px rgba(0, 0, 0, 0.4);
      --shadow-hover: 0 4px 16px rgba(0, 0, 0, 0.5);
    }
  }
  button {
    appearance: none;
    margin: 0;
    border: 0;
    padding: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .play {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .play:disabled {
    cursor: default;
    color: var(--text-muted);
  }
  .play:hover:not(:disabled) {
    color: var(--gold-text);
  }
  .play .mark {
    flex: none;
    display: block;
  }
  .pill.error .play,
  .pill.error .play:disabled {
    color: var(--danger);
  }
  .hide {
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    color: var(--text-subtle);
    font-size: 14px;
    line-height: 1;
  }
  .hide:hover {
    background: var(--wash);
    color: var(--text);
  }
  /* Touch devices (iOS Safari, the reason the pill ships to phones): scale the whole
     pill up. A bigger label and mark for legibility at arm's length, and the padding
     moves onto the buttons so the tap area grows with the look, clearing the 44px
     finger target (play ~48px tall, close 44px). The 16px mark inset holds: 6 pill +
     10 play. Desktop keeps the compact cursor-scale pill above. */
  @media (pointer: coarse) {
    .pill {
      gap: 4px;
      max-width: 360px;
      padding: 6px 6px 6px 16px;
      font-size: 17px;
    }
    .play {
      padding: 12px 6px;
      gap: 12px;
    }
    .play .mark {
      width: 18px;
      height: 18px;
    }
    .hide {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      font-size: 20px;
    }
  }
`;
  var MARK_SVG = `<svg class="mark" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><rect x="16" width="8" height="8" fill="currentColor"/><rect x="8" y="8" width="8" height="8" fill="currentColor"/><rect y="16" width="8" height="8" fill="currentColor"/><rect x="16" y="16" width="8" height="8" fill="#978365"/><path d="M8 0v24M16 0v24M0 8h24M0 16h24" stroke="currentColor" stroke-width="1.25" fill="none"/></svg>`;
  async function maybeMountPill(site, extract2, life) {
    const disabled = await loadPillDisabled();
    if (disabled[site] === true || life?.signal.aborted) return;
    const extraction = await extract2();
    if (!shouldMountPill(site, extraction, disabled)) return;
    if (!document.body || life?.signal.aborted) return;
    mountPill(site, extraction, life);
  }
  function mountPill(site, extraction, life) {
    const host = document.createElement("div");
    host.setAttribute(
      "style",
      `position: fixed; right: 16px; bottom: 16px; z-index: ${HOST_Z_INDEX}; margin: 0; padding: 0;`
    );
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${PILL_STYLES}</style><div class="pill"><button class="play" type="button">${MARK_SVG}<span class="label"></span></button><button class="hide" type="button">&#215;</button></div>`;
    const pill2 = root.querySelector(".pill");
    const play = root.querySelector(".play");
    const label = root.querySelector(".label");
    const hide = root.querySelector(".hide");
    hide.title = pill.hide;
    hide.setAttribute("aria-label", pill.hide);
    let inFlight = false;
    const render = (view) => {
      label.textContent = view.label;
      pill2.classList.toggle("error", view.kind === "rejected");
      play.disabled = inFlight || !isClickable(view);
      if (view.kind === "rejected") play.title = view.title;
      else play.removeAttribute("title");
    };
    play.addEventListener("click", () => {
      if (inFlight) return;
      inFlight = true;
      render(OPENING_VIEW);
      void (async () => {
        let reply;
        try {
          const puzzle = life === void 0 ? extraction : await life.current();
          if (puzzle?.ok !== true || life?.signal.aborted) {
            unmount();
            return;
          }
          reply = await chrome.runtime.sendMessage({
            type: PLAY_REQUEST,
            format: puzzle.format,
            document: puzzle.document
          });
        } catch {
          reply = { ok: false, reason: "network" };
        }
        inFlight = false;
        if (!reply.ok) {
          warnDiagnostic("pill", {
            reason: reply.reason,
            code: reply.reason === "rejected" ? reply.code : null
          });
        }
        render(pillViewForReply(reply));
        if (reply.ok) {
          setTimeout(() => {
            if (!inFlight) render(IDLE_VIEW);
          }, IDLE_RETURN_MS);
        }
      })();
    });
    let removals = [];
    let remountTimer = null;
    const observer = new MutationObserver(() => {
      if (host.isConnected || remountTimer !== null) return;
      remountTimer = setTimeout(() => {
        remountTimer = null;
        if (host.isConnected) return;
        const now = Date.now();
        removals = removals.filter((t) => now - t < REMOUNT_WINDOW_MS);
        removals.push(now);
        if (!shouldRemount(removals, now)) {
          observer.disconnect();
          return;
        }
        document.body.appendChild(host);
      }, REMOUNT_DEBOUNCE_MS);
    });
    const stopObserving = () => {
      observer.disconnect();
      if (remountTimer !== null) {
        clearTimeout(remountTimer);
        remountTimer = null;
      }
    };
    const unmount = () => {
      stopObserving();
      host.remove();
    };
    hide.addEventListener("click", () => {
      unmount();
      void setPillDisabled(site, true);
    });
    life?.signal.addEventListener("abort", unmount);
    render(IDLE_VIEW);
    document.body.appendChild(host);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => pill2.classList.add("in"));
    });
  }

  // src/nyt/detect.ts
  function isNytCrosswordGamePage(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname !== "www.nytimes.com") return false;
    return /^\/crosswords\/game\/[a-z]/.test(parsed.pathname);
  }
  var V6_PUZZLE_PREFIX = "/svc/crosswords/v6/puzzle/";
  function nytPuzzleEndpoint(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    const match = /^\/crosswords\/game\/([a-z][a-z0-9-]*)(?:\/(\d{4})\/(\d{2})\/(\d{2}))?\/?$/.exec(
      parsed.pathname
    );
    if (match === null) return null;
    const [, stream, year, month, day] = match;
    if (year === void 0) return `${V6_PUZZLE_PREFIX}${stream}.json`;
    return `${V6_PUZZLE_PREFIX}${stream}/${year}-${month}-${day}.json`;
  }

  // src/nyt/extract.ts
  function parseNytPuzzle(responseText) {
    let parsed;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      return { ok: false, reason: "unreadable", detail: "responseNotJson" };
    }
    if (typeof parsed !== "object" || parsed === null) {
      return { ok: false, reason: "unreadable", detail: "responseNotObject" };
    }
    if (!Array.isArray(parsed.body)) {
      return { ok: false, reason: "unreadable", detail: "responseNoBody" };
    }
    return { ok: true, document: parsed };
  }

  // src/nyt/content.ts
  async function extract() {
    if (!isNytCrosswordGamePage(location.href)) {
      return respondWith("nyt", {
        ok: false,
        reason: "notPuzzlePage",
        detail: "notPuzzleUrl"
      });
    }
    const endpoint = nytPuzzleEndpoint(location.href);
    if (endpoint === null) {
      return respondWith("nyt", {
        ok: false,
        reason: "notPuzzlePage",
        detail: "unsupportedUrl"
      });
    }
    try {
      const response = await fetch(endpoint, { credentials: "same-origin" });
      if (!response.ok) {
        return respondWith("nyt", {
          ok: false,
          reason: "unavailable",
          detail: "fetchStatus",
          status: response.status
        });
      }
      return respondWith("nyt", parseNytPuzzle(await response.text()));
    } catch {
      return respondWith("nyt", {
        ok: false,
        reason: "unavailable",
        detail: "fetchFailed"
      });
    }
  }
  chrome.runtime.onMessage.addListener(
    (message, _sender, sendResponse) => {
      if (message?.type !== EXTRACT_REQUEST) return;
      void extract().then(sendResponse);
      return true;
    }
  );
  void maybeMountPill("nyt", extract);
})();
