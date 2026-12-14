// Which link the Share popover's "Share…" row hands the system share sheet. While the room is
// playing it is the room's invite link. Once the room is solved it is the solve's public share
// link (`/s/{token}`, PROTOCOL.md §12, Share links): the invite link's unfurl is fixed generic
// copy that never reads board state, so a finished room shared by its invite link previews as
// "You're invited". The share link previews the solve instead.
//
// The share link is minted over REST (idempotent server-side). navigator.share needs the click's
// user activation, which a network round trip can outlive, so the popover warms the mint when it
// opens and the tap usually finds the link already in hand. If the mint failed, the row sends the
// room's invite link: it still opens the room, now finished, which is better than a dead button.
// A failure is not remembered, so the next tap tries again.

export interface SystemShareTarget {
  /** Start the mint, if there is one and it has not started or has failed. Idempotent. */
  warm(): void;
  /** The URL to share: the minted share link, else the room's invite link. Never rejects. */
  url(): Promise<string>;
}

/**
 * `mint` is present only for a solved room; absent, the target is the room's invite link and
 * nothing is requested.
 */
export function createSystemShareTarget(
  roomUrl: string,
  mint: (() => Promise<string>) | undefined,
): SystemShareTarget {
  let pending: Promise<string | null> | null = null;

  function warm(): void {
    if (mint === undefined || pending !== null) return;
    const attempt: Promise<string | null> = mint().then(
      (url) => url,
      () => {
        // Forget the failure so the next warm or tap asks again.
        if (pending === attempt) pending = null;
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

  return { warm, url };
}
