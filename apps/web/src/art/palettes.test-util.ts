// Every palette's own board, by day and by night, as TOKENS.md has them: for tests alone.
import { readFileSync } from "node:fs";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../scripts/ds-theme";
import { PALETTES, PALETTE_MODES } from "../ui/themeModel";
import type { Rgb } from "./veil";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));
export const BOARDS = PALETTES.flatMap((palette) =>
  PALETTE_MODES[palette].map((mode) => {
    const scope = scopeOf(decls, mode, palette);
    const read = (name: string): Rgb => {
      const value = scope.get(name)!;
      const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
      if (ref !== undefined) return read(ref);
      const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
      if (hex === undefined) throw new Error(`${name}: ${value}`);
      return [0, 2, 4].map((i) =>
        parseInt(hex.slice(i, i + 2), 16),
      ) as unknown as Rgb;
    };
    return {
      name: `${palette}, ${mode}`,
      mode,
      square: read("--cell-default"),
      letter: read("--letter"),
      block: read("--cell-block"),
      read,
    };
  }),
);
