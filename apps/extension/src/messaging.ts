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
  /** Set on the second ask, to the top frame alone, after every frame stayed silent. */
  readonly settle?: true;
}

export type ExtractResponse =
  | {
      readonly ok: true;
      readonly format: PuzzleFormat;
      readonly document: unknown;
    }
  | { readonly ok: false; readonly reason: ExtractFailure };

/**
 * Ask a tab for its crossword. `send` is chrome.tabs.sendMessage bound to the tab. Every frame
 * hears the first ask and the first reply wins, so a script that runs in frames with no puzzle
 * stays silent there (cells-words/content.ts). When nobody replies, the top frame is asked to
 * settle it, and that script then says there is no crossword. Browsers differ on how silence
 * ends (undefined, null or a rejection); all three read the same here. Null means no content
 * script runs in the tab: not a supported page.
 */
export async function requestExtraction(
  send: (
    message: ExtractRequest,
    options?: { frameId: number },
  ) => Promise<unknown>,
): Promise<ExtractResponse | null> {
  const ask = async (
    reply: Promise<unknown>,
  ): Promise<ExtractResponse | null> =>
    ((await reply.catch(() => null)) ?? null) as ExtractResponse | null;
  return (
    (await ask(send({ type: EXTRACT_REQUEST }))) ??
    (await ask(send({ type: EXTRACT_REQUEST, settle: true }, { frameId: 0 })))
  );
}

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
