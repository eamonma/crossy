// An invitation as a phone's notification (PROTOCOL.md section 12d, "Notifications"), pinned by
// vectors/crews/notification.json. The API chooses the words, the session sends this, and a phone reads it.
//
// INV-6: it says what a card on home says, and has no field for a letter, a clue or a room's invite code.
import { at } from "./order";
import type { InvitationKind } from "./state";
import { webNotification } from "../web-push";
import type { WebNotificationSent } from "../web-push";

/** The two buttons under it, Join and Not now, which each app names for itself. */
export const INVITATION_CATEGORY = "INVITATION";

/**
 * The same two buttons, for a puzzle being made. A category of its own so that an iPhone build from
 * before it, which does not know the category, shows the words with no buttons and opens the app.
 */
export const WAIT_INVITATION_CATEGORY = "WAIT_INVITATION";

export type InvitationCategory =
  typeof INVITATION_CATEGORY | typeof WAIT_INVITATION_CATEGORY;

const HOUR_MS = 60 * 60_000;
/** How long after it was asked a notification is still worth delivering. */
const WORTH_MS: Readonly<Record<InvitationKind, number>> = {
  puzzle: 4 * HOUR_MS,
  wait: 4 * HOUR_MS,
  crew: 24 * HOUR_MS,
};

export interface InvitationToSend {
  readonly invitationId: string;
  readonly kind: InvitationKind;
  readonly crewId: string;
  /** Null for a question and for a puzzle being made. */
  readonly gameId: string | null;
  /** A puzzle being made's. Absent or null for the other two kinds. */
  readonly waitingRoomId?: string | null;
  readonly askedAt: string;
  readonly title: string;
  /** Null for no second line. */
  readonly body: string | null;
}

export interface CrewNotificationSent {
  /** One invitation is one notification on a phone, however often it is sent. */
  readonly collapseId: string;
  readonly expiresAt: string;
  readonly payload: CrewNotificationPayload;
}

export interface CrewNotificationPayload {
  readonly aps: {
    readonly alert: { readonly title: string; readonly body?: string };
    readonly sound: "default";
    readonly category: InvitationCategory;
    readonly "thread-id": string;
  };
  readonly invitation: {
    readonly id: string;
    readonly kind: InvitationKind;
    readonly crewId: string;
    readonly gameId?: string;
    readonly waitingRoomId?: string;
  };
}

const expiresAt = ({ kind, askedAt }: InvitationToSend): string =>
  new Date(at(askedAt) + WORTH_MS[kind]).toISOString();

export function crewNotification(
  invitation: InvitationToSend,
): CrewNotificationSent {
  const { invitationId, kind, crewId, gameId, title, body } = invitation;
  const waitingRoomId = invitation.waitingRoomId ?? null;
  return {
    collapseId: invitationId,
    expiresAt: expiresAt(invitation),
    payload: {
      aps: {
        alert: { title, ...(body === null ? {} : { body }) },
        sound: "default",
        category:
          kind === "wait" ? WAIT_INVITATION_CATEGORY : INVITATION_CATEGORY,
        "thread-id": crewId,
      },
      invitation: {
        id: invitationId,
        kind,
        crewId,
        ...(gameId === null ? {} : { gameId }),
        ...(waitingRoomId === null ? {} : { waitingRoomId }),
      },
    },
  };
}

/**
 * An Android phone's message: data, which its app draws. Firebase takes only text for a value, and an app
 * tells one notification from another by `id`.
 */
export interface CrewNotificationForAndroid {
  readonly expiresAt: string;
  readonly data: {
    /** What the message is about. An app does nothing with one it does not know. */
    readonly about: "invitation";
    readonly id: string;
    readonly kind: InvitationKind;
    readonly crewId: string;
    readonly gameId?: string;
    readonly waitingRoomId?: string;
    readonly title: string;
    readonly body?: string;
  };
}

export function crewNotificationForAndroid(
  invitation: InvitationToSend,
): CrewNotificationForAndroid {
  const { title, body } = invitation;
  return {
    expiresAt: expiresAt(invitation),
    data: {
      about: "invitation",
      ...crewNotification(invitation).payload.invitation,
      title,
      ...(body === null ? {} : { body }),
    },
  };
}

/** The same in a browser, pinned by vectors/web-push. `site` is the website's own address. */
export function crewNotificationForWeb(
  invitation: InvitationToSend,
  site: string,
): WebNotificationSent {
  const { invitationId, title, body } = invitation;
  return webNotification(site, {
    id: invitationId,
    title,
    body,
    sounds: true,
    expiresAt: expiresAt(invitation),
    data: {
      about: "invitation",
      ...crewNotification(invitation).payload.invitation,
    },
  });
}
