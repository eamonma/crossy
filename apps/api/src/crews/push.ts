// Telling people's phones of an invitation: the two ports, and the request that asks the session to send
// one (DESIGN.md section 6, D39). Apple's key and Google's are the session's. A failure is a count and never a throw: a
// notification that is lost costs nothing else.
import type {
  Device,
  InvitationKind,
  InvitationToSend,
} from "@crossy/protocol";

/** Longer than this and it is not known what happened. The session gives them less. */
export const PUSH_WAIT_MS = 10_000;

/** What became of one notification. */
export interface Pushed {
  readonly sent: number;
  readonly failed: number;
  /** Tokens Apple or Google says are gone. */
  readonly dead: readonly string[];
}

/** The port `notifying.ts` sends through. Never rejects. */
export interface InvitationPush {
  send(
    invitation: InvitationToSend,
    devices: readonly Device[],
  ): Promise<Pushed>;
}

/** An invitation that has just been written, and whose it is. */
export interface Written {
  readonly id: string;
  readonly userId: string;
  readonly kind: InvitationKind;
}

export interface InvitationNotifier {
  /** Tell these people's phones. Returns at once, and never throws. */
  written(invitations: readonly Written[]): void;
  /** Send what is still waiting now. Resolves when nothing is under way. */
  settled(): Promise<void>;
  /** The same, for a process that is stopping: it does not wait long. */
  stop(): Promise<void>;
}

export interface SessionPushConfig {
  /** Session service base URL on the provider's private network. */
  readonly baseUrl: string;
  readonly bearer: string;
  readonly fetchImpl?: typeof fetch;
}

/** Ask the session to send something to these phones. Never rejects. */
export async function pushBySession(
  { baseUrl, bearer, fetchImpl = fetch }: SessionPushConfig,
  path: string,
  what: object,
  devices: readonly Device[],
): Promise<Pushed> {
  const lost: Pushed = { sent: 0, failed: devices.length, dead: [] };
  try {
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ ...what, devices }),
      signal: AbortSignal.timeout(PUSH_WAIT_MS),
    });
    return res.ok ? (readPushed(await res.json(), devices) ?? lost) : lost;
  } catch {
    return lost;
  }
}

export const createHttpInvitationPush = (
  config: SessionPushConfig,
): InvitationPush => ({
  send: (invitation, devices) =>
    pushBySession(config, "/internal/push/invitation", invitation, devices),
});

/** Null for an answer from a session that does not know the route. */
function readPushed(body: unknown, devices: readonly Device[]): Pushed | null {
  const { sent, failed, dead } = (body ?? {}) as Partial<Pushed>;
  if (typeof sent !== "number" || typeof failed !== "number") return null;
  if (!Array.isArray(dead)) return null;
  const asked = devices.map(({ token }) => token);
  return { sent, failed, dead: asked.filter((token) => dead.includes(token)) };
}
