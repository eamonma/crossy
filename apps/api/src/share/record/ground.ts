// What a shared picture lies on and how it is lit. It is apart from the drawing (draw.ts) because the page behind the link
// is made on the thread that answers requests, and that thread loads no rasterizer for this and no HarfBuzz.
import { Bed, light } from "@crossy/long-player";
import type { Held } from "@crossy/long-player";
import { BRAND } from "@crossy/share-card";

/** How the light has it: lying a little turned and tipped, so that the sheen runs across the record. */
export const HELD: Held = { turn: -0.42, tip: -0.26 };
/**
 * On a dark ground only the table is dark, and what is on it is lit as by day: everybody keeps the colour they have on a
 * light one. The crew's night is for a room with the lights off, and in a chat it comes out grey.
 */
export const tableOf = (dark: boolean): string | undefined =>
  dark ? BRAND.observatory : undefined;
/** The colour the bare table comes out as, `#rrggbb`: a page that shows a picture has that for its own ground. */
export function groundOf(dark: boolean): string {
  const side = 32;
  const bed = new Bed({
    ...{ wide: side, tall: side, k: 1, from: [0, 0], dark: false },
    table: tableOf(dark),
  });
  const rgb = light(bed.baked(), {
    ...{ held: HELD, dark: false, k: 1, record: [0, 0] },
  });
  const middle = ((side / 2) * side + side / 2) * 3;
  return `#${Buffer.from(rgb.slice(middle, middle + 3)).toString("hex")}`;
}
