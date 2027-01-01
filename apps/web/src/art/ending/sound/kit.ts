// What the fourteen sounds of a show sound like (vectors/stage/README.md, "Sounds"), each made from arithmetic with
// the party TV's own tools (party/sound/dsp.ts): a struck thing from its modes, a breath from filtered noise. Pure, so
// a browser, a worker and a test make the same. Change one only by ear and by measurement.
//
// They belong to one small theater of wood, paper and string, and lie under the picture and not over it. The honk
// alone is loud.
import type { StageSound } from "@crossy/protocol/stage";
import {
  blank,
  channels,
  filter,
  finish,
  loudestRms,
  midi,
  mixInto,
  noise,
  peakOf,
  puff,
  ring,
  rng,
} from "../../../party/sound/dsp";
import type { Mono, Partial, Sound } from "../../../party/sound/dsp";

const TAU = 2 * Math.PI;
type Random = () => number;
type Curve = (seconds: number) => number;

/** From nothing up in `rise` seconds and down in the last `fall` of `length`, both gently. */
const swell =
  (length: number, rise: number, fall: number): Curve =>
  (t) => {
    const up = Math.min(1, t / rise);
    const down = Math.min(1, Math.max(0, (length - t) / fall));
    return (
      Math.sin((up * Math.PI) / 2) ** 2 * Math.sin((down * Math.PI) / 2) ** 2
    );
  };
/** From one to the other along `seconds`, as the ear hears it even. */
const slide =
  (from: number, to: number, seconds: number): Curve =>
  (t) =>
    from * (to / from) ** Math.min(1, t / seconds);

/** A voice whose pitch moves, of harmonics that are each as loud as `loud` says of their hertz and number. */
function voice(
  sr: number,
  seconds: number,
  pitch: Curve,
  level: Curve,
  harmonics: number,
  loud: (hz: number, n: number) => number,
): Mono {
  const out = blank(sr, seconds);
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / sr;
    const hz = pitch(t);
    phase += (TAU * hz) / sr;
    let sum = 0;
    for (let n = 1; n <= harmonics && n * hz < sr * 0.45; n += 1)
      sum += loud(n * hz, n) * Math.sin(n * phase);
    out[i] = sum * level(t);
  }
  return out;
}

/** Noise through a band that moves (a state variable filter, so it can). */
function breath(
  sr: number,
  seconds: number,
  rand: Random,
  middle: Curve,
  level: Curve,
  width: number,
): Mono {
  const input = noise(sr, seconds, rand);
  const out = blank(sr, seconds);
  let [low, band] = [0, 0];
  for (let i = 0; i < out.length; i += 1) {
    const t = i / sr;
    const f = 2 * Math.sin((Math.PI * Math.min(middle(t), sr / 7)) / sr);
    low += f * band;
    band += f * (input[i]! - low - width * band);
    out[i] = band * level(t);
  }
  return out;
}

/** How much a tube or a throat lets through at a pitch, where it rings at these. */
const rings =
  (...at: readonly (readonly [hz: number, wide: number, much: number])[]) =>
  (hz: number): number =>
    at.reduce(
      (sum, [f, wide, much]) => sum + much / (1 + ((hz - f) / wide) ** 2),
      0.03,
    );

const struck = (
  sr: number,
  seconds: number,
  modes: readonly (readonly [hz: number, loud: number, t60: number])[],
  attack = 0.0006,
): Mono =>
  ring(
    blank(sr, seconds),
    sr,
    modes.map(([f, a, t60]): Partial => ({ f, a, t60, attack })),
  );

interface Recipe {
  /** The note where a show says none, as midi has it. */
  readonly note: number;
  /** How loud its loudest tenth of a second is, in dB under full. */
  readonly level: number;
  /** How much of the room is heard round it, in dB against itself. */
  readonly room: number;
  make(sr: number, hz: number, rand: Random): Sound;
}

