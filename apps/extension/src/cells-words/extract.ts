// cells-words extraction: repeat the request the page made (detect.ts) and hand its body on
// verbatim (D21, extraction-only). The shape check stops at an object with a `width`, a `cells`
// array and a `words` array. Translation, validation and rejection are the server ACL's job.

import type { ExtractResult } from "../extract-result";

/** Parse the response body into the raw puzzle document. */
export function parseCellsWords(responseText: string): ExtractResult {
  // The service answers a date it has no puzzle for with an empty 200.
  if (responseText.trim() === "") {
    return { ok: false, reason: "unavailable", detail: "emptyBody" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(responseText);
  } catch {
    return { ok: false, reason: "unreadable", detail: "responseNotJson" };
  }
  if (typeof parsed !== "object" || parsed === null) {
    return { ok: false, reason: "unreadable", detail: "responseNotObject" };
  }
  const { width, cells, words } = parsed as Record<string, unknown>;
  if (
    typeof width !== "number" ||
    !Array.isArray(cells) ||
    !Array.isArray(words)
  ) {
    return { ok: false, reason: "unreadable", detail: "responseNotCellsWords" };
  }
  return { ok: true, document: parsed };
}

/**
 * Repeat the page's own request. `url` must be one the document was seen to make. Credentials
 * are omitted, as the page omits them, so no cookie travels to the other domain.
 */
export async function fetchCellsWords(
  url: string,
  send: (url: string, init: RequestInit) => Promise<Response>,
): Promise<ExtractResult> {
  try {
    const response = await send(url, { credentials: "omit" });
    if (!response.ok) {
      return {
        ok: false,
        reason: "unavailable",
        detail: "fetchStatus",
        status: response.status,
      };
    }
    return parseCellsWords(await response.text());
  } catch {
    return { ok: false, reason: "unavailable", detail: "fetchFailed" };
  }
}
