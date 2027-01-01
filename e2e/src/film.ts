// A moving picture of our own, drawn here: a boat comes in over flat water as the sun goes down. It lies over
// a whole board and is clear where nothing has come yet, so the letters go under it a little at a time. As
// the ones that people send are, it is a GIF that says to repeat for ever, and each frame holds only what
// changed since the last.

export interface Film {
  readonly bytes: Buffer;
  /** One round of it, in ms. */
  readonly length: number;
}

/** What each colour is for, by its number. The first is clear. */
const COLOURS = [
  [0, 0, 0],
  [251, 226, 178], // the evening
  [244, 189, 120],
  [232, 98, 60], // the sun
  [38, 84, 102], // the water
  [58, 116, 130],
  [250, 244, 230], // the sail
  [120, 52, 44], // the boat
] as const;
const SIZE = 3; // bits in a colour's number

const ease = (t: number): number => {
  const s = Math.max(0, Math.min(1, t));
  return s * s * (3 - 2 * s);
};

/** The colour at a point of a board that is `side` squares across, at a time from 0 to 1. */
function paint(x: number, y: number, time: number, side: number): number {
  const [u, v] = [x / side, y / side];
  const sea = 1.02 - 0.4 * ease(time * 2.2);
  const boat = -0.25 + 0.7 * ease((time - 0.2) / 0.7);
  const sun = 0.12 + 0.44 * ease((time - 0.1) / 0.8);
  const bob = 0.006 * Math.sin(time * 40);
  const deck = sea - 0.03 + bob;
  // The sail, the mast's other side, and the hull.
  const tall = v - (deck - 0.4);
  if (tall > 0 && v < deck - 0.03 && u > boat && u - boat < tall * 0.62)
    return 6;
  if (tall > 0.09 && v < deck - 0.03 && u < boat - 0.012)
    if (boat - 0.012 - u < (tall - 0.09) * 0.4) return 6;
  if (v > deck && v < deck + 0.075)
    if (Math.abs(u - boat - 0.03) < 0.21 - (v - deck) * 0.9) return 7;
  if (v > sea) {
    const ripple = Math.sin((v - sea) * 90) > 0.55 && v - sea > 0.03;
    const along = Math.sin(
      u * 17 + time * 9 + Math.floor((v - sea) * 14) * 2.4,
    );
    return ripple && along > 0.35 ? 5 : 4;
  }
  if (Math.hypot(u - 0.7, v - sun) < 0.13) return 3;
  // The evening opens round the sun until it is everywhere.
  const near = Math.hypot(u - 0.7, v - sun);
  if (near < 1.25 * ease((time - 0.15) / 0.75) - 0.35) return 2;
  return near < 1.55 * ease((time - 0.05) / 0.75) ? 1 : 0;
}

const u16 = (n: number): number[] => [n & 255, n >> 8];

/** A frame's colours as the format packs them (LZW). */
function pack(pixels: Uint8Array): Buffer {
  const clear = 1 << SIZE;
  const out: number[] = [];
  let [held, bits] = [0, 0];
  let [width, next] = [SIZE + 1, clear + 2];
  let known = new Map<number, number>();
  const put = (code: number): void => {
    held |= code << bits;
    for (bits += width; bits >= 8; bits -= 8, held >>>= 8) out.push(held & 255);
  };
  put(clear);
  let run = pixels[0]!;
  for (let i = 1; i < pixels.length; i += 1) {
    const longer = run * 256 + pixels[i]!;
    const code = known.get(longer);
    if (code !== undefined) {
      run = code;
      continue;
    }
    put(run);
    if (next === 4096) {
      put(clear);
      [width, next, known] = [SIZE + 1, clear + 2, new Map()];
    } else {
      if (next === 1 << width) width += 1;
      known.set(longer, next);
      next += 1;
    }
    run = pixels[i]!;
  }
  put(run);
  put(clear + 1);
  if (bits > 0) out.push(held & 255);
  const blocks: number[] = [SIZE];
  for (let at = 0; at < out.length; at += 255) {
    const part = out.slice(at, at + 255);
    blocks.push(part.length, ...part);
  }
  return Buffer.from([...blocks, 0]);
}

/** Draw it for a board of `side` squares, past whose edge it goes by `line` squares on every side. */
export function drawFilm({
  side,
  line = 0.125,
  square = 60,
  frames = 40,
  cs = 8,
}: {
  side: number;
  line?: number;
  /** Pixels in a square. */
  square?: number;
  frames?: number;
  /** How long a frame stands, in hundredths of a second. */
  cs?: number;
}): Film {
  const across = Math.round((side + 2 * line) * square);
  const parts: Buffer[] = [
    Buffer.from("GIF89a", "latin1"),
    Buffer.from([...u16(across), ...u16(across), 0x80 | (SIZE - 1), 0, 0]),
    Buffer.from(COLOURS.flat()),
    Buffer.from([0x21, 0xff, 11]),
    Buffer.from("NETSCAPE2.0", "latin1"),
    Buffer.from([3, 1, 0, 0, 0]),
  ];
  let before = new Uint8Array(across * across);
  for (let n = 0; n < frames; n += 1) {
    const now = new Uint8Array(across * across);
    let [x0, y0, x1, y1] = [across, across, -1, -1];
    for (let y = 0; y < across; y += 1)
      for (let x = 0; x < across; x += 1) {
        const at = y * across + x;
        now[at] = paint(
          (x + 0.5) / square,
          (y + 0.5) / square,
          n / (frames - 1),
          side + 2 * line,
        );
        if (now[at] === before[at] && n > 0) continue;
        [x0, y0] = [Math.min(x0, x), Math.min(y0, y)];
        [x1, y1] = [Math.max(x1, x), Math.max(y1, y)];
      }
    if (x1 < 0) [x0, y0, x1, y1] = [0, 0, 0, 0];
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
    const changed = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        const at = (y + y0) * across + x + x0;
        // Nothing that has come goes clear again, so clear can say that it is as it was.
        changed[y * w + x] =
          n > 0 && now[at] === before[at] ? 0 : (now[at] ?? 0);
      }
    parts.push(
      Buffer.from([0x21, 0xf9, 4, (1 << 2) | 1, ...u16(cs), 0, 0]),
      Buffer.from([0x2c, ...u16(x0), ...u16(y0), ...u16(w), ...u16(h), 0]),
      pack(changed),
    );
    before = now;
  }
  parts.push(Buffer.from([0x3b]));
  return { bytes: Buffer.concat(parts), length: frames * cs * 10 };
}
