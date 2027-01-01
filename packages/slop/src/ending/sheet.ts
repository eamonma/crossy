// A show in stills on one sheet, as whoever directs it is shown it: twenty of them, from just before anything
// happens to the board on its way home, each with its time.
import type { Show } from "@crossy/protocol/stage";
import { openStage, sceneSvg } from "@crossy/stage";
import type { Light } from "@crossy/stage";

const STILLS = 20;
const ACROSS = 5;
const SIDE = 300;
const GAP = 6;
const LABEL = 20;

/** In seconds. The last is as everything goes back. */
export const timesOf = ({ home }: Show): readonly number[] =>
  Array.from(
    { length: STILLS },
    (_, i) => 0.9 + ((home - 0.8) * i) / (STILLS - 1.8),
  );

export const SHEET_WIDE = ACROSS * SIDE + (ACROSS - 1) * GAP;

export function sheetSvg(
  show: Show,
  rows: readonly string[],
  light: Light = "day",
): string {
  const stage = openStage(show, rows);
  const tall = Math.round((SIDE * rows.length) / rows[0]!.length) + LABEL;
  const down = Math.ceil(STILLS / ACROSS);
  const height = down * tall + (down - 1) * GAP;
  const stills = timesOf(show).map((time, i) => {
    const x = (i % ACROSS) * (SIDE + GAP);
    const y = Math.floor(i / ACROSS) * (tall + GAP);
    const still = sceneSvg(stage.at(time * 1000), rows, { light, id: `s${i}` });
    // Each in a window of its own, so that what leaves the board is not on its neighbor.
    return `<text x="${x + 2}" y="${y + 15}" font-family="Schibsted Grotesk" font-weight="500" font-size="15" fill="${light === "day" ? "#1c1a17" : "#f1eee6"}">${time.toFixed(1)} s</text>${still.replace(
      "<svg ",
      `<svg x="${x}" y="${y + LABEL}" width="${SIDE}" height="${tall - LABEL}" `,
    )}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_WIDE}" height="${height}" viewBox="0 0 ${SHEET_WIDE} ${height}"><rect width="100%" height="100%" fill="${light === "day" ? "#f3f1ea" : "#121116"}"/>${stills.join("")}</svg>`;
}
