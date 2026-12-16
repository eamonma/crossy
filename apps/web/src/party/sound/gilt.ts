// Gilt, the party TV's sound (docs/design/brand-log/2026-12-15-party-sound-is-gilt.md).
//
// Gilt porcelain is porcelain with a gold edge, and that is the whole idea. Everything frequent is
// a thing on screen making the sound it would make if you could touch it: one glazed tile struck
// by a hand for letters, a cup set on its saucer for an arrival, a spoon on a cup to call a vote, a
// knock of unglazed clay for a check mark. The rare moments that mark something done are a short
// tune on one gold bell: the finish rises and lands home, a passed vote steps down three notes,
// the letter that ends a stall lifts three.
//
// One key. Everything that rings sits on the bell's scale, C D E G A (C major less its two half
// steps), so any two sounds that overlap agree: the vote is called on G and answered G E C,
// people sit down up the scale, a letter's tile rings on C, and a filled word blooms quietly
// underneath on C (lifting to G when two words fill at once). Less: a person leaving, the room
// going quiet, and the second and later erasures in a run make no sound. And the letters are one
// tile, struck in five places with three weights, firmly to start a run and lighter after, never
// twice in one place running, and softer as letters per second rise, so a burst thickens without
// growing.
//
// The bell is tuned the way a handbell is: its strong modes sit at two and three times the note,
// so a phone or TV speaker that loses the note itself still hears its pitch from the modes above,
// and the energy sits between 1 and 3 kHz where a small speaker is loud. One brief inharmonic mode
// keeps it metal. Nothing above about 5 kHz lasts: it glows, it does not glitter.
//
// Recipes and levels are the sound prototype's, tuned by ear and by measurement on phone and TV
// speakers, with the tile, the cup and the clay retuned as the sound study tunes them; a sound
// built here matches the study's to the sample. Pure: `buildGilt` turns a sample rate into sounds,
// `cues` turns a moment into what to play when.
import { blank, filter, finish, midi, mixInto, puff, ring, rng } from "./dsp";
import type { Mono, Partial, Sound, Stereo } from "./dsp";
import type { Moment } from "./moments";

export const SOUND_NAMES = [
  "strike_0_0",
  "strike_0_1",
  "strike_0_2",
  "strike_1_0",
  "strike_1_1",
  "strike_1_2",
  "strike_2_0",
  "strike_2_1",
  "strike_2_2",
  "strike_3_0",
  "strike_3_1",
  "strike_3_2",
  "strike_4_0",
  "strike_4_1",
  "strike_4_2",
  "set0",
  "set1",
  "bloom",
  "lift0",
  "lift1",
  "clack",
  "heavy0",
  "heavy1",
  "lid",
  "blink",
  "cup",
  "bisque",
  "bell_g4",
  "bell_c5",
  "bell_e5",
  "bell_g5",
  "bell_c6",
  "swell",
] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

/** The room every voice can send to, and its return level. */
export const SPACE = {
  room: { t60: 0.42, lp: 6200, preDelay: 0.006, early: 0.5 },
  roomDb: -6,
} as const;

// ---- The scale ----------------------------------------------------------------------------

/** The tile every letter is: its strongest mode is the C two octaves over the bell's home. */
export const TILE = midi(96);
/** The warm harmonic bloom under a filled word: C an octave under the tile. */
export const BLOOM = midi(84);
/** The heavy tile (a person sitting down, a ballot) rings an octave under it. */
export const HEAVY = midi(84);
/** The cup that calls the vote: G, the note the carried phrase starts from. */
export const CUP = midi(91);

/** Each person sits down on the next note up: C D E G A, and round again. The first is where
 * the first cup always rang, so the room hears the same cup, then a scale. */
export const arrivalNote = (order: number): number =>
  [84, 86, 88, 91, 93][order % 5] as number;

/** The cup's faint ring over its tile: G or A, whichever agrees with the tile's note. */
export const cupNote = (order: number): number =>
  [91, 93, 93, 91, 93][order % 5] as number;

