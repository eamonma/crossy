// The piece's files, by the address the build gives each. Every screen of the website takes them from the one
// folder (packages/finish-sound/sounds), and always all of them, so what is fetched says nothing of a puzzle.
import n67 from "@crossy/finish-sound/sounds/67.mp3?url";
import n69 from "@crossy/finish-sound/sounds/69.mp3?url";
import n72 from "@crossy/finish-sound/sounds/72.mp3?url";
import n74 from "@crossy/finish-sound/sounds/74.mp3?url";
import n76 from "@crossy/finish-sound/sounds/76.mp3?url";
import n79 from "@crossy/finish-sound/sounds/79.mp3?url";
import n81 from "@crossy/finish-sound/sounds/81.mp3?url";
import n84 from "@crossy/finish-sound/sounds/84.mp3?url";
import n86 from "@crossy/finish-sound/sounds/86.mp3?url";
import n88 from "@crossy/finish-sound/sounds/88.mp3?url";
import chords from "@crossy/finish-sound/sounds/chords.mp3?url";

export const CHORDS = chords;
/** Each note's file, by the note. */
export const NOTE_FILES: ReadonlyMap<number, string> = new Map([
  [67, n67],
  [69, n69],
  [72, n72],
  [74, n74],
  [76, n76],
  [79, n79],
  [81, n81],
  [84, n84],
  [86, n86],
  [88, n88],
]);
