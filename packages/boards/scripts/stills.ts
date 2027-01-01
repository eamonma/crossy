// The looks as pictures, to judge them by: each at a few moments, by day and by night, on a large grid and a small
// one. `pnpm --filter @crossy/boards stills <folder>` writes SVG files.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cutStrip, lengthOf, timed } from "../src/index";
import { current, windowBox } from "../src/looks/index";
import { FIFTEEN, FIVE } from "../src/grids.test-util";
import { MAKERS } from "../src/makers.test-util";
import { artSvg, momentSvg } from "../src/svg.test-util";

const out = process.argv[2];
if (out === undefined) throw new Error("say where the pictures go");
mkdirSync(out, { recursive: true });

const LOOKS = { current, "window-box": windowBox, makers: () => MAKERS };
for (const [name, look] of Object.entries(LOOKS))
  for (const [size, grid] of Object.entries({ 15: FIFTEEN, 5: FIVE })) {
    // What the maker drew is for one grid.
    if (name === "makers" && grid !== FIFTEEN) continue;
    const strip = timed(look(grid));
    const { art } = cutStrip(strip);
    const over = Math.max(
      0,
      ...strip.boards.flatMap(({ things = {} }) =>
        Object.values(things).map(({ frame }) => -(frame?.y ?? 0)),
      ),
    );
    for (const light of ["day", "night"] as const) {
      const write = (at: string, svg: string): void =>
        writeFileSync(join(out, `${name}-${size}-${light}-${at}.svg`), svg);
      const shown = { over, letters: !process.argv.includes("--bare") };
      write("solving", artSvg(art!, grid, light, shown));
      for (const part of [0.2, 0.4, 0.6, 1])
        write(
          String(part * 100).padStart(3, "0"),
          momentSvg(strip, grid, lengthOf(strip) * part, light, shown),
        );
    }
  }
