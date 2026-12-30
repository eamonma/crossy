// What becomes of a stranger's picture (PROTOCOL.md section 12, "A picture on the board"): a clean copy
// with only what a picture needs, or nothing at all.
import { Buffer } from "node:buffer";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PICTURE_MAX_BYTES, PICTURE_MAX_SIDE } from "@crossy/protocol";
import { cleanPicture } from "./clean";
import {
  PNG_START,
  WEBP_LOSSLESS,
  WEBP_LOSSY,
  drawGif,
  drawPng,
  drawWebp,
  gifBlocks,
  gifCodes,
  gifFrame,
  pngChunk,
  pngHeader,
  pngRows,
  RED,
  riffChunk,
  webpExtras,
} from "./drawn";

const none = Buffer.alloc(0);
const text = (words: string) => Buffer.from(words, "latin1");
const SECRET = "taken at 51.5007 N";
/** A PNG of these chunks, whatever they are. */
const png = (...chunks: Buffer[]) => Buffer.concat([PNG_START, ...chunks]);
const rows = (w: number, h: number) =>
  pngChunk("IDAT", deflateSync(pngRows(w, h, RED)));
const END = pngChunk("IEND", none);

describe("a picture as it should be", () => {
  it.each([
    ["png", drawPng(6, 4), "image/png"],
    ["gif", drawGif(6, 4), "image/gif"],
    ["webp without loss", drawWebp(WEBP_LOSSLESS), "image/webp"],
    ["webp with loss", drawWebp(WEBP_LOSSY), "image/webp"],
  ])("%s comes out byte for byte the same", (_, picture, type) => {
    expect(cleanPicture(picture)).toEqual({ type, bytes: picture });
    // And cleaning what is clean changes nothing, so one picture has one hash.
    expect(cleanPicture(cleanPicture(picture)!.bytes)!.bytes).toEqual(picture);
  });

  it("a palette and its transparency are kept", () => {
    const palette = pngChunk("PLTE", Buffer.from([255, 0, 0, 0, 0, 255]));
    const clear = pngChunk("tRNS", Buffer.from([128]));
    const dots = pngChunk("IDAT", deflateSync(Buffer.from([0, 0b0100_0000])));
    const picture = png(pngHeader(2, 1, 1, 3), palette, clear, dots, END);
    expect(cleanPicture(picture)!.bytes).toEqual(picture);
  });

  it("a woven PNG is measured by its seven passes", () => {
    const header = pngHeader(1, 1);
    header[8 + 12] = 1; // interlaced
    const woven = png(
      pngChunk("IHDR", header.subarray(8, 21)),
      rows(1, 1),
      END,
    );
    expect(cleanPicture(woven)!.bytes).toEqual(woven);
  });
});

