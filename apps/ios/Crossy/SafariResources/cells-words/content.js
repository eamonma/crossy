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

  // src/cells-words/detect.ts
  var PUZZLE_HOST = "games-service-prod.site.aws.wapo.pub";
  var PUZZLE_PATH = /^\/crossword\/levels\/daily\/\d{4}\/\d{2}\/\d{2}$/;
  var GAME_PATH = "/games-static/games-crossword/";
  function isPuzzleRequest(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    if (parsed.protocol !== "https:") return false;
    if (parsed.host !== PUZZLE_HOST) return false;
    if (parsed.username !== "" || parsed.password !== "") return false;
    return PUZZLE_PATH.test(parsed.pathname);
  }
  function latestPuzzleRequest(entries, repeats2 = []) {
    const ours = /* @__PURE__ */ new Set();
    for (const { name, page, from, until } of repeats2) {
      let first = null;
      for (const entry of entries) {
        if (entry.name !== name || ours.has(entry)) continue;
        if (entry.startTime <= page) continue;
        if (entry.startTime < from || entry.startTime > until) continue;
        if (first === null || entry.startTime < first.startTime) first = entry;
      }
      if (first !== null) ours.add(first);
    }
    let latest2 = null;
    for (const entry of entries) {
      if (ours.has(entry) || !isPuzzleRequest(entry.name)) continue;
      if (latest2 === null || entry.startTime >= latest2.startTime) {
        latest2 = { name: entry.name, startTime: entry.startTime };
      }
    }
    return latest2;
  }

  // src/cells-words/extract.ts
  function parseCellsWords(responseText) {
    if (responseText.trim() === "") {
      return { ok: false, reason: "unavailable", detail: "emptyBody" };
    }
    let parsed;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      return { ok: false, reason: "unreadable", detail: "responseNotJson" };
    }
    if (typeof parsed !== "object" || parsed === null) {
      return { ok: false, reason: "unreadable", detail: "responseNotObject" };
    }
    const { width, cells, words } = parsed;
    if (typeof width !== "number" || !Array.isArray(cells) || !Array.isArray(words)) {
      return { ok: false, reason: "unreadable", detail: "responseNotCellsWords" };
    }
    return { ok: true, document: parsed };
  }
  async function fetchCellsWords(url, send) {
    try {
      const response = await send(url, { credentials: "omit" });
      if (!response.ok) {
        return {
          ok: false,
          reason: "unavailable",
          detail: "fetchStatus",
          status: response.status
        };
      }
      return parseCellsWords(await response.text());
    } catch {
      return { ok: false, reason: "unavailable", detail: "fetchFailed" };
    }
  }

  // src/pill/messages.ts
  var PLAY_REQUEST = "crossy/play";
  var PILL_REPORT = "crossy/pill/report";
  var PILL_SHOW = "crossy/pill/show";
  var PILL_ASK = "crossy/pill/ask";
  var PILL_HELD = "crossy/pill/held";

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
    const current2 = await loadPillDisabled();
    const next = { ...current2 };
    if (disabled) next[site] = true;
    else delete next[site];
    await chrome.storage.local.set({ [PILL_DISABLED_KEY]: next });
  }
  function pillSiteForUrl(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname;
    if ((host === "www.theguardian.com" || host === "theguardian.com") && parsed.pathname.startsWith("/crosswords/")) {
      return "guardian";
    }
    if (host === "www.nytimes.com" && parsed.pathname.startsWith("/crosswords/game/")) {
      return "nyt";
    }
    if (host === "www.washingtonpost.com" && (/^\/games\/crossword(\/|$)/.test(parsed.pathname) || parsed.pathname.startsWith(GAME_PATH))) {
      return "cells-words";
    }
    return null;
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
  async function maybeMountPill(site, extract, life) {
    const disabled = await loadPillDisabled();
    if (disabled[site] === true || life?.signal.aborted) return;
    const extraction = await extract();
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
    const observer2 = new MutationObserver(() => {
      if (host.isConnected || remountTimer !== null) return;
      remountTimer = setTimeout(() => {
        remountTimer = null;
        if (host.isConnected) return;
        const now = Date.now();
        removals = removals.filter((t) => now - t < REMOUNT_WINDOW_MS);
        removals.push(now);
        if (!shouldRemount(removals, now)) {
          observer2.disconnect();
          return;
        }
        document.body.appendChild(host);
      }, REMOUNT_DEBOUNCE_MS);
    });
    const stopObserving = () => {
      observer2.disconnect();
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
    observer2.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => pill2.classList.add("in"));
    });
  }

  // src/cells-words/pill.ts
  var SITE = "cells-words";
  var shown = null;
  function show(source) {
    shown?.abort();
    const mine = new AbortController();
    shown = mine;
    void maybeMountPill(
      SITE,
      async () => await source().catch(() => null) ?? { ok: false, reason: "noPuzzle" },
      { signal: mine.signal, current: source }
    );
    return mine.signal;
  }
  var current = null;
  async function report(key) {
    try {
      await chrome.runtime.sendMessage({
        type: PILL_REPORT,
        key
      });
    } catch {
    }
  }
  function followPuzzle(puzzle, inTopFrame2) {
    const mine = { key: crypto.randomUUID(), puzzle };
    current = mine;
    if (inTopFrame2) {
      show(() => {
        puzzle.catchUp();
        return current === mine ? puzzle.read() : Promise.resolve(null);
      });
      return;
    }
    void report(null);
    void (async () => {
      if ((await loadPillDisabled())[SITE] === true) return;
      if (current !== mine) return;
      const { ok } = await puzzle.read();
      if (ok && current === mine) void report(mine.key);
    })();
  }
  function serveFrame() {
    chrome.runtime.onMessage.addListener(
      (message, _sender, sendResponse) => {
        const held2 = message;
        if (held2?.type !== PILL_HELD) return;
        current?.puzzle.catchUp();
        if (current === null || current.key !== held2.key) return;
        void current.puzzle.read().then(sendResponse);
        return true;
      }
    );
    addEventListener("pagehide", () => {
      if (current !== null) void report(null);
    });
    addEventListener("pageshow", (event) => {
      if (event.persisted && current !== null)
        followPuzzle(current.puzzle, false);
    });
  }
  function servePage() {
    let from = null;
    chrome.runtime.onMessage.addListener((message) => {
      const report2 = message;
      if (report2?.type !== PILL_SHOW) return;
      const { frameId, key } = report2;
      if (key === null) {
        if (from === frameId) shown?.abort();
        return;
      }
      if (pillSiteForUrl(location.href) !== SITE) return;
      from = frameId;
      const ask = async () => await chrome.runtime.sendMessage({
        type: PILL_ASK,
        frameId,
        key
      });
      watchFrames(ask, show(ask));
    });
  }
  function watchFrames(ask, signal) {
    let frames = [...document.querySelectorAll("iframe")].filter(
      (frame) => frame.src.startsWith(`${location.origin}/`)
    );
    const mine = shown;
    const check = async () => {
      const answer = await ask().catch(() => null);
      if (answer?.ok !== true) mine?.abort();
    };
    document.addEventListener(
      "load",
      (event) => {
        if (frames.some((frame) => frame === event.target)) void check();
      },
      { capture: true, signal }
    );
    const observer2 = new MutationObserver(() => {
      const left = frames.filter((frame) => frame.isConnected);
      if (left.length === frames.length) return;
      frames = left;
      void check();
    });
    observer2.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
    signal.addEventListener("abort", () => observer2.disconnect());
  }

  // src/cells-words/content.ts
  var inTopFrame = window.top === window;
  var requests = /* @__PURE__ */ new Map();
  var repeats = [];
  var latest = null;
  var held = null;
  function closeRepeats() {
    const now = performance.now();
    for (const repeat of repeats) repeat.until = Math.min(repeat.until, now);
  }
  function read({
    name: url,
    startTime: page
  }) {
    if (held?.url === url) return held.response;
    const from = performance.now();
    const repeat = { name: url, page, from, until: Infinity };
    repeats.push(repeat);
    const response = fetchCellsWords(url, (u, init) => fetch(u, init)).then(
      (result) => {
        closeRepeats();
        if (!result.ok && held === mine) held = null;
        return respondWith("cells-words", result);
      }
    );
    const mine = { url, response };
    held = mine;
    return response;
  }
  function note(entries) {
    const before = latest?.name;
    for (const { name, startTime } of entries)
      if (latestPuzzleRequest([{ name, startTime }]) !== null)
        requests.set(`${startTime} ${name}`, { name, startTime });
    latest = latestPuzzleRequest([...requests.values()], repeats);
    if (latest === null || latest.name === before) return;
    const request = latest;
    closeRepeats();
    followPuzzle({ catchUp, read: () => read(request) }, inTopFrame);
  }
  function catchUp() {
    note([
      ...performance.getEntriesByType("resource"),
      ...observer.takeRecords()
    ]);
  }
  var observer = new PerformanceObserver((list) => note(list.getEntries()));
  observer.observe({ type: "resource", buffered: true });
  if (inTopFrame) servePage();
  else serveFrame();
  chrome.runtime.onMessage.addListener(
    (message, _sender, sendResponse) => {
      const request = message;
      if (request?.type !== EXTRACT_REQUEST) return;
      catchUp();
      if (latest === null) {
        if (request.settle !== true) return;
        sendResponse(
          respondWith("cells-words", {
            ok: false,
            reason: "noPuzzle",
            detail: "requestNotSeen"
          })
        );
        return;
      }
      void read(latest).then(sendResponse);
      return true;
    }
  );
})();
