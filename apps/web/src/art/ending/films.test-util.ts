// Test support: moving pictures written byte by byte, so a test can say exactly what is in one.

export interface GifFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** How long it stands, in hundredths of a second. */
  readonly cs: number;
  readonly dispose?: number;
  /** Which colour of the table is clear. */
  readonly clear?: number;
  /** Which colour of the table fills it. */
  readonly colour?: number;
}

const u16 = (n: number): number[] => [n & 255, n >> 8];
const u24 = (n: number): number[] => [n & 255, (n >> 8) & 255, n >> 16];
const u32 = (n: number): number[] => [...u16(n & 0xffff), ...u16(n >>> 16)];

/** One colour, as the format packs it: cleared often enough that a code never grows. */
function codes(pixels: number, colour: number): number[] {
  const bytes: number[] = [];
  let [held, bits] = [0, 0];
  const put = (code: number): void => {
    held |= code << bits;
    for (bits += 3; bits >= 8; bits -= 8, held >>= 8) bytes.push(held & 255);
  };
  for (let i = 0; i < pixels; i += 1) {
    if (i % 2 === 0) put(4);
    put(colour);
  }
  put(5);
  if (bits > 0) bytes.push(held & 255);
  const out: number[] = [];
  for (let at = 0; at < bytes.length; at += 255) {
    const part = bytes.slice(at, at + 255);
    out.push(part.length, ...part);
  }
  return [...out, 0];
}

export function gif(
  w: number,
  h: number,
  frames: readonly GifFrame[],
  repeats = true,
): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([
    ...[..."GIF89a"].map((c) => c.charCodeAt(0)),
    ...[...u16(w), ...u16(h), 0b1001_0001, 0, 0],
    ...[255, 255, 255, 200, 40, 40, 40, 90, 160, 0, 0, 0],
    ...(repeats
      ? [
          ...[0x21, 0xff, 11],
          ...[..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)),
          ...[3, 1, 0, 0, 0],
        ]
      : []),
    ...frames.flatMap((f) => [
      ...[0x21, 0xf9, 4],
      ((f.dispose ?? 0) << 2) | (f.clear === undefined ? 0 : 1),
      ...[...u16(f.cs), f.clear ?? 0, 0],
      ...[0x2c, ...u16(f.x), ...u16(f.y), ...u16(f.w), ...u16(f.h), 0, 2],
      ...codes(f.w * f.h, f.colour ?? 1),
    ]),
    0x3b,
  ]);
}

export interface WebpFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly ms: number;
  readonly kind: "VP8 " | "VP8L";
  readonly clear?: boolean;
  readonly flags?: number;
}

const part = (type: string, data: readonly number[]): number[] => [
  ...[...type].map((c) => c.charCodeAt(0)),
  ...u32(data.length),
  ...data,
  ...(data.length % 2 === 1 ? [0] : []),
];
/** No pixels that mean anything: whoever takes a file apart does not look at them. */
const PIXELS = [1, 2, 3, 4, 5];
const inside = (kind: string, clear: boolean): number[] => [
  ...(clear ? part("ALPH", [9, 8, 7]) : []),
  ...part(kind, PIXELS),
];
const file = (parts: readonly number[]): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(
    part("RIFF", [...[..."WEBP"].map((c) => c.charCodeAt(0)), ...parts]),
  );
const header = (flags: number, w: number, h: number): number[] =>
  part("VP8X", [flags, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]);

/** A still; one that has clear parts says how large it is. */
export const stillWebp = (
  kind: string,
  clear: readonly [w: number, h: number] | null,
): Uint8Array<ArrayBuffer> =>
  file([
    ...(clear === null ? [] : header(0x10, ...clear)),
    ...inside(kind, clear !== null),
  ]);

export const webp = (
  w: number,
  h: number,
  frames: readonly WebpFrame[],
): Uint8Array<ArrayBuffer> =>
  file([
    ...header(0x12, w, h),
    ...part("ANIM", [0, 0, 0, 0, 0, 0]),
    ...frames.flatMap((f) =>
      part("ANMF", [
        ...[...u24(f.x / 2), ...u24(f.y / 2), ...u24(f.w - 1), ...u24(f.h - 1)],
        ...[...u24(f.ms), f.flags ?? 0],
        ...inside(f.kind, f.clear === true),
      ]),
    ),
  ]);