export const KIT: Readonly<Record<StageSound, Recipe>> = {
  // A block of wood set down on a table, by its own weight.
  step: {
    note: 52,
    level: -27,
    room: -14,
    make(sr, hz, rand) {
      const out = struck(sr, 0.3, [
        [hz, 1, 0.11],
        [hz * 2.57, 0.5, 0.06],
        [hz * 4.9, 0.22, 0.03],
      ]);
      const felt = puff(sr, rand, { seconds: 0.06, t60: 0.03, lp: 900 });
      return mixInto(out, felt, sr, 0, 0.8);
    },
  },
  // A string of gut, plucked a third of the way along. The high ones die first.
  pluck: {
    note: 72,
    level: -21,
    room: -9,
    make(sr, hz, rand) {
      const out = blank(sr, 1.6);
      const long = 1.5 * (262 / hz) ** 0.35;
      ring(
        out,
        sr,
        Array.from({ length: 14 }, (_, i): Partial => {
          const n = i + 1;
          return {
            f: hz * n * Math.sqrt(1 + 0.00012 * n * n),
            a: Math.abs(Math.sin((Math.PI * n) / 3.3)) / n ** 1.55,
            t60: long / (1 + 0.32 * (n - 1) ** 1.25),
            attack: 0.0012,
          };
        }),
      );
      const finger = puff(sr, rand, {
        seconds: 0.03,
        t60: 0.012,
        bp: [1500, 0.8],
      });
      return mixInto(out, finger, sr, 0, 0.25);
    },
  },
  // A cork, or a mouth that says p.
  pop: {
    note: 76,
    level: -24,
    room: -12,
    make(sr, hz, rand) {
      const out = voice(
        sr,
        0.12,
        slide(hz * 0.42, hz, 0.035),
        (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.018),
        2,
        (_, n) => (n === 1 ? 1 : 0.12),
      );
      const air = puff(sr, rand, { seconds: 0.02, t60: 0.008, bp: [1200, 1] });
      return mixInto(out, air, sr, 0, 0.5);
    },
  },
  // A small bar of metal, two that are not quite alike, so it shimmers.
  bell: {
    note: 84,
    level: -22,
    room: -6,
    make(sr, hz, rand) {
      const bar = (by: number) =>
        struck(sr, 2.6, [
          [hz * by, 1, 2.3],
          [hz * 2.756 * by, 0.3, 0.9],
          [hz * 5.404 * by, 0.12, 0.34],
          [hz * 0.5 * by, 0.1, 1.4],
        ]);
      const mallet = (side: Mono) =>
        mixInto(
          side,
          puff(sr, rand, { seconds: 0.012, t60: 0.005, hp: 3000 }),
          sr,
          0,
          0.18,
        );
      return { l: mallet(bar(0.9994)), r: mallet(bar(1.0007)) };
    },
  },
  // A goose: a reed that breaks upward, falls, and rasps, through a long throat.
  honk: {
    note: 55,
    level: -13,
    room: -11,
    make(sr, hz, rand) {
      // A throat is as long as it is. A low note says how large the goose is, and only a little of it.
      const size = (hz / 196) ** 0.35;
      const throat = rings(
        [620 * size, 190, 1],
        [1180 * size, 230, 0.85],
        [2500 * size, 480, 0.3],
      );
      const up = slide(hz * 0.9, hz * 1.5, 0.05);
      const down = slide(hz * 1.5, hz * 1.14, 0.42);
      const honk = voice(
        sr,
        0.56,
        (t) =>
          (t < 0.05 ? up(t) : down(t - 0.05)) *
          (1 + 0.012 * Math.sin(TAU * 31 * t)),
        (t) =>
          swell(0.54, 0.022, 0.16)(t) *
          (1 - 0.3 * (0.5 + 0.5 * Math.sin(TAU * 62 * t))),
        40,
        (f, n) => throat(f) / n ** 0.15,
      );
      const air = breath(
        sr,
        0.5,
        rand,
        () => 1500 * size,
        swell(0.48, 0.02, 0.2),
        0.7,
      );
      return filter(mixInto(honk, air, sr, 0, 0.35), sr, "lowpass", 5200);
    },
  },
  // A rubber toy, or a shoe that turned on a wet floor.
  squeak: {
    note: 88,
    level: -25,
    room: -11,
    make(sr, hz) {
      const up = slide(hz * 0.94, hz * 1.34, 0.07);
      const down = slide(hz * 1.34, hz * 1.12, 0.09);
      return voice(
        sr,
        0.19,
        (t) =>
          (t < 0.07 ? up(t) : down(t - 0.07)) *
          (1 + 0.016 * Math.sin(TAU * 43 * t)),
        swell(0.18, 0.014, 0.08),
        4,
        (_, n) => [1, 0.38, 0.2, 0.07][n - 1]!,
      );
    },
  },
  // The two halves of one clock in a wooden case, the second lower.
  tick: {
    note: 84,
    level: -28,
    room: -12,
    make: (sr, hz, rand) => escapement(sr, hz * 2.3, rand),
  },
  tock: {
    note: 79,
    level: -27,
    room: -12,
    make: (sr, hz, rand) => escapement(sr, hz * 2.3, rand),
  },
  // Something heavy comes to rest. What a phone can play of it is the wood.
  thud: {
    note: 36,
    level: -16,
    room: -15,
    make(sr, hz, rand) {
      const out = voice(
        sr,
        0.5,
        slide(hz * 2.3, hz * 0.95, 0.09),
        (t) => Math.min(1, t / 0.003) * Math.exp(-t / 0.085),
        1,
        () => 1,
      );
      mixInto(
        out,
        struck(sr, 0.3, [
          [hz * 2.9, 0.5, 0.16],
          [hz * 4.3, 0.3, 0.1],
          [hz * 7.1, 0.14, 0.05],
        ]),
        sr,
      );
      const floor = puff(sr, rand, { seconds: 0.12, t60: 0.07, lp: 650 });
      return mixInto(out, floor, sr, 0, 1.1);
    },
  },
  // A scrap of a page, pressed down: it crackles, and then the hand is on it.
  paper: {
    note: 60,
    level: -27,
    room: -16,
    make(sr, _, rand) {
      const out = breath(
        sr,
        0.3,
        rand,
        slide(5200, 2600, 0.14),
        (t) => 0.35 * swell(0.15, 0.05, 0.08)(t),
        0.9,
      );
      for (let i = 0; i < 26; i += 1) {
        const grain = puff(sr, rand, {
          seconds: 0.008,
          t60: 0.002 + 0.004 * rand(),
          bp: [2200 + 4200 * rand(), 1.4],
        });
        mixInto(out, grain, sr, 0.13 * rand() ** 0.8, 0.4 + 0.9 * rand());
      }
      const hand = puff(sr, rand, { seconds: 0.07, t60: 0.035, lp: 1100 });
      return mixInto(out, hand, sr, 0.12, 1.5);
    },
  },
  // Wood that gives under a weight: it sticks and slips, quicker as it goes, and each slip knocks on the plank.
  creak: {
    note: 60,
    level: -24,
    room: -11,
    make(sr, hz, rand) {
      const out = blank(sr, 0.95);
      const by = hz / 262;
      const knocks = swell(0.8, 0.22, 0.26);
      let t = 0.01;
      while (t < 0.78) {
        const wander = 1 + 0.05 * (rand() - 0.5);
        ring(
          out,
          sr,
          (
            [
              [395, 1, 0.05],
              [742, 0.8, 0.036],
              [1290, 0.55, 0.022],
              [2080, 0.3, 0.014],
            ] as const
          ).map(([f, a, t60]): Partial => ({
            f: f * by * (1 + 0.12 * t) * wander,
            a: a * knocks(t) * (0.6 + 0.4 * rand()),
            t60,
            attack: 0.0008,
            at: t,
          })),
        );
        const rate = 34 + 62 * Math.sin((Math.PI * Math.min(1, t / 0.7)) / 1.5);
        t += (1 + 0.22 * (rand() - 0.5)) / rate;
      }
      return filter(out, sr, "highpass", 200);
    },
  },
  // Air that something large pushes aside, from one ear to the other.
  whoosh: {
    note: 60,
    level: -23,
    room: -13,
    make(sr, _, rand) {
      const middle: Curve = (t) =>
        340 + 1500 * Math.sin(Math.PI * (t / 0.7)) ** 2;
      const side = (rise: number) =>
        breath(sr, 0.72, rand, middle, swell(0.7, rise, 0.66 - rise), 0.85);
      return { l: side(0.22), r: side(0.36) };
    },
  },
  // It goes in, throws up a spray, and the air it took with it comes up again.
  splash: {
    note: 60,
    level: -20,
    room: -10,
    make(sr, _, rand) {
      const side = (): Mono => {
        const out = blank(sr, 1.3);
        mixInto(
          out,
          puff(sr, rand, { seconds: 0.2, t60: 0.16, lp: 900, attack: 0.004 }),
          sr,
          0,
          1.3,
        );
        mixInto(
          out,
          breath(
            sr,
            0.95,
            rand,
            slide(3400, 1100, 0.7),
            (t) => Math.min(1, t / 0.035) * Math.exp(-t / 0.2),
            1.1,
          ),
          sr,
          0.015,
          0.8,
        );
        for (let i = 0; i < 17; i += 1) {
          const hz = 380 + 1100 * rand() ** 1.6;
          const long = 0.022 + 0.05 * rand();
          const drop = voice(
            sr,
            4 * long,
            slide(hz, hz * (1.25 + 0.5 * rand()), 2 * long),
            (t) => Math.min(1, t / 0.003) * Math.exp(-t / long),
            1,
            () => 1,
          );
          mixInto(
            out,
            drop,
            sr,
            0.08 + 0.75 * rand() ** 1.3,
            0.07 + 0.16 * rand(),
          );
        }
        return out;
      };
      return { l: side(), r: side() };
    },
  },
  // Two low strings a fifth apart, bowed softly. They beat against each other a little.
  drone: {
    note: 43,
    level: -25,
    room: -8,
    make(sr, hz) {
      const level = swell(2.6, 0.45, 1.6);
      const side = (by: number): Mono => {
        const bow = (f: number, much: number) =>
          voice(
            sr,
            2.6,
            () => f,
            (t) => much * level(t),
            9,
            (at, n) => 1 / n ** 1.15 / (1 + (at / 900) ** 2),
          );
        return mixInto(bow(hz * by, 1), bow(hz * 1.4983 * (2 - by), 0.55), sr);
      };
      return { l: side(0.9988), r: side(1.0012) };
    },
  },
};

