import { describe, expect, it } from "vitest";
import { readShow } from "@crossy/stage";
import { ROWS } from "../testBoard";
import { pngOf, stills } from "./stills";

/** Width and height, from a PNG's first chunk. */
const sizeOf = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe("stills drawn on the server", () => {
  it("are one PNG that a model can take", async () => {
    const show = readShow({
      home: 5,
      events: [{ at: 1, who: "letters", paper: 1 }],
    })!;
    const picture = (await stills.draw(show, ROWS))!;
    const png = Buffer.from(picture.png, "base64");
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect(sizeOf(png)).toEqual([1524, 1298]);
    expect(png.length).toBeLessThan(2 << 20);
  });

  it("have the faces they need, and none of the machine's", async () => {
    const word = (face: string): Promise<Buffer> =>
      pngOf(
        `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><text y="30" font-size="30" ${face}>RAG</text></svg>`,
      );
    const faces = await Promise.all(
      [
        'font-family="Schibsted Grotesk" font-weight="500"',
        'font-family="Schibsted Grotesk" font-weight="600"',
        'font-family="Newsreader" font-weight="500"',
        'font-family="Newsreader" font-weight="500" font-style="italic"',
        'font-family="Geist Mono" font-weight="500"',
        'font-family="Anton"',
        'font-family="Bowlby One"',
      ].map(word),
    );
    expect(new Set(faces.map((png) => png.toString("base64"))).size).toBe(7);
  });

  it("never throw: no picture is an answer", async () => {
    const show = readShow({ home: 5 })!;
    expect(await stills.draw(show, [])).toBeNull();
  });
});
