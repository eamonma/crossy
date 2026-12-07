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

  // src/amuselabs/detect.ts
  function isAmuseLabsCrosswordFrame(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname;
    if (host !== "amuselabs.com" && !host.endsWith(".amuselabs.com")) {
      return false;
    }
    return parsed.pathname.endsWith("/crossword");
  }

  // src/amuselabs/extract.ts
  var PARAMS_SCRIPT_SELECTOR = "script#params";
  var RAWC_ASSIGNMENT = /\brawc\s*=\s*(?:"([^"]*)"|'([^']*)')/;
  function parseAmuseParams(paramsJson) {
    if (paramsJson === null) {
      return { ok: false, reason: "noPuzzle", detail: "paramsMissing" };
    }
    let parsed;
    try {
      parsed = JSON.parse(paramsJson);
    } catch {
      return { ok: false, reason: "unreadable", detail: "paramsNotJson" };
    }
    if (typeof parsed !== "object" || parsed === null || !("rawc" in parsed)) {
      return { ok: false, reason: "unreadable", detail: "paramsNoRawc" };
    }
    const rawc = parsed.rawc;
    if (typeof rawc !== "string" || rawc === "") {
      return { ok: false, reason: "unreadable", detail: "rawcNotString" };
    }
    return { ok: true, document: rawc };
  }
  function extractRawcAssignment(scriptTexts) {
    for (const text of scriptTexts) {
      const match = RAWC_ASSIGNMENT.exec(text);
      if (match) {
        const blob = match[1] ?? match[2] ?? "";
        if (blob !== "") return { ok: true, document: blob };
      }
    }
    return { ok: false, reason: "noPuzzle", detail: "rawcMissing" };
  }

  // src/amuselabs/content.ts
  chrome.runtime.onMessage.addListener(
    (message, _sender, sendResponse) => {
      if (message?.type !== EXTRACT_REQUEST) return;
      if (!isAmuseLabsCrosswordFrame(location.href)) {
        sendResponse(
          respondWith("amuselabs", {
            ok: false,
            reason: "notPuzzlePage",
            detail: "notFrameUrl"
          })
        );
        return;
      }
      const params = document.querySelector(PARAMS_SCRIPT_SELECTOR);
      let result = parseAmuseParams(params ? params.textContent : null);
      if (!result.ok) {
        const inlineScripts = Array.from(
          document.querySelectorAll("script:not([src])"),
          (script) => script.textContent ?? ""
        );
        const classic = extractRawcAssignment(inlineScripts);
        if (classic.ok) result = classic;
      }
      sendResponse(respondWith("amuselabs", result));
    }
  );
})();
