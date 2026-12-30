// An ask as a phone's notification (PROTOCOL.md section 12h, "On a phone"), pinned by
// vectors/asks/notification.json. The API chooses the words, the session sends this, and a phone reads it.
//
// INV-6: it says who asked and shows the clue. It has no field for a letter, a pattern of a word or a
// room's invite code.
import { at } from "../crews/order";
import { webNotification } from "../web-push";
import type { WebNotificationSent } from "../web-push";
import type { ClueRef } from "./wire";

/** Its button mutes the room. An app from before it does not know the category and shows no button. */
export const ASK_CATEGORY = "CLUE_ASK";

/** How long after it was asked a notification is still worth delivering. */
export const ASK_WORTH_MS = 4 * 60 * 60_000;

/** The most of a clue a phone is sent, in code points. */
export const ASK_LINE_MAX = 120;

/** The clue's words for the second line, cut at a word when they are long. Null when there are none. */
export function askLine(text: string): string | null {
  const line = text.replace(/\s+/g, " ").trim();
  if (line === "") return null;
  const characters = [...line];
  if (characters.length <= ASK_LINE_MAX) return line;
  // One more than fits beside the ellipsis, so that a word ending exactly there is kept.
  const room = characters.slice(0, ASK_LINE_MAX).join("");
  const space = room.lastIndexOf(" ");
  const cut =
    space === -1
      ? characters.slice(0, ASK_LINE_MAX - 1).join("")
      : room.slice(0, space);
  return `${cut.replace(/[\s,:;]+$/, "")}…`;
}

export interface AskToSend {
  readonly gameId: string;
  readonly clue: ClueRef;
  readonly askedAt: string;
  readonly title: string;
  /** Null for no second line. */
  readonly body: string | null;
  readonly sounds: boolean;
}

export interface AskSent {
  /** One room is one notification on a phone: the last ask from it. */
  readonly collapseId: string;
  readonly expiresAt: string;
  readonly payload: AskPayload;
}

export interface AskPayload {
  readonly aps: {
    readonly alert: { readonly title: string; readonly body?: string };
    readonly sound?: "default";
    /** `passive` neither sounds nor lights the screen. */
    readonly "interruption-level": "active" | "passive";
    readonly category: typeof ASK_CATEGORY;
    readonly "thread-id": string;
  };
  readonly ask: { readonly gameId: string; readonly clue: ClueRef };
}

const expiresAt = ({ askedAt }: AskToSend): string =>
  new Date(at(askedAt) + ASK_WORTH_MS).toISOString();

export function askNotification(ask: AskToSend): AskSent {
  const { gameId, clue, title, body, sounds } = ask;
  return {
    collapseId: gameId,
    expiresAt: expiresAt(ask),
    payload: {
      aps: {
        alert: { title, ...(body === null ? {} : { body }) },
        ...(sounds ? { sound: "default" } : {}),
        "interruption-level": sounds ? "active" : "passive",
        category: ASK_CATEGORY,
        "thread-id": gameId,
      },
      ask: { gameId, clue },
    },
  };
}

/** An Android phone's message: data, which its app draws, and only text for a value. */
export interface AskForAndroid {
  readonly expiresAt: string;
  readonly data: {
    readonly about: "ask";
    /** What an app tells one of these notifications from another by. */
    readonly gameId: string;
    readonly number: string;
    readonly direction: ClueRef["direction"];
    /** When it was asked. Firebase does not keep messages in order. */
    readonly at: string;
    readonly sound: "on" | "off";
    readonly title: string;
    readonly body?: string;
  };
}

export function askNotificationForAndroid(ask: AskToSend): AskForAndroid {
  const { gameId, clue, askedAt, title, body, sounds } = ask;
  return {
    expiresAt: expiresAt(ask),
    data: {
      about: "ask",
      gameId,
      number: String(clue.number),
      direction: clue.direction,
      at: askedAt,
      sound: sounds ? "on" : "off",
      title,
      ...(body === null ? {} : { body }),
    },
  };
}

/** The same in a browser, pinned by vectors/web-push. `site` is the website's own address. */
export function askNotificationForWeb(
  ask: AskToSend,
  site: string,
): WebNotificationSent {
  const { gameId, clue, askedAt, title, body, sounds } = ask;
  return webNotification(site, {
    id: gameId,
    title,
    body,
    sounds,
    expiresAt: expiresAt(ask),
    data: { about: "ask", gameId, clue, at: askedAt },
  });
}
