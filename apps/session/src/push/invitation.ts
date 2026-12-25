// An invitation as a notification (PROTOCOL.md section 12d, "Notifications"; DESIGN.md D39). The API says
// who is asked, in what words, and which phones are theirs, and this sends it to Apple. Nothing here is
// looked up or kept, and nothing that was sent is logged: a code and a count.
import { DEVICES_MAX, crewNotification, readDevice } from "@crossy/protocol";
import type { Device, InvitationToSend } from "@crossy/protocol";
import type { ApnsAdapter } from "./apns";

/** How long Apple has to answer one attempt. There are two at most, and the API waits ten seconds. */
export const ATTEMPT_WAIT_MS = 4_000;

/** The answer to the API. A phone in neither count is in `dead`. */
export interface InvitationPushed {
  readonly sent: number;
  readonly failed: number;
  /** Tokens Apple says are gone, for the API to forget. */
  readonly dead: readonly string[];
}

export async function sendInvitation(
  adapter: Pick<ApnsAdapter, "alert">,
  invitation: InvitationToSend,
  devices: readonly Device[],
): Promise<InvitationPushed> {
  const { payload, collapseId, expiresAt } = crewNotification(invitation);
  const body = JSON.stringify(payload);
  const expiration = Math.floor(Date.parse(expiresAt) / 1000);
  const results = await Promise.all(
    devices.map((device) =>
      adapter.alert(
        { ...device, body, collapseId, expiration },
        ATTEMPT_WAIT_MS,
      ),
    ),
  );
  const failures = new Map<string, number>();
  for (const result of results)
    if (result.as === "failed")
      failures.set(result.why, (failures.get(result.why) ?? 0) + 1);
  if (failures.size > 0)
    console.error(
      `invitation push failed: ${[...failures].map(([why, n]) => `${why}: ${n}`).join(", ")}`,
    );
  return {
    sent: results.filter(({ as }) => as === "sent").length,
    failed: results.filter(({ as }) => as === "failed").length,
    dead: devices.flatMap(({ token }, i) =>
      results[i]!.as === "dead" ? [token] : [],
    ),
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const isId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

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
