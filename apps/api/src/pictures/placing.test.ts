import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { toClientPuzzle } from "@crossy/protocol";
import type { ServerPuzzle, Solution } from "@crossy/protocol";
import { drawGif, drawPng, pngChunk } from "./drawn";
import { placePictures, readSent } from "./placing";
import type { PlacedPicture } from "./placing";
import type { PictureStore } from "./store";

const puzzle: ServerPuzzle = {
  rows: 1,
  cols: 1,
  blocks: [],
  circles: [],
  clues: { across: [], down: [] },
  solution: ["A" as Solution],
};
const frame = { x: -0.1, y: -0.1, w: 1.2, h: 1.2 };
const board: PlacedPicture = { place: "board", frame, alt: "A brick wall" };
const ending: PlacedPicture = { place: "ending", frame, alt: null, over: true };
const hashOf = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const base64 = (bytes: Buffer) => bytes.toString("base64");
const memory = () => {
  const kept = new Map<string, Uint8Array>();
  const store: PictureStore = {
    put: (hash, bytes) => Promise.resolve(void kept.set(hash, bytes)),
    get: (hash) => Promise.resolve(kept.get(hash) ?? null),
  };
  return { kept, store };
};

describe("pictures sent with a puzzle", () => {
  it("are kept clean, by the hash of the clean copy, and named by the puzzle", async () => {
    const { kept, store } = memory();
    const taken = pngChunk("tEXt", Buffer.from("Place\0home"));
    const sent = readSent([
      { place: "board", data: base64(drawPng(2, 2, undefined, [taken])) },
      { place: "ending", data: base64(drawGif(2, 2)) },
    ]);
    const made = await placePictures(store, puzzle, [board, ending], sent);
    const [wall, film] = [hashOf(drawPng(2, 2)), hashOf(drawGif(2, 2))];
    expect(made).toEqual({
      missing: false,
      puzzle: {
        ...puzzle,
        art: [{ picture: wall, alt: "A brick wall", frame }],
        ending: { art: [{ picture: film, alt: null, frame, over: true }] },
      },
    });
    expect([...kept.keys()]).toEqual([wall, film]);
    // INV-6: the people who solve it are told of the wall, and nothing of the film.
    const told = JSON.stringify(toClientPuzzle(made.puzzle));
    expect(told).toContain(wall);
    expect(told).not.toContain(film);
    expect(told).not.toContain("ending");
  });

  it("never stop a puzzle: with no bucket, a bucket that fails, or a broken picture it comes in without", async () => {
    const said = vi.spyOn(console, "error").mockReturnValue();
    const whole = readSent([{ place: "board", data: base64(drawPng(2, 2)) }]);
    const cut = drawPng(2, 2).subarray(0, 40);
    const down: PictureStore = {
      put: () => Promise.reject(new Error("503")),
      get: () => Promise.resolve(null),
    };
    for (const [store, sent] of [
      [undefined, whole],
      [down, whole],
      [memory().store, readSent([{ place: "board", data: base64(cut) }])],
      [memory().store, readSent([{ place: "board", data: "!!" }])],
      [memory().store, readSent([])],
    ] as const)
      expect(await placePictures(store, puzzle, [board], sent)).toEqual({
        puzzle,
        missing: true,
      });
    expect(said).toHaveBeenCalledTimes(1);
    said.mockRestore();
  });

  it("INV-6: an ending that is missing is said to nobody", async () => {
    expect(
      await placePictures(undefined, puzzle, [ending], readSent([])),
    ).toEqual({ puzzle, missing: false });
  });

  it("that the document does not have are passed over, and one that lies nowhere near the board is left out", async () => {
    const { kept, store } = memory();
    const sent = readSent([{ place: "board", data: base64(drawPng(2, 2)) }]);
    expect(await placePictures(store, puzzle, [], sent)).toEqual({
      puzzle,
      missing: false,
    });
    for (const wrong of [
      { x: 26 },
      { y: -26 },
      { w: 0 },
      { h: 76 },
      { w: NaN },
    ])
      expect(
        await placePictures(
          store,
          puzzle,
          [{ ...board, frame: { ...frame, ...wrong } }],
          sent,
        ),
      ).toEqual({ puzzle, missing: true });
    expect(kept.size).toBe(0);
  });

  it("are read one for each place, whatever else is sent", () => {
    const data = base64(drawPng(1, 1));
    expect(readSent(undefined).size).toBe(0);
    expect(readSent({ place: "board", data }).size).toBe(0);
    expect(
      readSent([null, { place: "ending", data }, { place: "board", data }])
        .size,
    ).toBe(1); // no further than there are places
    expect([
      ...readSent([
        { place: "board", data },
        { place: "board", data: "second" },
      ]),
    ]).toEqual([["board", data]]);
    expect(
      readSent([
        { place: "sky", data },
        { place: "board", data: 7 },
      ]).size,
    ).toBe(0);
  });
});
