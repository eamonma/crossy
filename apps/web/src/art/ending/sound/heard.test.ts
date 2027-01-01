// What the kit makes, in numbers (heard.json). The phones make the same sounds from the same recipes in their own
// languages, and their tests read this file by path. HEARD=1 writes it again, after a recipe was changed by ear.
import { readFileSync, writeFileSync } from "node:fs";
import { STAGE_SOUNDS } from "@crossy/protocol/stage";
import type { StageSound } from "@crossy/protocol/stage";
import { expect, it } from "vitest";
import { channels, roomResponse } from "../../../sound/dsp";
import type { Sound } from "../../../sound/dsp";
import { makeSound } from "./kit";
import { ROOM } from "./outlet";

const RATE = 24_000;
const FILE = new URL("./heard.json", import.meta.url);
/** Each at the note it has where a show says none, and some at another. */
const ASKED: readonly (readonly [StageSound, number | null])[] = [
  ...STAGE_SOUNDS.map((sound) => [sound, null] as const),
  ["step", 64],
  ["pluck", 55],
  ["bell", 96],
  ["honk", 72],
  ["creak", 48],
  ["thud", 24],
  ["drone", 50],
  ["pop", 108],
];

const STEPS = 61;
/** Each side: how long it is, how strong, and some of its samples, evenly along it. */
const told = (made: Sound) =>
  channels(made).map((side) => {
    const power = side.reduce((sum, v) => sum + v * v, 0) / side.length;
    return {
      length: side.length,
      rms: Number(Math.sqrt(power).toFixed(7)),
      some: Array.from({ length: STEPS }, (_, i) =>
        Number(side[Math.floor((i * side.length) / STEPS)]!.toFixed(6)),
      ),
    };
  });

it("the numbers that the phones are held to are what the kit makes", () => {
  const now = {
    rate: RATE,
    room: told(roomResponse(RATE, ROOM)),
    sounds: ASKED.map(([sound, note]) => ({
      sound,
      note,
      sides: told(makeSound(RATE, sound, note ?? undefined)),
    })),
  };
  if (process.env["HEARD"] === "1")
    writeFileSync(FILE, `${JSON.stringify(now)}\n`);
  const kept = JSON.parse(readFileSync(FILE, "utf8")) as typeof now;
  expect(now.sounds.map(({ sound, note }) => [sound, note])).toEqual(
    kept.sounds.map(({ sound, note }) => [sound, note]),
  );
  const sides = ({ room, sounds }: typeof now) => [
    ...room,
    ...sounds.flatMap((one) => one.sides),
  ];
  sides(now).forEach((side, i) => {
    const was = sides(kept)[i]!;
    expect(side.length).toBe(was.length);
    expect(side.rms).toBeCloseTo(was.rms, 5);
    side.some.forEach((v, n) => expect(v).toBeCloseTo(was.some[n]!, 4));
  });
});
