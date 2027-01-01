// Taking a moving picture apart: each frame a whole file, where it lies, how long it stands and what
// becomes of it. The pictures are written here, byte by byte.
import { describe, expect, it } from "vitest";
import { readFilm } from "./film";
import type { Frame } from "./film";
import { gif, webp, stillWebp } from "./films.test-util";

const read = (bytes: Uint8Array<ArrayBuffer>) => readFilm(bytes)!;
/** A frame, but for its file. */
const laid = ({ x, y, w, h, ms, replaces, then }: Frame) => ({
  ...{ x, y, w, h, ms, replaces, then },
});

describe("a GIF taken apart", () => {
  it("gives each frame where it lies, how long it stands, and what becomes of it", () => {
    const film = read(
      gif(8, 6, [
        { x: 0, y: 0, w: 8, h: 6, cs: 20 },
        { x: 2, y: 1, w: 3, h: 2, cs: 5, dispose: 2 },
        { x: 4, y: 4, w: 1, h: 1, cs: 7, dispose: 3, clear: 1 },
      ]),
    );
    expect(film).toMatchObject({ type: "image/gif", w: 8, h: 6, length: 320 });
    expect(film.frames.map(laid)).toEqual([
      { x: 0, y: 0, w: 8, h: 6, ms: 200, replaces: false, then: "stays" },
      { x: 2, y: 1, w: 3, h: 2, ms: 50, replaces: false, then: "clears" },
      { x: 4, y: 4, w: 1, h: 1, ms: 70, replaces: false, then: "goes back" },
    ]);
  });

  it("makes each frame a picture of its own: its size, at its own corner, with the same colours and codes", () => {
    const { frames } = read(
      gif(8, 6, [
        { x: 0, y: 0, w: 8, h: 6, cs: 20 },
        { x: 2, y: 1, w: 3, h: 2, cs: 5, clear: 2 },
      ]),
    );
    // Written as one that holds this frame alone, and does not repeat.
    expect(frames[1]!.bytes).toEqual(
      gif(3, 2, [{ x: 0, y: 0, w: 3, h: 2, cs: 0, clear: 2 }], false),
    );
    // Read again, it is one still picture.
    expect(read(frames[1]!.bytes)).toMatchObject({ w: 3, h: 2, length: 0 });
  });

  it("a frame said to stand for no time stands a tenth of a second, as in every browser", () => {
    const { frames } = read(
      gif(2, 2, [
        { x: 0, y: 0, w: 2, h: 2, cs: 0 },
        { x: 0, y: 0, w: 2, h: 2, cs: 1 },
        { x: 0, y: 0, w: 2, h: 2, cs: 2 },
      ]),
    );
    expect(frames.map(({ ms }) => ms)).toEqual([100, 100, 20]);
  });
});

describe("a WebP taken apart", () => {
  it("gives its frames, wrapped as whole files, in the picture's own pixels", () => {
    const film = read(
      webp(40, 30, [
        { x: 0, y: 0, w: 40, h: 30, ms: 80, kind: "VP8L" },
        { x: 6, y: 4, w: 10, h: 8, ms: 120, kind: "VP8 ", clear: true },
        { x: 0, y: 0, w: 2, h: 2, ms: 5, kind: "VP8 ", flags: 3 },
      ]),
    );
    expect(film).toMatchObject({ type: "image/webp", w: 40, h: 30 });
    expect(film.length).toBe(300);
    expect(film.frames.map(laid)).toEqual([
      { x: 0, y: 0, w: 40, h: 30, ms: 80, replaces: false, then: "stays" },
      { x: 6, y: 4, w: 10, h: 8, ms: 120, replaces: false, then: "stays" },
      { x: 0, y: 0, w: 2, h: 2, ms: 100, replaces: true, then: "clears" },
    ]);
    expect(film.frames[0]!.bytes).toEqual(stillWebp("VP8L", null));
    // How clear it is comes in a part of its own, which needs the header that says so.
    expect(film.frames[1]!.bytes).toEqual(stillWebp("VP8 ", [10, 8]));
  });
});

describe("what does not move, and what is no picture", () => {
  it("one frame has no length", () => {
    expect(read(gif(2, 2, [{ x: 0, y: 0, w: 2, h: 2, cs: 50 }]))).toMatchObject(
      { length: 0 },
    );
    expect(read(stillWebp("VP8L", null))).toMatchObject({ length: 0 });
    const png = Uint8Array.from([
      ...[137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82],
      ...[0, 0, 1, 0, 0, 0, 0, 9, 8, 6, 0, 0, 0],
    ]);
    expect(read(png)).toMatchObject({ w: 256, h: 9, length: 0 });
    expect(read(png).frames[0]!.bytes).toEqual(png);
  });

  it("cut short anywhere, or something else, it is null and nothing is thrown", () => {
    for (const whole of [
      gif(4, 4, [
        { x: 0, y: 0, w: 4, h: 4, cs: 9 },
        { x: 1, y: 1, w: 2, h: 2, cs: 9 },
      ]),
      webp(4, 4, [{ x: 0, y: 0, w: 4, h: 4, ms: 80, kind: "VP8L" }]),
    ])
      for (let end = 0; end < whole.length; end += 1)
        expect(readFilm(whole.slice(0, end))).toBeNull();
    expect(readFilm(new TextEncoder().encode("<svg></svg>"))).toBeNull();
  });
});