/** Each ballot is a step up: D E G A, toward the phrase that carries the vote. */
export const ballotNote = (n: number): number =>
  [86, 88, 91, 93][Math.max(0, Math.min(3, n - 2))] as number;

/** The rate that plays a sound built at `from` hertz on a note. */
const rateOf = (note: number, from: number): number => midi(note) / from;

// ---- Porcelain's recipes ------------------------------------------------------------------

// A glazed tile's modes (a free square plate's ratios, near enough), as ratios to the strongest,
// with their levels and how long each rings at the prototype's 2250 Hz.
const GLAZE: readonly (readonly [number, number, number])[] = [
  [1, 1.0, 0.05],
  [3580 / 2250, 0.62, 0.036],
  [4815 / 2250, 0.5, 0.028],
  [5960 / 2250, 0.34, 0.02],
  [7650 / 2250, 0.2, 0.014],
  [9675 / 2250, 0.1, 0.01],
];
// The table under it: a short wooden knock.
const TABLE: readonly (readonly [number, number, number])[] = [
  [285, 0.55, 0.07],
  [470, 0.42, 0.05],
  [760, 0.26, 0.034],
];

/** A glazed tile meeting a table, its pitch a number: `main` is where the strongest mode sits,
 * `size` scales the modes (bigger is lower), `ringing` how long the glaze sings, `body` how much
 * table answers, `hard` how sharp the contact is. Ring times keep ring time times frequency what
 * the prototype's tile has, since that product is what the ear reads as the material. */
function tile(
  sr: number,
  seed: number,
  o: {
    main: number;
    size: number;
    ringing: number;
    body: number;
    hard: number;
  },
): Mono {
  const rand = rng(seed);
  const j = (spread: number): number => 1 + (rand() * 2 - 1) * spread;
  const out = blank(sr, 0.5 * Math.max(1, o.ringing * 0.5));
  const scale = 2250 / o.main;
  const partials: Partial[] = GLAZE.map(([ratio, a, t60]) => ({
    f: (o.main * ratio * j(0.002)) / o.size,
    a: a * j(0.25),
    t60: t60 * scale * o.ringing,
    phase: rand() * 0.6,
  }));
  for (const [f, a, t60] of TABLE)
    partials.push({
      f: (f * j(0.05)) / Math.sqrt(o.size),
      a: a * o.body,
      t60: t60 * Math.sqrt(o.size),
      attack: 0.0012,
    });
  ring(out, sr, partials);
  mixInto(
    out,
    puff(sr, rand, { seconds: 0.02, t60: 0.004, hp: 2400 }),
    sr,
    0,
    0.5 * o.hard,
  );
  mixInto(
    out,
    puff(sr, rand, { seconds: 0.05, t60: 0.022, lp: 520, hp: 150 }),
    sr,
    0,
    0.4 * o.body,
  );
  return filter(filter(out, sr, "lowpass", 9500, 0.6), sr, "highpass", 140);
}

/** How much of a mode a contact of a given length excites: the spectrum of a smooth pulse (a
 * raised cosine), which falls away above about one over its length. */
function pulse(hz: number, seconds: number): number {
  const x = hz * seconds;
  if (Math.abs(x - 1) < 1e-6) return 0.5;
  const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
  return Math.abs(sinc / (1 - x * x));
}

/** Where on the tile a letter is struck, from edge (0) to edge (1). */
export const PLACES = [0.08, 0.3, 0.52, 0.74, 0.93] as const;
/** How firmly: light, middling, firm. */
export const WEIGHTS = [0.35, 0.6, 1] as const;

/** One tile, struck. A real tile set down twice has the same modes both times; what changes is
 * where it is touched (which modes are driven, and how much) and how firmly. A firmer strike is a
 * shorter contact, so it drives the high modes harder (Hertz: contact time falls as the fifth
 * root of the speed), and a gentle one still has a fingertip on the tile, which shortens the
 * ring. At full weight in the middle this is the prototype's tile, moved to C. */
