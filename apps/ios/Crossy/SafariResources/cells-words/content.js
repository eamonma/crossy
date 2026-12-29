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
  function latestPuzzleRequest(entries) {
    let latest = null;
    for (const entry of entries) {
      if (!isPuzzleRequest(entry.name)) continue;
      if (latest === null || entry.startTime >= latest.startTime) {
        latest = { name: entry.name, startTime: entry.startTime };
      }
    }
    return latest;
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

  // src/cells-words/content.ts
  var seen = null;
  function note(entries) {
    seen = latestPuzzleRequest(seen === null ? entries : [seen, ...entries]);
  }
  var observer = new PerformanceObserver((list) => note(list.getEntries()));
  observer.observe({ type: "resource", buffered: true });
  chrome.runtime.onMessage.addListener(
    (message, _sender, sendResponse) => {
      const request = message;
      if (request?.type !== EXTRACT_REQUEST) return;
      note(performance.getEntriesByType("resource"));
      note(observer.takeRecords());
      if (seen === null) {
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
      void fetchCellsWords(seen.name, (url, init) => fetch(url, init)).then(
        (result) => sendResponse(respondWith("cells-words", result))
      );
      return true;
    }
  );
})();
