// The files that every app plays (../sounds), as they are and not as they sound: scripts/compare.ts is for that.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NOTES } from "./index";

const SOUNDS = new URL("../sounds/", import.meta.url);
const files = new Map(
  readdirSync(SOUNDS).map((name) => [
    name,
    readFileSync(new URL(name, SOUNDS)),
  ]),
);

describe("the sounds", () => {
  it("are the chords, and one for each note that a puzzle can play", () => {
    expect([...files.keys()].sort()).toEqual(
      ["chords.mp3", ...NOTES.map((note) => `${note}.mp3`)].sort(),
    );
  });

  it("are small enough to be brought before they are needed", () => {
    const all = [...files.values()].reduce(
      (sum, { length }) => sum + length,
      0,
    );
    expect(all).toBeLessThan(250_000);
  });

  it("each say how much silence the encoder put before them, so that a decoder takes it away", () => {
    for (const [name, bytes] of files) {
      const start = bytes.subarray(0, 400).toString("latin1");
      expect(start, name).toMatch(/Xing|Info/);
      expect(start, name).toMatch(/LAME|Lavc/);
    }
  });
});
