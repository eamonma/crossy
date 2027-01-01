// How close the piece is to the one that was listened to, when it is put together from ../sounds as an app does:
//   pnpm --filter @crossy/finish-sound compare <folder of masters>
// A master is a whole piece rendered in one go, goodnight-read-<puzzle>.wav. They are not committed.
//
// `left over` is what remains when one is taken from the other, under the master's own level: -20 dB is a tenth of
// it, sample for sample. The rest is read as an ear would: the loudest 0.4 s (BS.1770), and the spectrum in eight
// octaves every 21 ms, where the master is within 50 dB of its loudest.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LANDS_AT, LASTS, NOTES, readNotes } from "../src/index";
import { SR, add, decoded, fft, loudest, silence } from "./workshop";
import type { Ear, Sound } from "./workshop";

const masters = process.argv[2];
if (masters === undefined) throw new Error("Say where the masters are.");
const HEARD = {
  wednesday: "15 by 15, and a note from",
  saturday: "15 by 15, two rows",
  sunday: "15 by 15, and long answers",
  nine: "9 by 9",
  seven: "7 by 7",
  corners: "5 by 5 with its corners",
  open: "5 by 5 with no black square",
};
const cases = JSON.parse(
  readFileSync(
    new URL("../../../vectors/finish-sound/notes.json", import.meta.url),
    "utf8",
  ),
) as readonly { name: string; given: { grid: readonly string[] } }[];

const file = (name: string): Sound =>
  decoded(fileURLToPath(new URL(`../sounds/${name}.mp3`, import.meta.url)));
const chords = file("chords");
const notes = new Map(NOTES.map((note) => [note, file(`${note}`)]));

function played(grid: readonly string[]): Sound {
  const out = silence(LASTS / 1000);
  add(out, chords, 0);
  const blocks = new Set(
    [...grid.join("")].flatMap((c, cell) => (c === "#" ? [cell] : [])),
  );
  const { length: rows } = grid;
  for (const { note, at, left, right } of readNotes({
    rows,
    cols: grid[0]!.length,
    blocks,
  }))
    // prettier-ignore
    add(out, notes.get(note)!, at / 1000, left, right);
  return out;
}

const power = (x: Ear, y?: Ear): number =>
  x.reduce((sum, v, i) => sum + (v - (y?.[i] ?? 0)) ** 2, 0);
const inDb = (p: number): number => 10 * Math.log10(p + 1e-20);

const N = 2048;
const OCTAVES = [40, 80, 160, 320, 640, 1280, 2560, 5120, 10240];
function spectrum(x: Ear): number[][] {
  const frames: number[][] = [];
  for (let at = 0; at + N <= x.length; at += N / 2) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++)
      re[i] = x[at + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    frames.push(
      OCTAVES.slice(1).map((to, b) => {
        let sum = 0;
        for (let k = Math.ceil((OCTAVES[b]! * N) / SR); k < (to * N) / SR; k++)
          sum += re[k]! ** 2 + im[k]! ** 2;
        return inDb(sum);
      }),
    );
  }
  return frames;
}
/** The mean and the most that two differ by, in dB. */
function apart(a: Ear, b: Ear): [number, number] {
  const [x, y] = [spectrum(a), spectrum(b)];
  const top = Math.max(...x.flat());
  const all = x.flatMap((frame, t) =>
    frame.flatMap((v, k) =>
      v > top - 50 ? [Math.abs(v - (y[t]?.[k] ?? -200))] : [],
    ),
  );
  return [all.reduce((sum, v) => sum + v, 0) / all.length, Math.max(...all)];
}

console.log("dB".padEnd(11), "left over | the same, landing | loudness, master, by | spectrum: mean, most"); // prettier-ignore
for (const [puzzle, start] of Object.entries(HEARD)) {
  const { given } = cases.find(({ name }) => name.startsWith(start))!;
  const master = decoded(join(masters, `goodnight-read-${puzzle}.wav`));
  const ours = played(given.grid);
  const length = Math.min(master.l.length, ours.l.length);
  const part = (s: Sound, a: number, b: number): Sound => ({
    l: s.l.slice(a, b),
    r: s.r.slice(a, b),
  });
  const over = (a: number, b: number): number => {
    const [m, o] = [part(master, a, b), part(ours, a, b)];
    return inDb(
      (power(m.l, o.l) + power(m.r, o.r)) / (power(m.l) + power(m.r)),
    );
  };
  const lands = (LANDS_AT / 1000) * SR;
  const [l, r] = [apart(master.l, ours.l), apart(master.r, ours.r)];
  const loud = [loudest(master), loudest(ours)] as const;
  console.log(
    puzzle.padEnd(11),
    over(0, length).toFixed(1),
    "|",
    over(lands, length).toFixed(1),
    "|",
    loud[0].toFixed(2),
    (loud[1] - loud[0]).toFixed(2),
    "|",
    ((l[0] + r[0]) / 2).toFixed(2),
    Math.max(l[1], r[1]).toFixed(1),
  );
}
