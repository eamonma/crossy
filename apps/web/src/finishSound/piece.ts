// The piece itself: its files brought and decoded, and one finish put together out of them. The website plays it
// (speaker.ts) and so does a party TV, through its own player (party/sound/player.ts).
import { readNotes } from "@crossy/finish-sound";
import type { Grid, Note } from "@crossy/finish-sound";

/** One sound, an ear at a time. */
export interface Stereo {
  readonly l: Float32Array;
  readonly r: Float32Array;
}
export interface PieceFiles {
  readonly rate: number;
  /** All that is the same every time. */
  readonly chords: Stereo;
  readonly notes: ReadonlyMap<number, Stereo>;
}

/** Every file, decoded at the rate of whoever will play it. */
export async function bringPiece(
  ctx: Pick<BaseAudioContext, "decodeAudioData" | "sampleRate">,
): Promise<PieceFiles> {
  // Where they are is not in the page's own code: a page that never sounds has nothing of them.
  const { CHORDS, NOTE_FILES } = await import("./files");
  const bring = async (url: string): Promise<Stereo> => {
    const answer = await globalThis.fetch(url);
    if (!answer.ok) throw new Error(`${answer.status} ${url}`);
    const sound = await ctx.decodeAudioData(await answer.arrayBuffer());
    return {
      l: sound.getChannelData(0),
      r: sound.getChannelData(sound.numberOfChannels - 1),
    };
  };
  const [chords, ...notes] = await Promise.all([
    bring(CHORDS),
    ...[...NOTE_FILES].map(
      async ([note, url]) => [note, await bring(url)] as const,
    ),
  ]);
  return { rate: ctx.sampleRate, chords, notes: new Map(notes) };
}

/** The chords with the notes over them, as one sound. */
export function mixed(
  { rate, chords, notes }: PieceFiles,
  played: readonly Note[],
): Stereo {
  const [l, r] = [chords.l.slice(), chords.r.slice()];
  for (const { note, at, left, right } of played) {
    const sound = notes.get(note);
    if (sound === undefined) continue;
    const from = Math.round((at / 1000) * rate);
    for (const [to, one, loud] of [
      [l, sound.l, left],
      [r, sound.r, right],
    ] as const) {
      const end = Math.min(one.length, to.length - from);
      for (let i = 0; i < end; i += 1) to[from + i]! += one[i]! * loud;
    }
  }
  return { l, r };
}

/** What a puzzle sounds like when it is finished. Put together only then: until a puzzle is finished nothing here
 * is done for it. */
export const pieceOf = (files: PieceFiles, puzzle: Grid): Stereo =>
  mixed(files, readNotes(puzzle));
