// The piece as it is put together from its files, in numbers small enough to read.
import { NOTES } from "@crossy/finish-sound";
import { describe, expect, it, vi } from "vitest";
import { NOTE_FILES } from "./files";
import { bringPiece, mixed, pieceOf } from "./piece";
import type { PieceFiles } from "./piece";

const flat = (length: number, l: number, r = l) => ({
  l: new Float32Array(length).fill(l),
  r: new Float32Array(length).fill(r),
});
/** A thousand samples a second, so a sample is a millisecond. */
const FILES: PieceFiles = {
  rate: 1000,
  chords: flat(5200, 0.25),
  notes: new Map(NOTES.map((note) => [note, flat(4, 1, 0.5)])),
};

describe("the piece", () => {
  it("has a file for every note that the rule can make, and no other", () => {
    expect([...NOTE_FILES.keys()]).toEqual(NOTES);
  });

  it("starts each note's file at its time, as loud in each ear as the rule says, over the chords", () => {
    const { l, r } = mixed(FILES, [
      { note: 74, at: 10, left: 0.5, right: 0.25, squares: [0] },
      { note: 76, at: 12, left: 0.25, right: 0.5, squares: [1] },
    ]);
    expect([...l.slice(9, 17)]).toEqual([0.25, 0.75, 0.75, 1, 1, 0.5, 0.5, 0.25]); // prettier-ignore
    expect([...r.slice(9, 17)]).toEqual([0.25, 0.375, 0.375, 0.625, 0.625, 0.5, 0.5, 0.25]); // prettier-ignore
    expect(l).toHaveLength(5200);
    expect(FILES.chords.l[10]).toBe(0.25);
  });

  it("is the chords alone for a puzzle that is all black", () => {
    const { l } = pieceOf(FILES, { cols: 2, rows: 1, blocks: new Set([0, 1]) });
    expect(l).toEqual(FILES.chords.l);
  });

  it("INV-6: asks for every file, whatever the puzzle", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      asked.push(url);
      return Promise.resolve(new Response(new Uint8Array(4)));
    });
    const files = await bringPiece({
      sampleRate: 48000,
      decodeAudioData: () =>
        Promise.resolve({
          numberOfChannels: 1,
          getChannelData: () => new Float32Array(1),
        } as unknown as AudioBuffer),
    });
    vi.unstubAllGlobals();
    expect(new Set(asked).size).toBe(1 + NOTES.length);
    expect([...files.notes.keys()]).toEqual(NOTES);
  });
});
