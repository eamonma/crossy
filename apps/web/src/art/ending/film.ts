// A moving picture taken apart into its frames, each a small file of its own that any browser can open.
//
// These pictures say to repeat for ever, and an ending is played once and stopped on its last frame. No
// browser lets a page stop an <img>, and the interface that hands out frames (ImageDecoder) is not in
// Safari. So the page reads the file's own parts, which the API has checked and written out clean
// (apps/api/src/pictures/clean.ts), and lays one frame on the other itself (strip.ts), by its own clock.
// The browser still unpacks the pixels. Pure: bytes in, parts out, null for what this cannot read.

export interface Frame {
  /** A whole picture with this frame alone in it. */
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** Where it lies in the picture, in the picture's own pixels. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** How long it stands, in ms. */
  readonly ms: number;
  /** It takes the place of what is under it, clear parts too, and is not laid over it. */
  readonly replaces: boolean;
  /** What becomes of its place before the next one comes. */
  readonly then: "stays" | "clears" | "goes back";
}

export interface Film {
  readonly type: string;
  /** Its size in its own pixels, for one that moves. */
  readonly w: number;
  readonly h: number;
  readonly frames: readonly Frame[];
  /** One round of it, in ms: 0 for a picture that does not move. */
  readonly length: number;
}

/** A frame said to stand for no time at all stands as long as every browser lets it. */
const SHORTEST = 10;
const INSTEAD = 100;
const standing = (ms: number): number => (ms <= SHORTEST ? INSTEAD : ms);

function film(
  type: string,
  w: number,
  h: number,
  frames: readonly Frame[],
): Film | null {
  if (frames.length === 0 || w === 0 || h === 0) return null;
  const length =
    frames.length === 1 ? 0 : frames.reduce((sum, { ms }) => sum + ms, 0);
  return { type, w, h, frames, length };
}

/** A picture with nothing to take apart. */
const whole = (
  type: string,
  bytes: Uint8Array<ArrayBuffer>,
  w: number,
  h: number,
): Film | null =>
  film(type, w, h, [
    { bytes, x: 0, y: 0, w, h, ms: 0, replaces: false, then: "stays" },
  ]);