describe("what a picture does not need", () => {
  it("goes out of a PNG: words, a colour profile, a second picture, and all after the end", () => {
    const extra = [
      pngChunk("tEXt", text(`Comment\0${SECRET}`)),
      pngChunk("eXIf", text(SECRET)),
      pngChunk("acTL", Buffer.alloc(8)),
      pngChunk("fcTL", Buffer.alloc(26)),
    ];
    const padded = Buffer.concat([drawPng(6, 4, RED, extra), text(SECRET)]);
    expect(cleanPicture(padded)!.bytes).toEqual(drawPng(6, 4));
  });

  it("goes out of a PNG's own pixels: what stands after the last row in the packed data", () => {
    const packed = Buffer.concat([
      deflateSync(pngRows(6, 4, RED)),
      text(SECRET),
    ]);
    const cut = 9; // and in two chunks, which become one
    const stuffed = png(
      pngHeader(6, 4),
      pngChunk("IDAT", packed.subarray(0, cut)),
      pngChunk("IDAT", packed.subarray(cut)),
      END,
    );
    expect(cleanPicture(stuffed)!.bytes).toEqual(drawPng(6, 4));
  });

  it("goes out of a GIF: comments, words, other programs' notes and all after the end", () => {
    const extra = [
      ...[0x21, 0xfe, ...gifBlocks(text(SECRET))],
      ...[0x21, 0xff, 11, ...text("XMP DataXMP"), ...gifBlocks(text(SECRET))],
      ...[0x21, 0x01, 12, ...new Array<number>(12).fill(0), 0],
    ];
    const padded = Buffer.concat([
      drawGif(6, 4, undefined, extra),
      text(SECRET),
    ]);
    expect(cleanPicture(padded)!.bytes).toEqual(drawGif(6, 4));
  });

  it("goes out of a GIF's own pixels: what stands after the code that ends a frame", () => {
    const codes = gifCodes(new Array<number>(24).fill(1));
    const stuffed = drawGif(6, 4, [
      gifFrame(6, 4, 1, { codes: [...codes, ...text(SECRET)] }),
    ]);
    expect(cleanPicture(stuffed)!.bytes).toEqual(
      drawGif(6, 4, [gifFrame(6, 4, 1)]),
    );
  });

  it("goes out of a WebP: where it was taken, notes, a profile, unknown parts and all after the end", () => {
    const padded = Buffer.concat([
      drawWebp(
        webpExtras(0b0010_1100, 1, 1),
        riffChunk("ICCP", text(SECRET)),
        WEBP_LOSSY,
        riffChunk("EXIF", text(SECRET)),
        riffChunk("XMP ", text(SECRET)),
        riffChunk("junk", text(SECRET)),
      ),
      text(SECRET),
    ]);
    expect(cleanPicture(padded)!.bytes).toEqual(
      drawWebp(webpExtras(0, 1, 1), WEBP_LOSSY),
    );
  });

  it("a moving WebP keeps its frames, and only the pixels in each", () => {
    const frame = (extra: Buffer) => {
      const head = Buffer.alloc(16);
      head.writeUIntLE(100, 12, 3);
      return riffChunk("ANMF", Buffer.concat([head, WEBP_LOSSLESS, extra]));
    };
    const moving = (extra: Buffer) =>
      drawWebp(
        webpExtras(0b0001_0010, 1, 1),
        riffChunk("ANIM", Buffer.alloc(6)),
        frame(extra),
        frame(extra),
      );
    expect(
      cleanPicture(moving(riffChunk("junk", text(SECRET))))!.bytes,
    ).toEqual(moving(none));
  });
});

