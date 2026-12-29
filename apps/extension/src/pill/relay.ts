// The worker's part in a pill whose puzzle sits in a frame (messages.ts): carry the frame's report
// to its tab's top page, and the top page's question back to the frame. It remembers nothing, so
// a worker that slept or restarted between two messages carries the second as well as the first.

import { isGamesPage } from "../cells-words/detect";
import { PILL_ASK, PILL_HELD, PILL_REPORT, PILL_SHOW } from "./messages";
import type { PillAsk, PillHeld, PillReport, PillShow } from "./messages";

/** The fields of chrome.runtime.MessageSender read here, all filled in by the browser. */
export interface RelaySender {
  readonly id?: string | undefined;
  readonly tab?: { readonly id?: number | undefined } | undefined;
  readonly frameId?: number | undefined;
  readonly url?: string | undefined;
}

export interface RelayDeps {
  /** chrome.tabs.sendMessage to one frame. */
  readonly toFrame: (
    tabId: number,
    frameId: number,
    message: PillShow | PillHeld,
  ) => Promise<unknown>;
}

/**
 * Carry one message, or refuse it with null: only this extension's own script, on the pages the
 * cells-words script runs in, and only within the sender's tab. A frame that is gone or silent
 * is null too.
 */
export async function relayPill(
  message: unknown,
  sender: RelaySender,
  extensionId: string,
  deps: RelayDeps,
): Promise<unknown> {
  const tabId = sender.tab?.id;
  if (sender.id !== extensionId || tabId === undefined) return null;
  if (sender.url === undefined || !isGamesPage(sender.url)) return null;
  const { type, key, frameId } = message as Partial<
    Omit<PillReport | PillAsk, "type"> & { type: string; frameId: number }
  >;
  try {
    if (type === PILL_REPORT) {
      if (sender.frameId === undefined || sender.frameId === 0) return null;
      if (key !== null && typeof key !== "string") return null;
      const show = { type: PILL_SHOW, frameId: sender.frameId, key } as const;
      await deps.toFrame(tabId, 0, show);
      return null;
    }
    if (type !== PILL_ASK || sender.frameId !== 0) return null;
    if (typeof key !== "string" || typeof frameId !== "number") return null;
    const held = { type: PILL_HELD, key } as const;
    return (await deps.toFrame(tabId, frameId, held)) ?? null;
  } catch {
    return null;
  }
}
