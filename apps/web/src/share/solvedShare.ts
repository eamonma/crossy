// The Share popover's one link. Copy, the QR code and Share… all read it, so they cannot drift.
// While the room is playing it is the room's invite link. Once the room is solved it is the solve's
// public share link (`/s/{token}`, PROTOCOL.md §12, Share links): the invite link's unfurl is fixed
// generic copy that never reads board state, so a finished room shared by its invite link previews
// as "You're invited". The share link previews the solve instead.
//
// The share link is minted over REST (idempotent server-side). navigator.share and the clipboard
// want the click's user activation, which a network round trip can outlive, so the popover warms
// the mint when it opens and a tap usually finds the link already in hand. Until the first mint
// settles there is no link to show, so Copy waits and the QR stands blank rather than holding the
// invite and then swapping. If the mint failed, every row carries the room's invite link: it still
// opens the room, now finished, which is better than a dead button. A failure is not remembered, so
// the next warm or tap tries again, with the invite still in view meanwhile.

export interface RoomShareLink {
  /** Whether the room is solved, so the panel describes the finished puzzle, not an invitation. */
  readonly solved: boolean;
  /** Start the mint, if there is one and it has not started or has failed. Idempotent. */
  warm(): void;
  /** The URL to pass on: the minted share link, else the room's invite link. Never rejects. */
  url(): Promise<string>;
  /** The link to show now: null only while a solved room's first mint is in flight. */
  current(): string | null;
  /** Called whenever `current()` changes. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/**
 * `mint` is present only for a solved room; absent, the link is the room's invite link and nothing
 * is requested.
 */
export function createRoomShareLink(
  roomUrl: string,
  mint: (() => Promise<string>) | undefined,
): RoomShareLink {
  let pending: Promise<string | null> | null = null;
  let shown: string | null = mint === undefined ? roomUrl : null;
  const listeners = new Set<() => void>();

  function show(url: string): void {
    if (shown === url) return;
    shown = url;
    for (const listener of listeners) listener();
  }

  function warm(): void {
    if (mint === undefined || pending !== null) return;
    const attempt: Promise<string | null> = mint().then(
      (url) => {
        show(url);
        return url;
      },
      () => {
        // Forget the failure so the next warm or tap asks again.
        if (pending === attempt) pending = null;
        if (shown === null) show(roomUrl);
        return null;
      },
    );
    pending = attempt;
  }

  async function url(): Promise<string> {
    warm();
    if (pending === null) return roomUrl;
    return (await pending) ?? roomUrl;
  }

  return {
    solved: mint !== undefined,
    warm,
    url,
    current: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