describe("a picture that is not whole, or is not one", () => {
  const whole = {
    png: drawPng(6, 4),
    gif: drawGif(6, 4),
    lossless: drawWebp(WEBP_LOSSLESS),
    lossy: drawWebp(WEBP_LOSSY),
    moving: drawWebp(
      webpExtras(0b0000_0010, 1, 1),
      riffChunk("ANIM", Buffer.alloc(6)),
      riffChunk("ANMF", Buffer.concat([Buffer.alloc(16), WEBP_LOSSY])),
    ),
  };
  for (const [name, picture] of Object.entries(whole)) {
    it(`${name}: cut anywhere is nothing`, () => {
      expect(cleanPicture(picture)).not.toBeNull();
      for (let end = 0; end < picture.length; end += 1)
        expect(cleanPicture(picture.subarray(0, end)), `at ${end}`).toBeNull();
    });
    it(`${name}: any byte changed is nothing or a whole picture, and never a fault`, () => {
      for (let at = 0; at < picture.length; at += 1)
        for (const flip of [1, 0x80, 0xff]) {
          const changed = Buffer.from(picture);
          changed[at]! ^= flip;
          const clean = cleanPicture(changed);
          if (clean !== null)
            expect(cleanPicture(clean.bytes)!.bytes).toEqual(clean.bytes);
        }
    });
  }

  it.each([
    ["nothing", none],
    ["a drawing that is a program", text("<svg onload='alert(1)'/>")],
    ["a page", text("<!doctype html><script>1</script>")],
    ["another kind of picture", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16])],
    ["a PNG with no pixels", png(pngHeader(6, 4), END)],
    ["a PNG of too few rows", png(pngHeader(6, 5), rows(6, 4), END)],
    ["a PNG of too many", png(pngHeader(6, 3), rows(6, 4), END)],
    [
      "a PNG with a wrong checksum",
      png(
        pngHeader(6, 4),
        pngChunk("IDAT", deflateSync(pngRows(6, 4, RED)), 1),
        END,
      ),
    ],
    [
      "a PNG whose first part is not its header",
      png(pngChunk("tEXt", text("a\0b")), pngHeader(6, 4), rows(6, 4), END),
    ],
    [
      "a PNG with a part nobody knows and must",
      png(pngHeader(6, 4), pngChunk("EVIL", none), rows(6, 4), END),
    ],
    [
      "a PNG with two headers",
      png(pngHeader(6, 4), pngHeader(6, 4), rows(6, 4), END),
    ],
    [
      "a PNG with a palette missing",
      png(
        pngHeader(2, 1, 1, 3),
        pngChunk("IDAT", deflateSync(Buffer.from([0, 0]))),
        END,
      ),
    ],
    [
      "a PNG of a kind there is not",
      png(pngHeader(6, 4, 3, 6), rows(6, 4), END),
    ],
    ["a PNG of no width", png(pngHeader(0, 4), rows(0, 4), END)],
    ["a GIF with no frame", drawGif(6, 4, [])],
    [
      "a GIF whose frame leaves the picture",
      drawGif(6, 4, [gifFrame(6, 4, 1, { x: 1 })]),
    ],
    [
      "a GIF whose frame has too few pixels",
      drawGif(6, 4, [gifFrame(6, 4, 1, { codes: gifCodes([1, 1, 1]) })]),
    ],
    [
      "a GIF whose frame has too many",
      drawGif(6, 4, [
        gifFrame(6, 4, 1, { codes: gifCodes(new Array<number>(25).fill(1)) }),
      ]),
    ],
    [
      "a GIF with a code from nowhere",
      drawGif(6, 4, [gifFrame(6, 4, 1, { codes: [0b1111_1100] })]),
    ],
    [
      "a WebP whose header says another size",
      drawWebp(webpExtras(0, 9, 9), WEBP_LOSSY),
    ],
    ["a WebP with no pixels", drawWebp(webpExtras(0, 1, 1))],
  ])("%s", (_, picture) => {
    expect(cleanPicture(picture)).toBeNull();
  });
});

describe("a picture made to be too much", () => {
  it("over the size of a file, the length of a side or the number of frames is nothing", () => {
    const wide = PICTURE_MAX_SIDE;
    expect(cleanPicture(drawPng(wide, 1))).not.toBeNull();
    expect(cleanPicture(drawPng(wide + 1, 1))).toBeNull();
    expect(cleanPicture(drawPng(1, wide + 1))).toBeNull();
    expect(
      cleanPicture(
        Buffer.concat([drawPng(1, 1), Buffer.alloc(PICTURE_MAX_BYTES)]),
      ),
    ).toBeNull();
    const film = (frames: number) =>
      drawGif(1, 1, new Array(frames).fill(gifFrame(1, 1, 1)) as number[][]);
    expect(cleanPicture(film(120))).not.toBeNull();
    expect(cleanPicture(film(121))).toBeNull();
  });

  it("a small PNG that unpacks into far more than it says is stopped there", () => {
    const bomb = pngChunk("IDAT", deflateSync(Buffer.alloc(64 << 20)));
    const began = performance.now();
    expect(cleanPicture(png(pngHeader(6, 4), bomb, END))).toBeNull();
    expect(performance.now() - began).toBeLessThan(200);
  });

  it("a GIF whose few codes stand for more pixels than its frames may have is stopped there", () => {
    // One long run, again and again: large frames that are cheap to write and dear to show.
    const { length } = drawGif(PICTURE_MAX_SIDE, PICTURE_MAX_SIDE, []);
    expect(length).toBeLessThan(100);
    const frame = gifFrame(PICTURE_MAX_SIDE, PICTURE_MAX_SIDE, 1, {
      codes: gifCodes([1]),
    });
    const film = new Array(100).fill(frame) as number[][];
    expect(
      cleanPicture(drawGif(PICTURE_MAX_SIDE, PICTURE_MAX_SIDE, film)),
    ).toBeNull();
  });
});
