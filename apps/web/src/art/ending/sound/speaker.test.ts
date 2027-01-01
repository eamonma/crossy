// A show's sounds by its own clock: each once, on its moment, and none where nobody is to hear it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Heard } from "@crossy/stage";
import { Speaker } from "./speaker";

const SOUNDS: readonly Heard[] = [
  { at: 1000, sound: "pop" },
  { at: 1400, sound: "bell", note: 84 },
  { at: 3000, sound: "home" },
];
/** What was asked to be played, and when that is in the show. */
function play({ delay = 0, hears = true } = {}) {
  const began = vi.fn();
  const asked: [name: string, at: number][] = [];
  const faded: string[] = [];
  let ms = 0;
  const speaker = new Speaker(
    {
      delay,
      cue: ({ name, in: wait }) => {
        if (!hears) return null;
        asked.push([name, Math.round(ms + (wait + delay) * 1000)]);
        return { fade: () => faded.push(name) };
      },
    },
    SOUNDS,
    began,
  );
  const tick = (...times: number[]): void => {
    for (const time of times) speaker.tick((ms = time));
  };
  return { speaker, asked, faded, tick, began };
}
const every = (step: number, until: number): number[] =>
  Array.from({ length: Math.floor(until / step) + 1 }, (_, i) => i * step);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a show's sounds", () => {
  it("each is heard once and on its moment, whatever the frames do", () => {
    for (const step of [16, 90, 200]) {
      const { asked, tick } = play();
      tick(...every(step, 3000));
      expect(asked).toEqual([
        ["show pop", 1000],
        ["show bell 84", 1400],
        ["show home", 3000],
      ]);
    }
  });

  it("through a speaker that is slow to sound they are sent as much sooner", () => {
    const { asked, tick } = play({ delay: 0.18 });
    tick(...every(16, 3000));
    expect(asked.map(([, at]) => at)).toEqual([1000, 1400, 3000]);
  });

  it("what a page that was away did not play is not heard late, nor all at once", () => {
    const { asked, tick } = play();
    tick(0, 16, 2000, 2016);
    expect(asked).toEqual([]);
    tick(3000);
    expect(asked).toEqual([["show home", 3000]]);
  });

  it("skipped, what sounds is gone in a breath; one that came home rings out", () => {
    const skipped = play();
    skipped.tick(...every(16, 1300));
    skipped.speaker.end();
    expect(skipped.faded).toEqual(["show pop", "show bell 84"]);
    const whole = play();
    whole.tick(...every(16, 3000));
    whole.speaker.end();
    expect(whole.faded).toEqual([]);
  });

  it("asked for again they are heard again", () => {
    const { speaker, asked, tick } = play();
    tick(...every(16, 1000));
    speaker.end();
    tick(...every(16, 1000));
    expect(asked.map(([name]) => name)).toEqual(["show pop", "show pop"]);
  });

  it("it says that it is heard as its first sound begins, and never where none is", () => {
    const heard = play();
    heard.tick(...every(16, 700));
    expect(heard.began).not.toHaveBeenCalled();
    heard.tick(...every(16, 3000));
    expect(heard.began).toHaveBeenCalledTimes(1);
    const silent = play({ hears: false });
    silent.tick(...every(16, 3000));
    expect(silent.began).not.toHaveBeenCalled();
  });
});
