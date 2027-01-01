// The piano: one recorded note of a Steinway B for each note that is played, from the Versilian Community Sample
// Library (LICENSES.txt). Fetched from one commit of it and checked against its sum before it is read.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const COMMIT = "7f9e4b50cf48d03092cbcb8091c77bc67cd81409";
const FOLDER = "Chordophones/Zithers/Grand Piano, Steinway B/Sus";

/** How hard the keys were struck. */
export type Touch = "soft" | "firm";
const LAYER = { soft: 2, firm: 3 };
/** The keys that were recorded, as MIDI numbers them. */
const KEYS: readonly (readonly [number, string])[] = [
  [48, "C3"],
  [50, "D3"],
  [52, "E3"],
  [54, "F#3"],
  [56, "G#3"],
  [60, "C4"],
  [62, "D4"],
  [64, "E4"],
  [66, "F#4"],
  [68, "G#4"],
  [72, "C5"],
  [74, "D5"],
  [76, "E5"],
  [78, "F#5"],
  [80, "G#5"],
];

const SUMS = JSON.parse(
  readFileSync(new URL("./recordings.lock.json", import.meta.url), "utf8"),
) as Record<string, string>;

/** The recording that is nearest to `note`: which key it is of, and where it is under `root`. */
export async function recordingOf(
  root: string,
  touch: Touch,
  note: number,
): Promise<{ readonly key: number; readonly path: string }> {
  const [key, name] = KEYS.reduce((a, b) =>
    Math.abs(b[0] - note) < Math.abs(a[0] - note) ? b : a,
  );
  const file = `JHPiano_Sus_Close_${name}_vl${LAYER[touch]}_rr1.wav`;
  const path = join(root, "VCSL", FOLDER, file);
  if (!existsSync(path)) {
    const way = [...FOLDER.split("/"), file].map(encodeURIComponent).join("/");
    const url = `https://raw.githubusercontent.com/sgossner/VCSL/${COMMIT}/${way}`;
    const got = await fetch(url);
    if (!got.ok) throw new Error(`${got.status} ${url}`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(await got.arrayBuffer()));
  }
  const sum = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (SUMS[file] !== sum)
    throw new Error(`${file} is not the recording that was listened to`);
  return { key, path };
}
