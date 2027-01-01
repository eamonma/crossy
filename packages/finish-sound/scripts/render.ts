// The files in ../sounds, from the recordings: pnpm --filter @crossy/finish-sound render <folder>
// The recordings are fetched into the folder once and are not committed. Needs ffmpeg with LAME.
//
// Goodnight, a piece for one felted piano in a small wooden room. Everything that is the same every time is in
// `chords`; what a puzzle's own squares say is a file for each note, at the one level, in the same room.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LANDS_AT, LASTS, NOTES } from "../src/index";
import { recordingOf } from "./recordings";
import type { Touch } from "./recordings";
import { add, chamber, closed, cut, db, each, felted, filtered, inRoom, silence, tuned, wav } from "./workshop"; // prettier-ignore
import type { Sound } from "./workshop";

const recordings = process.argv[2];
if (recordings === undefined)
  throw new Error("Say which folder the recordings are kept in.");
const sounds = fileURLToPath(new URL("../sounds/", import.meta.url));

/** One gain for everything: the piece peaks at about -5 dBFS and its loudest moment is near -16 LUFS. */
const GAIN = db(4.55);
const WET = 0.26;
/** Under this there is nothing that a phone or a TV could play. */
const LOWEST = 45;
/** A note's own tail is 60 dB down by here. */
const NOTE_LASTS = 1.35;

const key = async (touch: Touch, note: number): Promise<Sound> => {
  const from = await recordingOf(recordings, touch, note);
  return tuned(from.path, from.key, note);
};
const room = chamber();
const done = (s: Sound): Sound =>
  each(inRoom(s, room, WET), (x) =>
    filtered(x, "high", LOWEST).map((v) => v * GAIN),
  );

/** A hand that puts a chord down from the bottom up, 14 ms from key to key. */
const ROLL = 0.014;
const page = silence(8);
async function chord(
  at: number,
  keys: readonly (readonly [note: number, level: number, touch?: Touch])[],
  hold?: number,
): Promise<void> {
  for (const [i, [note, level, touch = "soft"]] of keys.entries())
    add(
      page,
      felted(await key(touch, note), hold === undefined ? {} : { hold }),
      at + i * ROLL,
      db(level),
    );
}
const landing = LANDS_AT / 1000;
await chord(0, [[53, -9], [60, -11]], 0.76); // prettier-ignore
await chord(0.72, [[55, -9], [62, -11]], 0.98); // prettier-ignore
await chord(landing, [[48, -7], [55, -11], [60, -12], [67, -10], [76, -1, "firm"]]); // prettier-ignore
// The last thing said: D leans on the chord, and falls to C.
add(page, felted(await key("firm", 74), { hold: 0.5, release: 0.3 }), landing + 0.04, db(-8)); // prettier-ignore
add(page, felted(await key("firm", 72)), landing + 0.54, db(-8));

const files = new Map<string, Sound>([
  ["chords", cut(closed(done(page), 3.2, 5.6), LASTS / 1000, 0.5)],
]);
for (const note of NOTES) {
  const one = silence(3);
  add(one, felted(await key("firm", note), { hold: 0.42, release: 0.4 }), 0);
  files.set(`${note}`, cut(done(one), NOTE_LASTS, 0.1));
}

const bench = mkdtempSync(join(tmpdir(), "finish-sound-"));
try {
  let all = 0;
  for (const [name, sound] of files) {
    const from = join(bench, `${name}.wav`);
    const to = join(sounds, `${name}.mp3`);
    writeFileSync(from, wav(sound));
    // 44.1 kHz and a rate that varies. The encoder says by name how much silence it added, and decoders take it away again.
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", from, "-map_metadata", "-1", "-ar", "44100", "-c:a", "libmp3lame", "-q:a", "4", to]); // prettier-ignore
    const { size } = statSync(to);
    all += size;
    console.log(`${name}.mp3`.padEnd(12), size);
  }
  console.log("all".padEnd(12), all);
} finally {
  rmSync(bench, { recursive: true });
}
