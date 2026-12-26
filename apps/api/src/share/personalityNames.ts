// A personality's name on the server's share card (design/post-game/PERSONALITIES.md): the wire's name
// key ("wanderer.name", vectors/endgame/personalities/keys.json) onto the catalog's words. The names
// ship to the server for this and nothing else does. This module holds no English.
import { Copy } from "@crossy/copy/server";

const NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(Copy.personality).map(([stem, { name }]) => [
    `${stem}.name`,
    name,
  ]),
);

/** The name, or null for a key this build does not know: the card then credits the person alone. */
export function personalityNameOf(key: string): string | null {
  return Object.hasOwn(NAMES, key) ? NAMES[key]! : null;
}