function struck(
  sr: number,
  seed: number,
  o: { place: number; weight: number },
): Mono {
  const rand = rng(seed);
  const out = blank(sr, 0.5);
  const contact = (w: number): number => 0.0003 * w ** -0.2;
  const finger = 0.62 + 0.38 * o.weight;
  const scale = 2250 / TILE;
  const partials: Partial[] = GLAZE.map(([ratio, a, t60], i) => {
    const f = TILE * ratio;
    // Where on the tile: each mode has places it answers from and places it does not.
    const shape =
      0.3 +
      0.7 *
        Math.abs(
          Math.sin(Math.PI * (i + 1) * (0.18 + 0.64 * o.place) + 0.5 * i),
        );
    const reach = pulse(f, contact(o.weight)) / pulse(f, contact(1));
    return {
      f,
      a: a * (i === 0 ? 0.85 + 0.15 * shape : shape * 1.25) * reach,
      t60: t60 * scale * finger * (i === 0 ? 1 : 0.8 + 0.4 * rand()),
      attack: contact(o.weight) / 2,
      phase: rand() * 0.6,
    };
  });
  const body = 0.7;
  for (const [f, a, t60] of TABLE)
    partials.push({
      f: f * (1 + (rand() * 2 - 1) * 0.03),
      a: a * body * (0.8 + 0.4 * rand()),
      t60,
      attack: 0.0012,
    });
  ring(out, sr, partials);
  mixInto(
    out,
    puff(sr, rand, { seconds: 0.02, t60: 0.004, hp: 2400 }),
    sr,
    0,
    0.5 * o.weight ** 1.2,
  );
  mixInto(
    out,
    puff(sr, rand, { seconds: 0.05, t60: 0.022, lp: 520, hp: 150 }),
    sr,
    0,
    0.4 * body,
  );
  return filter(filter(out, sr, "lowpass", 9500, 0.6), sr, "highpass", 140);
}

/** Several contacts in one sound: a tile rocking flat, two tiles meeting. */
function hits(
  sr: number,
  seconds: number,
  list: readonly { sound: Mono; at: number; gain: number }[],
): Mono {
  const out = blank(sr, seconds);
  for (const h of list) mixInto(out, h.sound, sr, h.at, h.gain);
  return out;
}

/** A thing that rings: a cup. Each mode is a close pair, so it wavers as a real one does. */
function vessel(
  sr: number,
  seed: number,
  o: {
    f: number;
    ratios: readonly number[];
    t60: number;
    split: number;
    strike: number;
    seconds: number;
  },
): Mono {
  const rand = rng(seed);
  const out = blank(sr, o.seconds);
  const partials: Partial[] = [];
  o.ratios.forEach((r, i) => {
    const f = o.f * r;
    const a = 1 / (1 + i * 1.1);
    const t60 = o.t60 / (1 + i * 0.85);
    partials.push({ f, a, t60 });
    partials.push({
      f: f + o.split * (1 + i * 0.6),
      a: a * 0.6,
      t60: t60 * 0.9,
    });
  });
  ring(out, sr, partials);
  mixInto(
    out,
    puff(sr, rand, { seconds: 0.02, t60: 0.005, hp: 4800 }),
    sr,
    0,
    o.strike,
  );
  return out;
}

/** A quiet, warm harmonic bloom under a filled word: C6 with its octave and fifth underneath,
 * rising softly behind the ceramic attack and settling in about a third of a second. */
