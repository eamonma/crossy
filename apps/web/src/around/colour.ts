// Your colour in a room: which ones are free, and changing to one (PROTOCOL.md section 12g). The server
// says what is free, since a colour can be held by somebody of the room's crew who is not here.
import { readRoomColour, wireColorForSlot } from "@crossy/protocol";
import type { RoomColour } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";
import { IDENTITY_ROSTER } from "../ui/identityRoster";

export interface RoomApi {
  readonly apiBase: string;
  readonly gameId: string;
  readonly bearer: Bearer;
}

const at = ({ apiBase, gameId }: RoomApi): string =>
  `${apiBase}/games/${gameId}/colour`;

/** Your colour and the free ones, or null when nobody could say, a server from before this included. */
export async function askColour(api: RoomApi): Promise<RoomColour | null> {
  try {
    const res = await authedFetch(api.bearer, at(api));
    return res.ok ? readRoomColour(await res.json()) : null;
  } catch {
    return null;
  }
}

export type Changed =
  | { readonly colour: RoomColour }
  /** Somebody has it. What is free now comes with it. */
  | { readonly taken: RoomColour }
  /** Nothing changed, and nothing is known of why. */
  | "failed";

export async function changeColour(
  api: RoomApi,
  slot: number,
): Promise<Changed> {
  try {
    const res = await authedFetch(api.bearer, at(api), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slot }),
    });
    const body: unknown = await res.json();
    const colour = readRoomColour(body);
    if (colour === null) return "failed";
    return res.ok ? { colour } : { taken: colour };
  } catch {
    return "failed";
  }
}

/** The colour as the room's wire has it, for the page's own store until the room says the same. */
export const wireOf = (userId: string, slot: number): string =>
  wireColorForSlot(userId, slot);

const key = (slot: number): string => IDENTITY_ROSTER[slot]?.name ?? "slate";
/** A colour in a sentence, and on its own. */
export const colourName = (slot: number): string =>
  Copy.room.colour.name({ colour: key(slot) });
export const colourTitle = (slot: number): string =>
  Copy.room.colour.title({ colour: key(slot) });
