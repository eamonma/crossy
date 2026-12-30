// An invitation as a notification (PROTOCOL.md section 12d, "Notifications"; DESIGN.md D39). The API says
// who is asked, in what words, and which phones are theirs, and this sends it.
import {
  crewNotification,
  crewNotificationForAndroid,
  crewNotificationForWeb,
} from "@crossy/protocol";
import type { InvitationToSend } from "@crossy/protocol";
import { isId, readDevices, sendToPhones } from "./phones";
import type { Named, PhoneSenders, PhonesPushed } from "./phones";

export function sendInvitation(
  senders: PhoneSenders,
  invitation: InvitationToSend,
  devices: readonly Named[],
  now: () => number = Date.now,
): Promise<PhonesPushed> {
  const { expiresAt, ...apple } = crewNotification(invitation);
  const google = crewNotificationForAndroid(invitation);
  const web = (site: string) => crewNotificationForWeb(invitation, site);
  return sendToPhones(
    senders,
    { what: "invitation", apple, google, web, expiresAt },
    devices,
    now,
  );
}

/**
 * The API's request: one invitation with its words, and the devices it goes to. Null if any of it is not,
 * but for a device that cannot be read, which is null by itself.
 */
export function readInvitationPush(raw: unknown): {
  readonly invitation: InvitationToSend;
  readonly devices: readonly Named[];
} | null {
  if (typeof raw !== "object" || raw === null) return null;
  const {
    invitationId,
    kind,
    crewId,
    gameId,
    waitingRoomId = null,
    askedAt,
    title,
    body,
    devices,
  } = raw as Record<string, unknown>;
  if (!isId(invitationId) || !isId(crewId)) return null;
  if (kind !== "puzzle" && kind !== "wait" && kind !== "crew") return null;
  if (kind === "puzzle" ? !isId(gameId) : gameId !== null) return null;
  if (kind === "wait" ? !isId(waitingRoomId) : waitingRoomId !== null)
    return null;
  if (typeof askedAt !== "string" || Number.isNaN(Date.parse(askedAt)))
    return null;
  if (typeof title !== "string" || title === "") return null;
  if (body !== null && typeof body !== "string") return null;
  const named = readDevices(devices);
  if (named === null || named.length === 0) return null;
  return {
    invitation: {
      invitationId,
      kind,
      crewId,
      gameId: gameId as string | null,
      ...(kind === "wait" && { waitingRoomId: waitingRoomId as string }),
      askedAt,
      title,
      body,
    },
    devices: named,
  };
}