function bloom(sr: number, seed: number): Mono {
  const rand = rng(seed);
  const out = blank(sr, 0.5);
  const t60 = 0.3;
  ring(out, sr, [
    {
      f: BLOOM * 0.5,
      a: 0.45,
      t60: t60 * 1.05,
      attack: 0.022,
      phase: rand() * 0.4,
    },
    {
      f: BLOOM * 0.75,
      a: 0.28,
      t60: t60 * 0.95,
      attack: 0.02,
      phase: rand() * 0.4,
    },
    { f: BLOOM, a: 1, t60, attack: 0.016, phase: rand() * 0.4 },
    {
      f: BLOOM + 1.2,
      a: 0.22,
      t60: t60 * 0.9,
      attack: 0.02,
      phase: rand() * 0.4,
    },
    {
      f: BLOOM * 2,
      a: 0.14,
      t60: t60 * 0.45,
      attack: 0.01,
      phase: rand() * 0.4,
    },
  ]);
  return filter(filter(out, sr, "lowpass", 3600, 0.7), sr, "highpass", 120);
}

/** An eyelid: glaze meeting glaze, tiny. */
function lid(sr: number, seed: number, f: number): Mono {
  const o = blank(sr, 0.08);
  ring(o, sr, [
    { f, a: 1, t60: 0.017 },
    { f: f * 1.48, a: 0.55, t60: 0.012 },
    { f: f * 2.02, a: 0.3, t60: 0.008 },
  ]);
  mixInto(
    o,
    puff(sr, rng(seed), { seconds: 0.01, t60: 0.002, hp: 5000 }),
    sr,
    0,
    0.25,
  );
  return o;
}

// ---- The gold bell ------------------------------------------------------------------------

// ratio, level, seconds to fall 60 dB (at C5), the pair's beat in hertz, the mode's rise
const MODES: readonly (readonly [number, number, number, number, number])[] = [
  // The hum: the bowl's body, for a TV. A phone drops it and loses nothing it needs.
  [0.5, 0.2, 5.2, 0.6, 0.006],
  [1, 1, 5, 1.1, 0.003],
  // The octave and the twelfth, harmonic, so the pitch is still there with the note gone.
  [2, 0.74, 4, 1.7, 0.004],
  [3, 0.62, 3, 2.3, 0.005],
  // The metal: one inharmonic mode, gone quickly.
  [4.18, 0.1, 0.62, 3.1, 0.006],
  [5.43, 0.045, 0.38, 3.9, 0.007],
];

/** Each mode as a strong partial and a weak twin a hertz or two off, so it swells and ebbs
 * slowly. The twin is a third of the strength and sits on a different side of the note in each
 * ear: the glow moves across the room, and a single speaker (a phone, most TVs) never goes dark,
 * as equal twins summed to one speaker would about once a second. */
function glow(
  beat: number,
  ear: number,
): readonly (readonly [number, number])[] {
  return [
    [0, 1],
    [ear > 0 ? beat : -beat * 0.85, 0.36],
  ];
}

/** One struck note of the gold. Higher notes ring shorter and are struck softer, as a real set
 * of bells is, so the top of a phrase never turns to tinkle. */
function bell(sr: number, note: number, seed: number): Stereo {
  const f0 = midi(note);
  const shorter = (523.25 / f0) ** 0.55;
  const side = (ear: number, s: number): Mono => {
    const rand = rng(s);
    const out = blank(sr, 6.5 * Math.max(1, shorter));
    const partials: Partial[] = [];
    for (const [ratio, a, t60, beat, attack] of MODES) {
      const f = f0 * ratio;
      // Air and a small speaker both favour the middle; keep the top from leading.
      const tame = 1 / (1 + (f / 4200) ** 2);
      for (const [df, g] of glow(beat, ear))
        partials.push({
          f: f + df,
          a: a * tame * g,
          t60: t60 * shorter,
          attack,
          phase: rand() * 0.4,
        });
    }
    ring(out, sr, partials);
    // The mallet: felt on metal, a soft low thump and no click.
    mixInto(
      out,
      puff(sr, rand, { seconds: 0.05, t60: 0.014, lp: 1400, hp: 180 }),
      sr,
      0,
      0.22,
    );
    return filter(out, sr, "highpass", 110);
  };
  return { l: side(1, seed), r: side(-1, seed + 1) };
}

/** The bowl made to sing before it is struck: a rim rubbed faster and faster, the gold's own C
 * rising out of nothing. It carries the finish's lift-off, pitched and steady, with no rush of
 * noise. */
