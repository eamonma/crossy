// An ask about a clue (PROTOCOL.md section 12h; DESIGN.md D45): told to the person asked on every connection
// they have to the room, and sent to their phones too unless they are at one of those connections. A laptop
// left open on a room does not keep a phone silent. The API says who asked whom, in what words, and which
// phones may be sent it, which is none for somebody who muted it. The session alone knows who is there.
import {
  DEVICES_MAX,
  askNotification,
  askNotificationForAndroid,
  readAskRequest,
  readDevice,
} from "@crossy/protocol";
import type { AskToSend, Device } from "@crossy/protocol";
import type { GameActor } from "../actor";
import { isId, sendToPhones } from "./phones";
import type { PhoneSenders, PhonesPushed } from "./phones";

export interface AskToTell {
  /** The person asked. */
  readonly userId: string;
  /** Whoever asked. */
  readonly by: string;
  readonly ask: AskToSend;
  /** The clue was filled in when they asked. No phone is told it. */
  readonly wasFilled: boolean;
  readonly devices: readonly Device[];
}

export interface AskTold extends PhonesPushed {
  /** They have the room open and were told there. */
  readonly told: boolean;
}

const NOBODY: AskTold = { told: false, sent: 0, failed: 0, dead: [] };

/** `actor` is the room's if it is awake. One that sleeps has nobody in it, and is not woken. */
export async function tellAsk(
  actor: GameActor | null,
  senders: PhoneSenders,
  { userId, by, ask, wasFilled, devices }: AskToTell,
  now: () => number = Date.now,
): Promise<AskTold> {
  // It ended since the API looked (INV-4).
  if (actor !== null && actor.boardFacts().status !== "ongoing") return NOBODY;
  // INV-6: which clue, and not its words. An app has the puzzle.
  const { clue, askedAt } = ask;
  const { told, atHand } = actor?.tellPerson(userId, {
    type: "asked",
    by,
    clue,
    askedAt,
    wasFilled,
  }) ?? { told: false, atHand: false };
  if (atHand) return { ...NOBODY, told };
  const { expiresAt, ...apple } = askNotification(ask);
  const google = askNotificationForAndroid(ask);
  const pushed = await sendToPhones(
    senders,
    { what: "ask", apple, google, expiresAt },
    devices,
    now,
  );
  return { told, ...pushed };
}

/** The API's request about one room. Null if any of it is not. No phones is right: they muted it. */
export function readAskToTell(gameId: string, raw: unknown): AskToTell | null {
  // The person asked and the clue are read as the route's own body was.
  const asked = readAskRequest(raw);
  if (asked === null || !isId(gameId) || !isId(asked.userId)) return null;
  const { by, askedAt, title, body, sounds, devices, wasFilled } =
    raw as Record<string, unknown>;
  if (!isId(by) || typeof sounds !== "boolean") return null;
  // An API from before a filled clue could be asked about does not say.
  if (wasFilled !== undefined && typeof wasFilled !== "boolean") return null;
  if (typeof askedAt !== "string" || Number.isNaN(Date.parse(askedAt)))
    return null;
  if (typeof title !== "string" || title === "") return null;
  if (body !== null && typeof body !== "string") return null;
  if (!Array.isArray(devices) || devices.length > DEVICES_MAX) return null;
  const phones = devices.map(readDevice);
  if (phones.includes(null)) return null;
  return {
    userId: asked.userId,
    by,
    ask: { gameId, clue: asked.clue, askedAt, title, body, sounds },
    wasFilled: wasFilled ?? false,
    devices: phones as Device[],
  };
}
