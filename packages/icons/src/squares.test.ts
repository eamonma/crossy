// The three platforms draw one set of shapes: what the phones hold is what the source writes.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { ANDROID_DIR, files, IOS_DIR } from "./files";
import { SQUARES } from "./squares";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("the phones' files", () => {
  test("are the ones the source writes (pnpm icons:gen)", () => {
    for (const [path, text] of files())
      expect(readFileSync(join(ROOT, path), "utf8"), path).toBe(text);
  });

  test("hold no drawing the source has dropped", () => {
    const written = [...files().keys()];
    const kept = (dir: string, mine: RegExp): string[] =>
      existsSync(join(ROOT, dir))
        ? readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
            .filter((name) => mine.test(name))
            .map((name) => `${dir}/${name}`)
        : [];
    expect(written).toEqual(
      expect.arrayContaining([
        ...kept(IOS_DIR, /\.(svg|json)$/),
        ...kept(ANDROID_DIR, /^squares_.*\.xml$/),
      ]),
    );
  });

  test("carry each shape unchanged", () => {
    const all = files();
    expect(
      all.get(`${IOS_DIR}/squares.puzzles.symbolset/squares.puzzles.svg`),
    ).toContain(`d="${SQUARES.puzzles}"`);
    expect(all.get(`${ANDROID_DIR}/squares_puzzles.xml`)).toContain(
      `android:pathData="${SQUARES.puzzles}"`,
    );
  });
});

describe("the shapes", () => {
  // Android's vector reader and the symbol compiler both want plain path data.
  test.each(Object.entries(SQUARES))("%s is one plain filled path", (_, d) => {
    expect(d).toMatch(/^M[-\d. MmLlHhVvAaZz]+z$/);
  });
});
