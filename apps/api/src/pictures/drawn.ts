// Test support: pictures drawn here, byte by byte, so that a test can also draw one that is wrong. No
// picture of anybody else's is ever in the repository.
import { Buffer } from "node:buffer";
import { crc32, deflateSync } from "node:zlib";

type Rgba = readonly [r: number, g: number, b: number, a: number];
export type Paint = (x: number, y: number) => Rgba;

export const RED: Paint = () => [200, 40, 40, 255];

/** One PNG chunk, its checksum right unless another is given. */
export function pngChunk(type: string, data: Uint8Array, crc?: number): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc ?? crc32(body), body.length + 4);
  return chunk;
}
export const PNG_START = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function pngHeader(w: number, h: number, depth = 8, colour = 6): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.set([depth, colour, 0, 0, 0], 8);
  return pngChunk("IHDR", header);
}
export function pngRows(w: number, h: number, paint: Paint): Buffer {
  const rows = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1)
      rows.set(paint(x, y), y * (1 + w * 4) + 1 + x * 4);
  return rows;
}
export function drawPng(
  w: number,
  h: number,
  paint: Paint = RED,
  extra: readonly Buffer[] = [],
): Buffer {
  return Buffer.concat([
    PNG_START,
    pngHeader(w, h),
    ...extra,
    pngChunk("IDAT", deflateSync(pngRows(w, h, paint))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const u16 = (n: number): number[] => [n & 255, n >> 8];
/** Data in the format's own blocks of at most 255 bytes, and the empty one that ends them. */
export function gifBlocks(data: Uint8Array): number[] {
  const out: number[] = [];
  for (let at = 0; at < data.length; at += 255) {
    const part = data.subarray(at, at + 255);
    out.push(part.length, ...part);
  }
  return [...out, 0];
}
/** LZW as plainly as it can be written: the table is cleared before it ever grows a code longer. */
export function gifCodes(pixels: readonly number[], size = 2): number[] {
  const clear = 1 << size;
  const bytes: number[] = [];
  let held = 0;
  let bits = 0;
  const put = (code: number): void => {
    held |= code << bits;
    bits += size + 1;
    for (; bits >= 8; bits -= 8, held >>= 8) bytes.push(held & 255);
  };
  pixels.forEach((pixel, i) => {
    if (i % (clear - 2) === 0) put(clear);
    put(pixel);
  });
  put(clear + 1);
  if (bits > 0) bytes.push(held & 255);
  return bytes;
}
/** One frame that fills the picture with a colour of the table, or what `codes` says. */
export function gifFrame(
  w: number,
  h: number,
  colour: number,
  { x = 0, y = 0, codes = gifCodes(new Array(w * h).fill(colour)) } = {},
): number[] {
  return [
    ...[0x21, 0xf9, 4, 0, 10, 0, 0, 0],
    ...[0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), 0],
    ...[2, ...gifBlocks(Uint8Array.from(codes))],
  ];
}
const LOOP = [0x21, 0xff, 11, ...Buffer.from("NETSCAPE2.0"), 3, 1, 0, 0, 0];
export function drawGif(
  w: number,
  h: number,
  frames: readonly (readonly number[])[] = [
    gifFrame(w, h, 1),
    gifFrame(w, h, 2),
  ],
  extra: readonly number[] = [],
): Buffer {
  return Buffer.from([
    ...Buffer.from("GIF89a"),
    ...[...u16(w), ...u16(h), 0b1001_0001, 0, 0],
    ...[255, 255, 255, 200, 40, 40, 40, 90, 160, 0, 0, 0],
    ...LOOP,
    ...extra,
    ...frames.flat(),
    0x3b,
  ]);
}

/** One RIFF chunk, padded to an even length. */
export function riffChunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.write(type, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}
export function drawWebp(...chunks: readonly Buffer[]): Buffer {
  return riffChunk(
    "RIFF",
    Buffer.concat([Buffer.from("WEBP", "latin1"), ...chunks]),
  );
}
/** One pixel each: the smallest pictures an encoder makes, without loss and with it. */
export const WEBP_LOSSLESS = riffChunk(
  "VP8L",
  Buffer.from("LwAAABAHEBERiIj+BwA=", "base64").subarray(0, 13),
);
export const WEBP_LOSSY = riffChunk(
  "VP8 ",
  Buffer.from("MAEAnQEqAQABAA7A/iWkAANwAAAAAA==", "base64"),
);
/** The header of a picture with more than its pixels in it. */
export function webpExtras(flags: number, w: number, h: number): Buffer {
  const data = Buffer.alloc(10);
  data[0] = flags;
  data.writeUIntLE(w - 1, 4, 3);
  data.writeUIntLE(h - 1, 7, 3);
  return riffChunk("VP8X", data);
}
