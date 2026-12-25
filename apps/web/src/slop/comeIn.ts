// Into a waiting room by its id, which is what joining a crew's puzzle answers with while the puzzle is
// being made (PROTOCOL.md section 12d, "A puzzle being made"). Its address is its link's, so the link is
// read first. A leaf that a page outside Slop may import: no art and no style comes with it.
import { Copy } from "@crossy/copy/web";
import { tokenOf } from "./api";
import type { SlopApi } from "./api";
import { remember } from "./lately";
import { sayWhyNot } from "./say";

export type CameIn =
  | { readonly token: string }
  /** The puzzle has landed since. */
  | { readonly gameId: string }
  /** Why it did not open, in words. */
  | { readonly refused: string };

export async function comeIn(
  api: Pick<SlopApi, "room">,
  you: string,
  roomId: string,
): Promise<CameIn> {
  const answer = await api.room(roomId);
  if (!answer.ok) return { refused: sayWhyNot(answer) };
  // Asked for with no tag, so there is one.
  const wait = answer.value.wait!;
  if (wait.gameId !== null) return { gameId: wait.gameId };
  const token = tokenOf(wait.link);
  if (token === null) return { refused: Copy.common.errors.unknown };
  remember(you, { roomId, token, mine: wait.host === you });
  return { token };
}