function swell(sr: number, seconds: number): Stereo {
  const f0 = midi(72);
  const side = (ear: number): Mono => {
    const out = blank(sr, seconds + 3.6);
    const n = Math.floor(seconds * sr);
    for (const [ratio, a, beat] of [
      [0.5, 0.35, 0.6],
      [1, 1, 1.1],
      [2, 0.42, 1.7],
      [3, 0.2, 2.3],
    ] as const) {
      for (const [df, g] of glow(beat, ear)) {
        const w = (Math.PI * 2 * (f0 * ratio + df)) / sr;
        for (let i = 0; i < out.length; i++) {
          // Up as the cube of the time, so most of the growth comes last; then let go.
          const x = i / n;
          const env =
            i < n ? x * x * x : Math.exp((-6.908 * (i - n)) / sr / 3.2);
          out[i] = (out[i] as number) + a * g * env * Math.sin(w * i);
        }
      }
    }
    return out;
  };
  return { l: side(1), r: side(-1) };
}

const NOTES = { g4: 67, c5: 72, e5: 76, g5: 79, c6: 84 } as const;
type Note = keyof typeof NOTES;

// ---- Building -----------------------------------------------------------------------------

/** One sound by name, at a sample rate. Each recipe seeds its own randomness, so a sound is the
 * same whichever others are built, and in whatever order. */
