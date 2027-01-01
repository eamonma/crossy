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
      fullAccountRequired: "Guests can't do that. Sign in first.",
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
            return "One square holds too many letters. Crossy allows " + integer.format(args.max) + " character in a square at most.";
          default:
            return "One square holds too many letters. Crossy allows " + integer.format(args.max) + " characters in a square at most.";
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

  // src/tokens.generated.ts
  var LIGHT_TOKENS = `
  --color-background: #f9f9f8;
  --color-panel: #ffffff;
  --color-fill-quiet: #f1f0ef;
  --color-fill-gold: #f2f0e7;
  --color-solid: #86745a;
  --color-solid-hover: #76664f;
  --primary-foreground: #ffffff;
  --color-text: #21201c;
  --color-text-muted: #63635e;
  --color-text-accent: #71624b;
  --color-danger-text: #ce2c31;
  --color-border: #dad9d6;
  --color-border-strong: #82827c;
  --color-focus-ring: #978365;
  --text-caption: 12px;
  --text-caption--line-height: 16px;
  --text-ui: 14px;
  --text-ui--line-height: 20px;
  --text-body: 16px;
  --text-lead: 20px;
  --text-lead--line-height: 30px;
  --font-weight-medium: 500;
  --font-weight-semibold: 600;
  --spacing-1: 4px;
  --spacing-2: 8px;
  --spacing-3: 12px;
  --spacing-4: 16px;
  --spacing-5: 24px;
  --spacing-8: 48px;
  --radius-2: 4px;
  --radius-3: 6px;
  --radius-pill: 999px;
  --shadow-md: 0 2px 4px -1px rgb(30 27 20 / 0.06), 0 4px 10px -2px rgb(30 27 20 / 0.08);
  --shadow-lg: 0 8px 24px -6px rgb(30 27 20 / 0.14), 0 2px 6px -2px rgb(30 27 20 / 0.08);
  --duration-fast: 120ms;
  --duration-base: 200ms;
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --grid-touch-target: 44px;
`;
  var DARK_TOKENS = `
  --color-background: #0e1017;
  --color-panel: #14171e;
  --color-fill-quiet: #1d222a;
  --color-fill-gold: #24231d;
  --color-text: #e8ebf1;
  --color-text-muted: #9fa6b3;
  --color-text-accent: #cbb990;
  --color-danger-text: #ff9592;
  --color-border: #353a43;
  --color-border-strong: #686d77;
  --color-focus-ring: #a89873;
`;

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
    ${LIGHT_TOKENS}
    display: flex;
    align-items: center;
    gap: var(--spacing-1);
    max-width: 320px;
    padding: var(--spacing-2) var(--spacing-2) var(--spacing-2) var(--spacing-3);
    background: var(--color-panel);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-pill);
    box-shadow: var(--shadow-md);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica,
      Arial, sans-serif;
    font-size: var(--text-ui);
    line-height: var(--text-ui--line-height);
    -webkit-font-smoothing: antialiased;
    opacity: 0;
    transform: translateY(6px);
    transition:
      opacity var(--duration-base) var(--ease-out),
      transform var(--duration-base) var(--ease-out),
      box-shadow var(--duration-base) var(--ease-out);
  }
  .pill.in {
    opacity: 1;
    transform: none;
  }
  .pill:hover {
    box-shadow: var(--shadow-lg);
  }
  @media (prefers-reduced-motion: reduce) {
    .pill {
      transition: none;
    }
  }
  .night {
    display: none;
  }
  @media (prefers-color-scheme: dark) {
    .pill {
      ${DARK_TOKENS}
    }
    .day {
      display: none;
    }
    .night {
      display: inline;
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
    border-radius: var(--radius-pill);
    cursor: pointer;
  }
  button:focus-visible {
    outline: 2px solid var(--color-focus-ring);
    outline-offset: 2px;
  }
  .play {
    display: flex;
    align-items: center;
    gap: var(--spacing-2);
    font-weight: var(--font-weight-medium);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .play:disabled {
    cursor: default;
    color: var(--color-text-muted);
  }
  .play:hover:not(:disabled) {
    color: var(--color-text-accent);
  }
  .play .mark {
    flex: none;
    display: block;
    width: 16px;
    height: 16px;
  }
  .pill.error .play,
  .pill.error .play:disabled {
    color: var(--color-danger-text);
  }
  .hide {
    flex: none;
    width: 24px;
    height: 24px;
    color: var(--color-text-muted);
    font-size: var(--text-body);
    line-height: 1;
  }
  .hide:hover {
    background: var(--color-fill-quiet);
    color: var(--color-text);
  }
  /* Touch devices (iOS Safari, the reason the pill ships to phones): scale the whole
     pill up. A bigger label and mark for legibility at arm's length, and each button
     takes the full finger target. Desktop keeps the compact cursor-scale pill above. */
  @media (pointer: coarse) {
    .pill {
      max-width: 360px;
      padding: 6px 6px 6px var(--spacing-4);
      font-size: var(--text-body);
    }
    .play {
      min-height: var(--grid-touch-target);
      padding-right: var(--spacing-2);
      gap: var(--spacing-3);
    }
    .play .mark {
      width: 20px;
      height: 20px;
    }
    .hide {
      display: flex;
      align-items: center;
      justify-content: center;
      width: var(--grid-touch-target);
      height: var(--grid-touch-target);
      font-size: var(--text-lead);
    }
  }
`;
  var MARK_SVG = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="13.7" y="6.5" width="18" height="18" rx="3.06" transform="rotate(4 22.7 15.5)" fill="#D9A43A"/><rect class="day" x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#17161A"/><g class="night"><rect x="0.4747" y="4.2468" width="23.2" height="23.2" rx="3.944" transform="rotate(-6.2 12.0747 15.8468)" fill="#EDEAE2"/><rect x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#0C0B10"/></g></svg>`;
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
