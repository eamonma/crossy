// An invitation as a phone's notification (PROTOCOL.md section 12d, "Notifications"), pinned by
// vectors/crews/notification.json. The API chooses the words, the session sends this, and a phone reads it.
//
// INV-6: it says what a card on home says, and has no field for a letter, a clue or a room's invite code.
import { at } from "./order";
import type { InvitationKind } from "./state";

/** The two buttons under it, Join and Not now, which each app names for itself. */
export const INVITATION_CATEGORY = "INVITATION";

const HOUR_MS = 60 * 60_000;
/** How long after it was asked a notification is still worth delivering. */
const WORTH_MS: Readonly<Record<InvitationKind, number>> = {
  puzzle: 4 * HOUR_MS,
  crew: 24 * HOUR_MS,
};

export interface InvitationToSend {
  readonly invitationId: string;
  readonly kind: InvitationKind;
  readonly crewId: string;
  /** Null for a question. */
  readonly gameId: string | null;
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
    readonly category: typeof INVITATION_CATEGORY;
    readonly "thread-id": string;
  };
  readonly invitation: {
    readonly id: string;
    readonly kind: InvitationKind;
    readonly crewId: string;
    readonly gameId?: string;
  };
}

export function crewNotification(
  invitation: InvitationToSend,
): CrewNotificationSent {
  const { invitationId, kind, crewId, gameId, askedAt, title, body } =
    invitation;
  return {
    collapseId: invitationId,
    expiresAt: new Date(at(askedAt) + WORTH_MS[kind]).toISOString(),
    payload: {
      aps: {
        alert: { title, ...(body === null ? {} : { body }) },
        sound: "default",
        category: INVITATION_CATEGORY,
        "thread-id": crewId,
      },
      invitation: {
        id: invitationId,
        kind,
        crewId,
        ...(gameId === null ? {} : { gameId }),
      },
    },
  };
}
