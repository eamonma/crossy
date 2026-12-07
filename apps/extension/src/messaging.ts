// The popup-to-content-script message contract. One request, one reply. The reply
// carries the outlet's format alongside the located document, so the popup builds the
// right {format, document} envelope (PROTOCOL.md section 12) without knowing which
// content script answered.

import { warnDiagnostic } from "./diagnostic";
import type { PuzzleFormat } from "./envelope";
import type { ExtractFailure, ExtractResult } from "./extract-result";

export const EXTRACT_REQUEST = "crossy/extract" as const;

export interface ExtractRequest {
  readonly type: typeof EXTRACT_REQUEST;
}

export type ExtractResponse =
  | {
      readonly ok: true;
      readonly format: PuzzleFormat;
      readonly document: unknown;
    }
  | { readonly ok: false; readonly reason: ExtractFailure };

/**
 * Tag an extractor result with its outlet format for the reply to the popup. A failure replies
 * with its code alone; the exact check and any status go to the console (diagnostic.ts), which
 * in a content script is the publisher page's.
 */
export function respondWith(
  format: PuzzleFormat,
  result: ExtractResult,
): ExtractResponse {
  if (result.ok) return { ok: true, format, document: result.document };
  warnDiagnostic(`${format}.extract`, {
    reason: result.reason,
    detail: result.detail,
    status: result.status,
  });
  return { ok: false, reason: result.reason };
}
