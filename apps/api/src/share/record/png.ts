// A picture as a PNG: three bytes to a point, no more than a chat needs. Each row is written as whichever of three
// differences from its neighbours is the smallest, which on these pictures is a third smaller than one for all.
import { crc32, deflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function chunk(name: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
  const [head, tail] = [Buffer.alloc(4), Buffer.alloc(4)];
  head.writeUInt32BE(data.length);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/** The row less nothing, less the point before it, or less the one above it. */
const NONE = 0;
const BEFORE = 1;
const ABOVE = 2;

export function png(
  wide: number,
  tall: number,
  rgb: Uint8Array,
): Uint8Array<ArrayBuffer> {
  const long = wide * 3;
  const rows = Buffer.alloc((long + 1) * tall);
  const from = (way: number, at: number, i: number, row: number): number =>
    way === ABOVE && row > 0
      ? rgb[at - long]!
      : way === BEFORE && i >= 3
        ? rgb[at - 3]!
        : 0;
  for (let j = 0; j < tall; j += 1) {
    let best = NONE;
    let least = Infinity;
    for (const way of [NONE, BEFORE, ABOVE]) {
      let sum = 0;
      for (let i = 0; i < long; i += 1) {
        const at = j * long + i;
        const d = (rgb[at]! - from(way, at, i, j)) & 255;
        sum += d < 128 ? d : 256 - d;
      }
      if (sum < least) [best, least] = [way, sum];
    }
    const start = j * (long + 1);
    rows[start] = best;
    for (let i = 0; i < long; i += 1) {
      const at = j * long + i;
      rows[start + 1 + i] = rgb[at]! - from(best, at, i, j);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(wide);
  head.writeUInt32BE(tall, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Uint8Array.from(
    Buffer.concat([
      SIGNATURE,
      chunk("IHDR", head),
      chunk("IDAT", deflateSync(rows, { level: 6 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
