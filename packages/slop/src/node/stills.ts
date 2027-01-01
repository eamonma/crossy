// The stills that a director is shown, drawn here with the faces beside this file (OFL) and no other, so a sheet
// never depends on what a machine has. Off the thread that holds the leases.
import { fileURLToPath } from "node:url";
import { renderAsync } from "@resvg/resvg-js";
import { sheetSvg } from "../ending/sheet";
import type { StillsPort } from "../ports";

const FACES = [
  "SchibstedGrotesk-500-normal",
  "SchibstedGrotesk-600-normal",
  "Newsreader-500-normal",
  "Newsreader-500-italic",
  "GeistMono-500-normal",
  "Anton",
  "BowlbyOne",
].map((name) => fileURLToPath(new URL(`./faces/${name}.ttf`, import.meta.url)));

/** An SVG as a PNG, at its own size. */
export const pngOf = async (svg: string): Promise<Buffer> =>
  (
    await renderAsync(svg, {
      font: {
        loadSystemFonts: false,
        fontFiles: FACES,
        defaultFontFamily: "Schibsted Grotesk",
      },
    })
  ).asPng();

export const stills: StillsPort = {
  async draw(show, rows) {
    try {
      return { png: (await pngOf(sheetSvg(show, rows))).toString("base64") };
    } catch {
      return null;
    }
  },
};