function escapement(sr: number, main: number, rand: Random): Mono {
  const out = struck(
    sr,
    0.2,
    [
      [main, 1, 0.03],
      [main * 1.63, 0.6, 0.022],
      [main * 2.41, 0.35, 0.014],
      [main * 0.27, 0.45, 0.06],
      [main * 0.16, 0.3, 0.07],
    ],
    0.0002,
  );
  // The pallet touches, and a moment later the wheel is held.
  const touch = puff(sr, rand, { seconds: 0.006, t60: 0.003, hp: 2500 });
  mixInto(out, touch, sr, 0, 0.5);
  return mixInto(out, touch, sr, 0.011, 0.25);
}

/** One sound at one note, as loud as it is to be heard. */
export function makeSound(sr: number, sound: StageSound, note?: number): Sound {
  const { make, level, note: usual } = KIT[sound];
  const raw = finish(
    make(
      sr,
      midi(note ?? usual),
      rng(sound.length * 977 + sound.charCodeAt(1)),
    ),
    sr,
    0.9,
  );
  const gain = 10 ** ((level - loudestRms(raw, sr)) / 20);
  const by = Math.min(gain, 0.89 / peakOf(raw));
  for (const side of channels(raw))
    for (let i = 0; i < side.length; i += 1) side[i] = side[i]! * by;
  return raw;
}
