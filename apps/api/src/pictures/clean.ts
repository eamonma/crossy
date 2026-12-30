// A stranger's picture, read whole and written out again with only what a picture needs (PROTOCOL.md
// section 12, "A picture on the board"). PNG, GIF and WebP; never SVG, which is a program.
//
// Every length and place in the file is checked before it is used, and every pixel of a PNG and of a GIF is
// accounted for, so nothing can be hidden after the last one. What is left out: words, where and when it was
// taken, colour profiles, notes of other programs, and anything after the end. The pixels of a WebP are not
// unpacked, since nothing here can: its parts, their sizes and its frames are checked and no more.
//
// Null is a picture that is not kept. Nothing here says why, and the file is never echoed.
import { Buffer } from "node:buffer";
import { crc32, inflateSync } from "node:zlib";
import { PICTURE_MAX_BYTES, PICTURE_MAX_SIDE } from "@crossy/protocol";
import type { PictureType } from "@crossy/protocol";

export interface CleanPicture {
  readonly type: PictureType;
  readonly bytes: Buffer;
}

/** The most frames that a moving picture may have, and the most pixels in all of them. */
const MAX_FRAMES = 120;
const MAX_PIXELS = 100_000_000;

/** What a broken picture ends in, caught in `cleanPicture` and nowhere else. */
class Broken extends Error {}
function must(holds: boolean): asserts holds {
  if (!holds) throw new Broken();
}
const isSide = (side: number): boolean => side >= 1 && side <= PICTURE_MAX_SIDE;

/** Bytes read in order, none past the end. */
class Reader {
  at = 0;
  constructor(readonly bytes: Buffer) {}
  take(length: number): Buffer {
    must(this.at + length <= this.bytes.length);
    this.at += length;
    return this.bytes.subarray(this.at - length, this.at);
  }
  byte(): number {
    return this.take(1)[0]!;
  }
  get done(): boolean {
    return this.at === this.bytes.length;
  }
}

const PNG_START = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** The bits in a pixel, by the kind of colour and the bits in each of its parts. */
const PNG_KINDS: Readonly<
  Record<number, readonly [parts: number, ...depths: number[]]>
> = {
  0: [1, 1, 2, 4, 8, 16],
  2: [3, 8, 16],
  3: [1, 1, 2, 4, 8],
  4: [2, 8, 16],
  6: [4, 8, 16],
};
const PALETTE = 3;
/** Each pass of a woven picture: its first column and row, and the steps between. */
const PASSES = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const;

function pngChunk(type: string, data: Buffer): Buffer {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, "latin1");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(
    crc32(chunk.subarray(4, data.length + 8)),
    data.length + 8,
  );
  return chunk;
}

