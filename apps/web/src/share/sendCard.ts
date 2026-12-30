// Share card, from the press to the picture being somewhere. The picture is the server's, the one a link shows and the
// phones send (design/post-game/SHARE.md), so nothing is drawn here: the game's share link is made, its picture is
// fetched for the ground the page is on, and it goes the first way this browser has (shareChannel.ts).
//
// A browser opens its share sheet only within some seconds of a press, five in Safari and in Chrome, and a picture that
// has to be drawn first can take longer. So a refusal for that reason is not a failure: the picture is here by then, the
// button says so, and the next press opens the sheet with nothing to wait for. The clipboard has no such limit, since it
// takes a picture that is still on its way, as long as it is asked at once.
import { selectShareChannel } from "./shareChannel";
import type { ShareCapabilities } from "./shareChannel";

/** What the Share card button is given. */
export interface ShareCardInput {
  readonly gameId: string;
  /** Makes the game's share link, or finds the one it has, and gives the address of its picture. */
  readonly cardUrl: () => Promise<string>;
}

export type SendOutcome =
  | "shared"
  | "copied"
  | "downloaded"
  /** The person closed the sheet. */
  | "canceled"
  /** The picture is here, and the browser wants another press to open its sheet. */
  | "ready"
  | "failed";

/** The page's ground, from the `data-theme` that useTheme puts on <html>. */
export const groundFromTheme = (attr: string | null): "light" | "dark" =>
  attr === "dark" ? "dark" : "light";

/** A stable, short handle on the game. */
export const cardFilename = (gameId: string): string =>
  `crossy-${gameId.slice(0, 8)}.png`;

/** How many times a server with too many pictures waiting is asked again, and the longest it is waited for each time. */
const AGAIN = 2;
const LONGEST_WAIT_S = 10;
/** Given up after this, whatever it was doing. */
const PATIENCE_MS = 30_000;

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** The tall picture. Rejects where there is none to be had. */
export async function fetchCard(
  { cardUrl }: Pick<ShareCardInput, "cardUrl">,
  ground: "light" | "dark",
  get: typeof fetch = fetch,
  pause: (ms: number) => Promise<void> = wait,
): Promise<Blob> {
  const url = new URL(await cardUrl());
  url.searchParams.set("variant", "portrait");
  url.searchParams.set("ground", ground);
  const signal = AbortSignal.timeout(PATIENCE_MS);
  for (let tries = 0; ; tries += 1) {
    // The address is the whole permission, so no cookie and no token goes with it.
    const res = await get(url.href, { signal, credentials: "omit" });
    if (res.ok) {
      const picture = await res.blob();
      if (picture.type !== "image/png") throw new Error("not a picture");
      return picture;
    }
    if (res.status !== 503 || tries === AGAIN)
      throw new Error(`GET card.png ${res.status}`);
    const asked = Number(res.headers.get("retry-after") ?? "5");
    await pause(
      1000 * Math.min(LONGEST_WAIT_S, Number.isFinite(asked) ? asked : 5),
    );
  }
}

/** What the browser can be asked to do with a picture. */
export interface Hands extends ShareCapabilities {
  share(file: File): Promise<void>;
  copy(picture: Promise<Blob>): Promise<void>;
  download(picture: Blob, filename: string): void;
}

/**
 * `picture` may still be on its way. Nothing is awaited before the clipboard is asked, or Safari refuses it. `again` is
 * the press that a "ready" asked for.
 */
export async function sendCard(
  picture: Promise<Blob>,
  filename: string,
  hands: Hands,
  again = false,
): Promise<SendOutcome> {
  const channel = selectShareChannel(hands);
  try {
    if (channel === "copy") {
      try {
        await hands.copy(picture);
        return "copied";
      } catch {
        // Refused, or there is no picture. If there is one it is downloaded.
      }
    }
    if (channel === "share") {
      const file = new File([await picture], filename, { type: "image/png" });
      try {
        await hands.share(file);
        return "shared";
      } catch (error) {
        const { name } = error as { name?: string };
        if (name === "AbortError") return "canceled";
        if (name === "NotAllowedError" && !again) return "ready";
        // Anything else is the sheet's trouble, and the picture is still wanted.
      }
    }
    hands.download(await picture, filename);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/** This browser's. */
export function handsOf(filename: string): Hands {
  const { clipboard } = navigator;
  const probe = new File([], filename, { type: "image/png" });
  return {
    canShareFiles:
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [probe] }),
    canWriteClipboardImage:
      typeof clipboard?.write === "function" &&
      typeof ClipboardItem !== "undefined" &&
      ((ClipboardItem as { supports?: (type: string) => boolean }).supports?.(
        "image/png",
      ) ??
        true),
    share: (file) => navigator.share({ files: [file] }),
    copy: (picture) =>
      clipboard.write([new ClipboardItem({ "image/png": picture })]),
    download(picture, name) {
      const href = URL.createObjectURL(picture);
      const a = document.createElement("a");
      a.href = href;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // On the next tick, when the click has read it.
      setTimeout(() => URL.revokeObjectURL(href), 0);
    },
  };
}