export function buildSound(sr: number, name: SoundName): Sound {
  const done = <T extends Sound>(s: T): T => finish(s, sr, 0.9);
  const strike = /^strike_(\d)_(\d)$/.exec(name);
  if (strike) {
    // The letter: one tile on C, struck at a place with a weight.
    const p = Number(strike[1]);
    const w = Number(strike[2]);
    return done(
      struck(sr, 1200 + p * 10 + w, {
        place: PLACES[p] as number,
        weight: WEIGHTS[w] as number,
      }),
    );
  }
  const set = /^set(\d)$/.exec(name);
  if (set) {
    // A word's last tile rocks flat: the same tile, so the same pitch at every contact, coming
    // quicker and fainter.
    const i = Number(set[1]);
    const at = (seed: number, ringing: number, body: number, hard: number) =>
      tile(sr, seed, { main: TILE, size: 1, ringing, body, hard });
    const c = at(220 + i, 1.1, 0.3, 0.5);
    return done(
      hits(sr, 0.4, [
        { sound: at(200 + i, 1.5, 0.7, 1), at: 0, gain: 1 },
        { sound: at(210 + i, 1.3, 0.5, 0.7), at: 0.036, gain: 0.5 },
        { sound: c, at: 0.059, gain: 0.3 },
        { sound: c, at: 0.073, gain: 0.16 },
      ]),
    );
  }
  const lift = /^lift(\d)$/.exec(name);
  if (lift) {
    // A tile lifted: warm fingers and a soft scrape around 1.4 to 1.8 kHz, no knock.
    const i = Number(lift[1]);
    const rand = rng(300 + i);
    const out = blank(sr, 0.16);
    mixInto(
      out,
      puff(sr, rand, {
        seconds: 0.14,
        t60: 0.06,
        attack: 0.012,
        bp: [1300 + i * 160, 1.5],
        lp: 1900,
      }),
      sr,
      0,
      1,
    );
    ring(out, sr, [
      { f: midi(i === 0 ? 88 : 91), a: 0.06, t60: 0.03, at: 0.012 },
    ]);
    return done(out);
  }
  const heavy = /^heavy(\d)$/.exec(name);
  if (heavy)
    // Something with weight set down: a person arriving, a ballot. Built on C, played on its note.
    return done(
      tile(sr, 500 + Number(heavy[1]), {
        main: HEAVY * 2,
        size: 2,
        ringing: 3.4,
        body: 1.2,
        hard: 0.7,
      }),
    );
  const note = /^bell_([a-g]\d)$/.exec(name);
  if (note) {
    const key = note[1] as Note;
    // Seeds 40, 42, 44 ... in the notes' order, as the prototype numbered them.
    const seed = 40 + 2 * Object.keys(NOTES).indexOf(key);
    return done(bell(sr, NOTES[key], seed));
  }
  switch (name) {
    case "bloom":
      return done(bloom(sr, 250));
    case "clack": {
      // Tile on tile: someone wrote over someone. Two tiles a step apart, D and E, with a soft
      // mid-band shift an octave under them so it reads as a tile moving, not a dry click.
      const hard = (seed: number, note: number, ringing: number, h: number) =>
        tile(sr, seed, {
          main: midi(note),
          size: 1,
          ringing,
          body: 0.14,
          hard: h,
        });
      const out = hits(sr, 0.3, [
        { sound: hard(400, 98, 1.3, 1.5), at: 0, gain: 1 },
        { sound: hard(401, 100, 1.2, 1.3), at: 0.009, gain: 0.8 },
      ]);
      ring(out, sr, [
        { f: midi(86), a: 0.11, t60: 0.042, attack: 0.0015 },
        { f: midi(88), a: 0.088, t60: 0.038, attack: 0.0015, at: 0.009 },
      ]);
      return done(out);
    }
    case "lid":
      return done(lid(sr, 600, 4300));
    case "blink":
      return done(
        hits(sr, 0.3, [
          { sound: lid(sr, 601, 4100), at: 0, gain: 0.8 },
          { sound: lid(sr, 602, 4700), at: 0.118, gain: 1 },
        ]),
      );
    case "cup":
      // A spoon on a cup: how a room is asked for its attention. On G, so the vote is asked on
      // the note its carried phrase answers from.
      return done(
        vessel(sr, 700, {
          f: CUP,
          ratios: [1, 2.34, 4.07, 6.15, 7.98],
          t60: 0.8,
          split: 3.1,
          strike: 0.3,
          seconds: 1.1,
        }),
      );
    case "bisque": {
      // Unglazed clay: the dull knock of a square the check marks. Not a buzzer; it has no
      // opinion. On the bell's home note, so it sits inside the phrase it lands under.
      const k = midi(72) / 540;
      const out = blank(sr, 0.12);
      ring(out, sr, [
        { f: 540 * k, a: 1, t60: 0.032, attack: 0.001 },
        { f: 985 * k, a: 0.6, t60: 0.024 },
        { f: 1660 * k, a: 0.34, t60: 0.016 },
        { f: 2480 * k, a: 0.16, t60: 0.01 },
      ]);
      mixInto(
        out,
        puff(sr, rng(900), { seconds: 0.03, t60: 0.012, lp: 1900 }),
        sr,
        0,
        0.5,
      );
      return done(out);
    }
    case "swell":
      return done(swell(sr, 0.95));
    default:
      throw new Error(`no recipe for ${name}`);
  }
}

/** Every sound Gilt plays, at a sample rate. */
export function buildGilt(sr: number): Record<SoundName, Sound> {
  const out = {} as Record<SoundName, Sound>;
  for (const name of SOUND_NAMES) out[name] = buildSound(sr, name);
  return out;
}

// ---- Cues ---------------------------------------------------------------------------------

/** One sound to play: when (seconds on the audio clock), how loud (decibels against the sound as
 * built), and the rest of the prototype mixer's options. */
export interface Play {
  name: SoundName;
  at: number;
  db: number;
  rate?: number;
  /** -1 left to 1 right. */
  pan?: number;
  /** Send to the room, in decibels against the voice. */
  room?: number;
  /** A lowpass on this voice, in hertz. */
  lp?: number;
  /** Fade the voice out over `fade` seconds from `fadeAt` after it starts: a damped note. */
  fadeAt?: number;
  fade?: number;
}

/** What the hand remembers between letters, over one night. */
export interface Hand {
  /** When each of the last second's letters sounded. */
  letters: number[];
  lastLetter: number;
  /** Letters since the hand last rested. */
  run: number;
  lastPlace: number;
  lastErase: number;
}

