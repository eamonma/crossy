// An invitation as a notification (PROTOCOL.md section 12d, "Notifications"; DESIGN.md D39). The API says
// who is asked, in what words, and which phones are theirs, and this sends it.
import {
  DEVICES_MAX,
  crewNotification,
  crewNotificationForAndroid,
  readDevice,
} from "@crossy/protocol";
import type { Device, InvitationToSend } from "@crossy/protocol";
import { isId, sendToPhones } from "./phones";
import type { PhoneSenders, PhonesPushed } from "./phones";

export function sendInvitation(
  senders: PhoneSenders,
  invitation: InvitationToSend,
  devices: readonly Device[],
  now: () => number = Date.now,
): Promise<PhonesPushed> {
  const { expiresAt, ...apple } = crewNotification(invitation);
  const google = crewNotificationForAndroid(invitation);
  return sendToPhones(
    senders,
    { what: "invitation", apple, google, expiresAt },
    devices,
    now,
  );
}

/** The API's request: one invitation with its words, and up to ten phones. Null if any of it is not. */
export function readInvitationPush(raw: unknown): {
  readonly invitation: InvitationToSend;
  readonly devices: readonly Device[];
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
  if (!Array.isArray(devices)) return null;
  const phones = devices.map(readDevice);
  if (phones.length === 0 || phones.length > DEVICES_MAX) return null;
  if (phones.includes(null)) return null;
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
    devices: phones as Device[],
  };
}
