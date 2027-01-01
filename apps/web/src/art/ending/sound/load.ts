// The sounds of one show, made ready: each that it says at the note it says it, out of the way of the picture, and the
// chord that it comes home on. That is the chord the finish's piece lands on (packages/finish-sound), cut out of its
// file, so a finish with a show and one without come home to the same place. Asked for only by a screen whose sound
// is on.
import { LANDS_AT } from "@crossy/finish-sound";
import type { Heard } from "@crossy/stage";
import type { Player } from "../../../party/sound/player";
import { makeSound } from "./kit";
import type { Ask, Made } from "./kit.worker";

export const nameOf = ({ sound, note }: Pick<Heard, "sound" | "note">) =>
  `show ${sound}${note === undefined ? "" : ` ${note}`}`;

/** Hands each to the player as it is ready. What does not come is not heard. */
export async function bringSounds(
  player: Player,
  heard: readonly Heard[],
): Promise<void> {
  const asks = new Map<string, Ask["sounds"][number]>();
  for (const one of heard)
    if (one.sound !== "home" && !player.has(nameOf(one)))
      asks.set(nameOf(one), {
        name: nameOf(one),
        sound: one.sound,
        note: one.note,
      });
  await Promise.allSettled([
    bringHome(player),
    asks.size > 0 && make(player, [...asks.values()]),
  ]);
}

async function bringHome(player: Player): Promise<void> {
  const name = nameOf({ sound: "home" });
  if (player.has(name)) return;
  const { CHORDS } = await import("../../../finishSound/files");
  const answer = await globalThis.fetch(CHORDS);
  if (!answer.ok) return;
  const chords = await player.ctx.decodeAudioData(await answer.arrayBuffer());
  const last = chords.numberOfChannels - 1;
  player.add(name, {
    l: landing(chords.getChannelData(0), chords.sampleRate),
    r: landing(chords.getChannelData(last), chords.sampleRate),
  });
}

/** The piece from its landing on. What is left of the chord before is 19 dB under it there, and goes. */
const RISE_S = 0.006;
export function landing(piece: Float32Array, rate: number): Float32Array {
  const rise = Math.round(RISE_S * rate);
  const cut = piece.slice(Math.round((LANDS_AT / 1000) * rate) - rise);
  for (let i = 0; i < rise; i += 1) cut[i] = cut[i]! * (i / rise);
  return cut;
}

function make(player: Player, sounds: Ask["sounds"]): Promise<void> {
  const { sampleRate } = player.ctx;
  const here = async (): Promise<void> => {
    for (const { name, sound, note } of sounds) {
      await new Promise((done) => setTimeout(done, 0));
      player.add(name, makeSound(sampleRate, sound, note));
    }
  };
  if (typeof Worker === "undefined") return here();
  return new Promise((done) => {
    const worker = new Worker(new URL("./kit.worker.ts", import.meta.url), {
      type: "module",
    });
    let left = sounds.length;
    worker.onmessage = ({ data }: MessageEvent<Made>) => {
      const [l, r] = data.sides as [Float32Array, Float32Array?];
      player.add(data.name, r === undefined ? l : { l, r });
      left -= 1;
      if (left > 0) return;
      worker.terminate();
      done();
    };
    worker.onerror = () => {
      worker.terminate();
      void here().then(done);
    };
    worker.postMessage({ sampleRate, sounds } satisfies Ask);
  });
}