export const freshHand = (): Hand => ({
  letters: [],
  lastLetter: -Infinity,
  run: 0,
  lastPlace: -1,
  lastErase: -Infinity,
});

/** A hand rests this long before the next letter starts a run, and an erasure sounds again. */
const REST_LETTER = 1.2;
const REST_ERASE = 1.5;
/** Each letter's level by weight: light, middling, firm. */
const STRIKE_DB = [-19, -16, -12.5] as const;

/** What a cue may ask of its player: the night's one random source, the governor on anything
 * dense (true at most once per `gap` seconds for a key), and the hand that plays the letters. */
export interface CueCtx {
  rand: () => number;
  gate: (key: string, gap: number, at: number) => boolean;
  hand: Hand;
}

/** A note of a phrase: which, when (seconds from its start), how loud, and when a hand damps it
 * so a passing note does not muddy the next. */
type Step = readonly [Note, number, number, number?];

function phrase(
  at: number,
  steps: readonly Step[],
  o: { db: number; room: number },
): Play[] {
  return steps.map(([note, dt, db, damp]) => ({
    name: `bell_${note}`,
    at: at + dt,
    db: o.db + db,
    room: o.room,
    ...(damp !== undefined ? { fadeAt: damp, fade: 0.9 } : {}),
  }));
}

// The finish: G C E, a held G; E G, and home on the high C with the middle C under it. The climb
// gets louder as it goes; the passing notes are damped so only the home chord is left ringing.
const FINISH: readonly Step[] = [
  ["g4", 0, -6, 0.5],
  ["c5", 0.12, -5, 0.5],
  ["e5", 0.24, -4.5, 0.5],
  ["g5", 0.36, -2.5, 0.62],
  ["e5", 0.72, -6, 0.3],
  ["g5", 0.84, -4, 0.3],
  ["c6", 0.96, 0],
  ["c5", 0.965, -3],
];

// The vote carried: down to home, not up to a cheer. The check's marks land under it, and a
// bright rise there would sound like praise while it marks squares.
const CARRIED: readonly Step[] = [
  ["g5", 0, -5, 0.3],
  ["e5", 0.09, -4, 0.3],
  ["c5", 0.18, 0],
];

// The letter that ends a silence: up the chord and left open on G, because the solve is not over.
const ACQUIRED: readonly Step[] = [
  ["c5", 0, -5, 0.25],
  ["e5", 0.06, -3, 0.3],
  ["g5", 0.12, 0],
];