const joined = (
  parts: readonly (Uint8Array | readonly number[])[],
): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const textAt = (bytes: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/* ---- GIF ---- */

const TABLE = 0x80;
const tableBytes = (flags: number): number =>
  (flags & TABLE) === 0 ? 0 : 3 << ((flags & 7) + 1);
const THEN = ["stays", "stays", "clears", "goes back"] as const;

function readGif(bytes: Uint8Array): Film | null {
  const view = viewOf(bytes);
  const [w, h] = [view.getUint16(6, true), view.getUint16(8, true)];
  const flags = view.getUint8(10);
  let at = 13;
  const table = bytes.subarray(at, (at += tableBytes(flags)));
  /** To the end of a run of blocks, each with its length before it. */
  const blocks = (): Uint8Array => {
    const from = at;
    while (view.getUint8(at) !== 0) at += view.getUint8(at) + 1;
    return bytes.subarray(from, (at += 1));
  };
  const frames: Frame[] = [];
  let control: Uint8Array | null = null;
  for (;;) {
    const mark = view.getUint8(at);
    at += 1;
    if (mark === 0x3b) break;
    if (mark === 0x21) {
      const kind = view.getUint8(at);
      at += 1;
      const data = blocks();
      if (kind === 0xf9) control = data.subarray(1, 5);
      continue;
    }
    if (mark !== 0x2c) return null;
    const [x, y] = [view.getUint16(at, true), view.getUint16(at + 2, true)];
    const size = bytes.subarray(at + 4, at + 8);
    const [across, down] = [
      view.getUint16(at + 4, true),
      view.getUint16(at + 6, true),
    ];
    const shape = view.getUint8(at + 8);
    at += 9;
    const own = bytes.subarray(at, (at += tableBytes(shape)));
    const first = bytes.subarray(at, (at += 1));
    const codes = blocks();
    const packed = control?.[0] ?? 0;
    const time = control === null ? 0 : control[1]! | (control[2]! << 8);
    frames.push({
      bytes: joined([
        [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
        size,
        [flags, 0, 0],
        table,
        // Of what is said about the frame, only which colour is clear.
        [0x21, 0xf9, 4, packed & 1, 0, 0, control?.[3] ?? 0, 0],
        [0x2c, 0, 0, 0, 0],
        size,
        [shape],
        own,
        first,
        codes,
        [0x3b],
      ]),
      x,
      y,
      w: across,
      h: down,
      ms: standing(time * 10),
      replaces: false,
      then: THEN[(packed >> 2) & 7] ?? "stays",
    });
    control = null;
  }
  return film("image/gif", w, h, frames);
}

/* ---- WebP ---- */

interface Part {
  readonly type: string;
  readonly data: Uint8Array;
}
function readParts(bytes: Uint8Array): readonly Part[] {
  const view = viewOf(bytes);
  const parts: Part[] = [];
  for (let at = 0; at + 8 <= bytes.length;) {
    const length = view.getUint32(at + 4, true);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (data.length !== length) throw new RangeError("cut short");
    parts.push({ type: textAt(bytes, at, 4), data });
    at += 8 + length + (length % 2);
  }
  return parts;
}
const number = (value: number, length: number): number[] =>
  Array.from({ length }, (_, i) => (value >>> (8 * i)) & 255);
const writePart = (type: string, data: Uint8Array): Uint8Array =>
  joined([
    [...type].map((letter) => letter.charCodeAt(0)),
    number(data.length, 4),
    data,
    new Uint8Array(data.length % 2),
  ]);
const threeAt = (bytes: Uint8Array, at: number): number =>
  bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16);

const CLEAR = 0x10;
const MOVES = 0x02;

function readWebp(bytes: Uint8Array<ArrayBuffer>): Film | null {
  if (viewOf(bytes).getUint32(4, true) + 8 !== bytes.length) return null;
  const parts = readParts(bytes.subarray(12));
  const extras = parts.find(({ type }) => type === "VP8X")?.data;
  // How large one that does not move is, the browser says when it opens it (strip.ts).
  if (extras === undefined || (extras[0]! & MOVES) === 0)
    return whole("image/webp", bytes, 1, 1);
  const [w, h] = [threeAt(extras, 4) + 1, threeAt(extras, 7) + 1];
  const frames = parts
    .filter(({ type }) => type === "ANMF")
    .map(({ data }): Frame => {
      const [across, down] = [threeAt(data, 6) + 1, threeAt(data, 9) + 1];
      const flags = data[15]!;
      const still = readParts(data.subarray(16));
      const clear = still.some(({ type }) => type === "ALPH");
      const header = Uint8Array.from([
        ...[CLEAR, 0, 0, 0],
        ...number(across - 1, 3),
        ...number(down - 1, 3),
      ]);
      const inside = joined([
        [0x57, 0x45, 0x42, 0x50],
        ...(clear ? [writePart("VP8X", header)] : []),
        ...still.map(({ type, data }) => writePart(type, data)),
      ]);
      return {
        bytes: writePart("RIFF", inside) as Uint8Array<ArrayBuffer>,
        x: threeAt(data, 0) * 2,
        y: threeAt(data, 3) * 2,
        w: across,
        h: down,
        ms: standing(threeAt(data, 12)),
        replaces: (flags & 2) !== 0,
        then: (flags & 1) !== 0 ? "clears" : "stays",
      };
    });
  return film("image/webp", w, h, frames);
}

/** The frames of a picture, or null for one that is no picture this page can read. */
export function readFilm(bytes: Uint8Array<ArrayBuffer>): Film | null {
  try {
    const start = textAt(bytes, 0, 12);
    if (start.startsWith("GIF8")) return readGif(bytes);
    if (start.startsWith("RIFF") && start.endsWith("WEBP"))
      return readWebp(bytes);
    // A PNG never moves here: the API keeps no part of one that would.
    if (start.startsWith("\x89PNG")) {
      const view = viewOf(bytes);
      return whole("image/png", bytes, view.getUint32(16), view.getUint32(20));
    }
    return null;
  } catch {
    // Cut short: a read past the end.
    return null;
  }
}
