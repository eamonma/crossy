// The website's shortcuts as the help reads them (help/shortcuts.json): an id, and its ways to be pressed on
// one line. Packages never import an app, so the list goes to them as a file.
import { fileURLToPath } from "node:url";
import { SHORTCUTS } from "./catalog";
import type { Chord } from "./chords";

export const HELP_SHORTCUTS = fileURLToPath(
  new URL("../../../../help/shortcuts.json", import.meta.url),
);

const keysOf = ({ mod, shift, key }: Chord): string =>
  [...(mod ? ["Mod"] : []), ...(shift ? ["Shift"] : []), key].join("+");

export const shortcutsForHelp = (): string => {
  const ways = SHORTCUTS.map(({ id, chords }) => [
    id,
    chords
      .filter((chord) => chord.alias !== true)
      .map(keysOf)
      .join(" | "),
  ]);
  return `${JSON.stringify(Object.fromEntries(ways), null, 2)}\n`;
};