/** What Gilt plays for a moment at `at`. */
export function cues(m: Moment, at: number, x: CueCtx): Play[] {
  switch (m.k) {
    case "arrive": {
      // A cup set down on its saucer: someone has sat down, on the next note up the scale.
      const plays: Play[] = [
        {
          name: m.order % 2 === 0 ? "heavy0" : "heavy1",
          at,
          db: -4,
          rate: rateOf(arrivalNote(m.order), HEAVY),
          pan: -0.5 + m.order * 0.14,
          room: -12,
        },
        {
          name: "cup",
          at: at + 0.004,
          db: -24,
          rate: rateOf(cupNote(m.order), CUP),
          room: -10,
        },
      ];
      // He blinks at whoever came in, when the screen shows him blink: once for people who come
      // in together.
      if (m.blink) plays.push({ name: "blink", at: at + 0.3, db: -15 });
      return plays;
    }
    case "leave":
      // Someone going is the strip's to show, not the room's to hear.
      return [];
    case "key": {
      const hand = x.hand;
      if (m.erase) {
        // A run of erasures is one thought: it sounds once.
        const inRun = at - hand.lastErase < REST_ERASE;
        hand.lastErase = at;
        if (inRun || !x.gate("key", 0.028, at)) return [];
        return [
          {
            name: m.i % 2 === 0 ? "lift0" : "lift1",
            at,
            db: -21,
            pan: m.x * 0.6,
          },
        ];
      }
      if (!x.gate("key", 0.028, at)) return [];
      const pan = m.x * 0.6;
      const rested = at - hand.lastLetter > REST_LETTER;
      hand.lastLetter = at;
      hand.run = rested ? 0 : hand.run + 1;
      hand.letters = hand.letters.filter((t) => at - t < 1);
      hand.letters.push(at);
      // The more letters a second, the softer each: a burst thickens and barely grows.
      const thin = -8 * Math.log10(Math.max(1, hand.letters.length / 3));
      if (m.over) return [{ name: "clack", at, db: -15 + thin, pan }];
      if (m.words > 0) {
        const plays: Play[] = [
          {
            name: m.i % 2 === 0 ? "set0" : "set1",
            at,
            db: -10,
            pan,
            room: -16,
          },
          { name: "bloom", at, db: -12, pan, room: -12 },
        ];
        if (m.words > 1)
          plays.push(
            {
              name: (m.i + 1) % 2 === 0 ? "set0" : "set1",
              at: at + 0.085,
              db: -13,
              pan,
            },
            {
              name: "bloom",
              at: at + 0.085,
              db: -12.5,
              rate: rateOf(91, BLOOM),
              pan,
              room: -12,
            },
          );
        return plays;
      }
      // The letter that starts a run is set down firmly; the rest fall light and lighter, in
      // twos, with the odd one out. Never twice running in one place.
      let weight = rested || m.first ? 2 : hand.run % 2 === 1 ? 0 : 1;
      if (weight < 2 && x.rand() < 0.25) weight = 1 - weight;
      let place = Math.floor(x.rand() * PLACES.length);
      if (place === hand.lastPlace) place = (place + 1) % PLACES.length;
      hand.lastPlace = place;
      return [
        {
          name: `strike_${place}_${weight}` as SoundName,
          at,
          db: (STRIKE_DB[weight] as number) + x.rand() * 1.2 + thin,
          pan,
        },
      ];
    }
    case "doze":
      // Quiet means quiet: the lights go down in silence.
      return [];
    case "wake": {
      const plays: Play[] = m.eyes
        ? [{ name: "lid", at: at + 0.07, db: -13, rate: 1.16 }]
        : [];
      return [...plays, ...phrase(at + 0.03, ACQUIRED, { db: -11, room: -8 })];
    }
    case "voteOpen":
      return [0, 0.21, 0.42].map((dt, i) => ({
        name: "cup",
        at: at + dt,
        db: -10.5 + i,
        rate: 1 + (i - 1) * 0.004,
        room: -13,
      }));
    case "ballot":
      return [
        {
          name: m.n % 2 === 0 ? "heavy0" : "heavy1",
          at,
          db: -9,
          // A step up the scale each, toward the phrase that carries the vote.
          rate: rateOf(ballotNote(m.n), HEAVY),
          pan: -0.4 + m.n * 0.16,
          room: -14,
        },
      ];
    case "votePass":
      return [
        // Set down on G, the note the vote was called on and the phrase answers from.
        { name: "heavy0", at, db: -8.5, rate: rateOf(79, HEAVY), room: -12 },
        ...phrase(at + 0.03, CARRIED, { db: -10.5, room: -9 }),
      ];
    case "mark":
      // Every mark the same knock: a line that fell with each one would be an opinion.
      return [
        {
          name: "bisque",
          at,
          db: -8 - x.rand() * 1.5,
          pan: m.x * 0.6,
          room: -14,
        },
      ];
    case "finish":
      return [
        { name: "swell", at, db: -15, room: -10 },
        ...phrase(at + 0.02, FINISH, { db: -5, room: -8 }),
      ];
  }
}

/** The hello when sound comes on: a blink and the gold's middle C, far off. */
export function greet(at: number): Play[] {
  return [
    { name: "blink", at, db: -12 },
    { name: "bell_c5", at: at + 0.3, db: -15, lp: 3200, room: -8 },
  ];
}
