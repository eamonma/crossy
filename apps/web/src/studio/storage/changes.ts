// What one tab tells the others. Every tab of the Studio listens on one channel; a browser without
// channels hears only itself.
import { createListeners } from "@crossy/studio-desk";

export type TabMessage =
  /** A puzzle was created, saved, deleted or restored. */
  | { readonly type: "changed"; readonly id: string }
  /** Another tab wants to edit this puzzle: save, and let go of it. */
  | { readonly type: "handOver"; readonly id: string };

export interface TabChannel {
  /** Tell the other tabs. */
  send(message: TabMessage): void;
  /** Hear the other tabs, never this one. */
  listen(hear: (message: TabMessage) => void): () => void;
  close(): void;
}

export function createTabChannel(
  make: (() => BroadcastChannel) | null = typeof BroadcastChannel ===
  "undefined"
    ? null
    : () => new BroadcastChannel("crossy-studio"),
): TabChannel {
  const heard = createListeners<TabMessage>();
  let channel: BroadcastChannel | null = null;
  try {
    channel = make?.() ?? null;
  } catch {
    // A sandboxed page may refuse one. This tab then hears only itself.
  }
  channel?.addEventListener("message", (event: MessageEvent<TabMessage>) =>
    heard.tell(event.data),
  );
  return {
    send: (message) => channel?.postMessage(message),
    listen: heard.subscribe,
    close: () => channel?.close(),
  };
}