function cleanPng(file: Reader): Buffer {
  const kept = new Map<string, Buffer>();
  const packed: Buffer[] = [];
  for (let type = ""; type !== "IEND";) {
    const length = file.take(4).readUInt32BE();
    const body = file.take(length + 4);
    must(file.take(4).readUInt32BE() === crc32(body));
    type = body.toString("latin1", 0, 4);
    must(/^[A-Za-z]{4}$/.test(type) && (type === "IHDR") === (kept.size === 0));
    const data = body.subarray(4);
    if (type === "IDAT") packed.push(data);
    else if (["IHDR", "PLTE", "tRNS", "IEND"].includes(type)) {
      must(!kept.has(type) && (type === "IEND" || packed.length === 0));
      kept.set(type, data);
    }
    // A capital letter first: a reader that does not know the part must not go on.
    else must(type[0]! >= "a");
  }

  const header = kept.get("IHDR")!;
  must(header.length === 13);
  const [w, h] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  const [depth, kind, packing, filter, woven] = header.subarray(8);
  const [parts, ...depths] = PNG_KINDS[kind!] ?? [0];
  must(isSide(w) && isSide(h) && depths.includes(depth!));
  must(packing === 0 && filter === 0 && woven! <= 1);
  must(kept.get("IEND")!.length === 0 && packed.length > 0);

  const palette = kept.get("PLTE");
  const colours = (palette?.length ?? 0) / 3;
  must(Number.isInteger(colours) && colours <= 256);
  must(kind === PALETTE ? colours > 0 && colours <= 1 << depth! : true);
  must(palette === undefined || (colours > 0 && kind !== 0 && kind !== 4));
  const clear = kept.get("tRNS")?.length;
  if (clear !== undefined)
    must(
      kind === PALETTE
        ? clear > 0 && clear <= colours
        : clear === (kind === 0 ? 2 : kind === 2 ? 6 : -1),
    );

  // Every row has a byte for how it is filtered and then its pixels, in whole bytes.
  const rows: number[] = [];
  for (const [x, y, dx, dy] of woven === 1 ? PASSES : [[0, 0, 1, 1] as const]) {
    const across = Math.ceil((w - x) / dx);
    const bytes = 1 + Math.ceil((across * parts * depth!) / 8);
    if (across > 0) for (let row = y; row < h; row += dy) rows.push(bytes);
  }
  const size = rows.reduce((sum, row) => sum + row, 0);
  const all = Buffer.concat(packed);
  // `info` gives the engine too, which says how much of what was packed it used.
  const { buffer, engine } = inflateSync(all, {
    maxOutputLength: size,
    info: true,
  }) as unknown as { buffer: Buffer; engine: { bytesWritten: number } };
  must(buffer.length === size);
  let at = 0;
  for (const row of rows) {
    must(buffer[at]! <= 4);
    at += row;
  }

  return Buffer.concat([
    PNG_START,
    pngChunk("IHDR", header),
    ...["PLTE", "tRNS"].flatMap((type) =>
      kept.has(type) ? [pngChunk(type, kept.get(type)!)] : [],
    ),
    pngChunk("IDAT", all.subarray(0, engine.bytesWritten)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** The format's own blocks, each with its length before it, and the empty one that ends them. */
function readBlocks(file: Reader): Buffer {
  const parts: Buffer[] = [];
  for (;;) {
    const length = file.byte();
    if (length === 0) return Buffer.concat(parts);
    parts.push(file.take(length));
  }
}
function writeBlocks(data: Buffer): Buffer {
  const parts: Buffer[] = [];
  for (let at = 0; at < data.length; at += 255) {
    const part = data.subarray(at, at + 255);
    parts.push(Buffer.from([part.length]), part);
  }
  return Buffer.concat([...parts, Buffer.from([0])]);
}

/**
 * How many bytes of a frame's codes are its pixels, up to the code that ends them. Only the length of each
 * run is followed, never the pixels in it, so a frame costs what it takes to send and not what it shows.
 */
function usedCodes(data: Buffer, size: number, pixels: number): number {
  const clear = 1 << size;
  const end = clear + 1;
  const runs = new Uint32Array(4096).fill(1, 0, clear);
  let [next, width, before, seen] = [end + 1, size + 1, -1, 0];
  let [held, bits, at] = [0, 0, 0];
  for (;;) {
    while (bits < width) {
      // Some encoders leave out the last code. Then the pixels have to be all there.
      if (at === data.length) {
        must(seen === pixels);
        return at;
      }
      held |= data[at]! << bits;
      at += 1;
      bits += 8;
    }
    const code = held & ((1 << width) - 1);
    held >>>= width;
    bits -= width;
    if (code === end) {
      must(seen === pixels);
      return at;
    }
    if (code === clear) {
      [next, width, before] = [end + 1, size + 1, -1];
      continue;
    }
    must(before === -1 ? code < clear : code <= next && code < 4096);
    if (before !== -1 && next < 4096) {
      runs[next] = runs[before]! + 1;
      next += 1;
      if (next === 1 << width && width < 12) width += 1;
    }
    must(code < next);
    seen += runs[code]!;
    must(seen <= pixels);
    before = code;
  }
}

const TABLE = 0x80;
const tableBytes = (flags: number): number =>
  (flags & TABLE) === 0 ? 0 : 3 << ((flags & 7) + 1);

function cleanGif(file: Reader): Buffer {
  const start = file.take(13);
  const [w, h] = [start.readUInt16LE(6), start.readUInt16LE(8)];
  must(isSide(w) && isSide(h));
  const table = file.take(tableBytes(start[10]!));
  const out: Buffer[] = [Buffer.from(start), table];
  let control: Buffer | null = null;
  let [frames, pixels, loops] = [0, 0, false];

  for (;;) {
    const mark = file.byte();
    if (mark === 0x3b) break;
    if (mark === 0x21) {
      const kind = file.byte();
      if (kind === 0xf9) {
        const data = readBlocks(file);
        must(data.length === 4);
        control = Buffer.concat([
          Buffer.from([0x21, 0xf9, 4]),
          data,
          Buffer.from([0]),
        ]);
      } else if (kind === 0xff) {
        const name = file.take(file.byte()).toString("latin1");
        const data = readBlocks(file);
        if (name === "NETSCAPE2.0" && data[0] === 1 && !loops) {
          must(data.length === 3);
          loops = true;
          out.push(
            Buffer.from([0x21, 0xff, 11]),
            Buffer.from(name, "latin1"),
            Buffer.from([3]),
            data,
            Buffer.from([0]),
          );
        }
      } else readBlocks(file);
      continue;
    }
    must(mark === 0x2c);
    const place = file.take(9);
    const [x, y] = [place.readUInt16LE(0), place.readUInt16LE(2)];
    const [across, down] = [place.readUInt16LE(4), place.readUInt16LE(6)];
    must(across > 0 && down > 0 && x + across <= w && y + down <= h);
    const own = file.take(tableBytes(place[8]!));
    must(own.length > 0 || table.length > 0);
    frames += 1;
    pixels += across * down;
    must(frames <= MAX_FRAMES && pixels <= MAX_PIXELS);
    const size = file.byte();
    must(size >= 2 && size <= 8);
    const codes = readBlocks(file);
    out.push(
      ...(control === null ? [] : [control]),
      Buffer.from([0x2c]),
      place,
      own,
      Buffer.from([size]),
      writeBlocks(codes.subarray(0, usedCodes(codes, size, across * down))),
    );
    control = null;
  }
  must(frames > 0);
  return Buffer.concat([...out, Buffer.from([0x3b])]);
}

interface Part {
  readonly type: string;
  readonly data: Buffer;
}
function readParts(file: Reader): Part[] {
  const parts: Part[] = [];
  while (!file.done) {
    const type = file.take(4).toString("latin1");
    const length = file.take(4).readUInt32LE();
    const data = file.take(length);
    file.take(length % 2);
    parts.push({ type, data });
  }
  return parts;
}
function writePart({ type, data }: Part): Buffer {
  const head = Buffer.alloc(8);
  head.write(type, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

/** One still of a WebP: its pixels, and how clear they are where that is told apart. */
function readStill(parts: readonly Part[]): {
  readonly parts: readonly Part[];
  readonly w: number;
  readonly h: number;
} {
  const pixels = parts.filter(({ type }) => type === "VP8 " || type === "VP8L");
  must(pixels.length === 1);
  const { type, data } = pixels[0]!;
  if (type === "VP8L") {
    must(data.length > 5 && data[0] === 0x2f);
    const sizes = data.readUInt32LE(1);
    must(sizes >>> 29 === 0);
    return {
      parts: pixels,
      w: (sizes & 0x3fff) + 1,
      h: ((sizes >>> 14) & 0x3fff) + 1,
    };
  }
  must(data.length > 10 && (data[0]! & 1) === 0);
  must(data[3] === 0x9d && data[4] === 0x01 && data[5] === 0x2a);
  must(data.readUIntLE(0, 3) >>> 5 <= data.length - 10);
  const clear = parts.filter((part) => part.type === "ALPH").slice(0, 1);
  must(clear.every((part) => part.data.length > 1));
  return {
    parts: [...clear, ...pixels],
    w: data.readUInt16LE(6) & 0x3fff,
    h: data.readUInt16LE(8) & 0x3fff,
  };
}

const CLEAR = 0x10;
const MOVES = 0x02;

function cleanWebp(file: Reader): Buffer {
  const head = file.take(12);
  const length = head.readUInt32LE(4);
  must(head.toString("latin1", 8) === "WEBP" && length >= 4);
  const parts = readParts(new Reader(file.take(length - 4)));
  const extras = parts[0]?.type === "VP8X" ? parts[0].data : null;
  const kept: Part[] = [];
  if (extras === null) {
    must(parts[0]?.type.startsWith("VP8") === true);
    const still = readStill([parts[0]!]);
    must(isSide(still.w) && isSide(still.h));
    kept.push(...still.parts);
  } else {
    must(extras.length === 10);
    const [w, h] = [extras.readUIntLE(4, 3) + 1, extras.readUIntLE(7, 3) + 1];
    must(isSide(w) && isSide(h));
    const flags = extras[0]! & (CLEAR | MOVES);
    const header = Buffer.alloc(10);
    header[0] = flags;
    extras.copy(header, 4, 4);
    kept.push({ type: "VP8X", data: header });
    if ((flags & MOVES) === 0) {
      const still = readStill(parts);
      must(still.w === w && still.h === h);
      kept.push(...still.parts);
    } else {
      const loop = parts.find(({ type }) => type === "ANIM");
      must(loop?.data.length === 6);
      kept.push(loop!);
      const frames = parts.filter(({ type }) => type === "ANMF");
      must(frames.length > 0 && frames.length <= MAX_FRAMES);
      let pixels = 0;
      for (const { data } of frames) {
        const reader = new Reader(data);
        const place = reader.take(16);
        const still = readStill(readParts(reader));
        must(still.w === place.readUIntLE(6, 3) + 1);
        must(still.h === place.readUIntLE(9, 3) + 1);
        must(place.readUIntLE(0, 3) * 2 + still.w <= w);
        must(place.readUIntLE(3, 3) * 2 + still.h <= h);
        pixels += still.w * still.h;
        must(pixels <= MAX_PIXELS);
        kept.push({
          type: "ANMF",
          data: Buffer.concat([place, ...still.parts.map(writePart)]),
        });
      }
    }
  }
  return writePart({
    type: "RIFF",
    data: Buffer.concat([
      Buffer.from("WEBP", "latin1"),
      ...kept.map(writePart),
    ]),
  });
}

/** Which kind of picture these bytes begin as. They say so themselves, and nobody else is asked. */
export function pictureType(bytes: Uint8Array): PictureType | null {
  const start = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
  if (start.startsWith(PNG_START.toString("latin1"))) return "image/png";
  if (/^GIF8[79]a/.test(start)) return "image/gif";
  return /^RIFF[^]{4}WEBP$/.test(start) ? "image/webp" : null;
}

const CLEANERS: Readonly<Record<PictureType, (file: Reader) => Buffer>> = {
  "image/png": (file) => {
    file.take(PNG_START.length);
    return cleanPng(file);
  },
  "image/gif": cleanGif,
  "image/webp": cleanWebp,
};

/** The clean copy of a picture, or null for one that is not kept. */
export function cleanPicture(picture: Uint8Array): CleanPicture | null {
  const type = pictureType(picture);
  if (type === null || picture.length > PICTURE_MAX_BYTES) return null;
  const file = new Reader(
    Buffer.from(picture.buffer, picture.byteOffset, picture.length),
  );
  try {
    return { type, bytes: CLEANERS[type](file) };
  } catch (why) {
    // zlib's own errors carry a code: data it cannot unpack, or more of it than there may be.
    if (why instanceof Broken || (why as { code?: string }).code !== undefined)
      return null;
    throw why;
  }
}
