// Whether an ask reaches a phone, and whether it makes a sound there (PROTOCOL.md section 12h, "Mute" and
// "Sound"), pinned by vectors/asks/phone.json. Pure: the clock is data. None of it is ever visible to
// whoever asked.
import { at } from "../crews/order";
import type { CrewInvitations } from "../crews/quiet";

/** How long after an ask that sounded the next ones from the same room make no sound. */
export const ASK_QUIET_MS = 5 * 60_000;

export interface AskMuting {
  /** They muted this room. */
  readonly room: boolean;
  /** Their own switch for the room's crew. Null when it has none, or they are not in it. */
  readonly crew: CrewInvitations | null;
  readonly inRoom: boolean;
  /** Their switches for the crews they share with whoever asked. */
  readonly shared: readonly CrewInvitations[];
}

/** A crew that went quiet by itself mutes nothing: its person did not choose that. */
export const askMuted = ({ room, crew, inRoom, shared }: AskMuting): boolean =>
  room ||
  crew === "muted" ||
  (!inRoom && shared.length > 0 && shared.every((one) => one === "muted"));

/** `soundedAt` is the last ask from this room to this person that sounded. */
export const askSounds = (soundedAt: string | null, now: string): boolean =>
  soundedAt === null || at(now) - at(soundedAt) >= ASK_QUIET_MS;
