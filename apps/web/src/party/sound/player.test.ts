// The player's contract on a stand-in audio context (node has no Web Audio): what it schedules,
// when, and that off means silent. The sound itself is checked in a browser against the
// prototype's render.
import { describe, expect, it } from "vitest";
import { blank } from "./dsp";
import { SOUND_NAMES } from "./gilt";
import type { SoundName } from "./gilt";
import { Player } from "./player";
import type { Scheduled } from "./player";

function fakeContext(now = 2) {
  const started: { at: number }[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    setTargetAtTime() {},
  });
  const node = () => ({
    gain: param(),
    pan: param(),
    frequency: param(),
    Q: param(),
    connect(n: unknown) {
      return n;
    },
    disconnect() {},
  });
  const ctx = {
    currentTime: now,
    state: "running",
    sampleRate: 8000,
    destination: node(),
    createGain: node,
    createStereoPanner: node,
    createBiquadFilter: () => ({ ...node(), type: "" }),
    createConvolver: () => ({ ...node(), buffer: null }),
    createWaveShaper: () => ({ ...node(), curve: null, oversample: "none" }),
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource: () => ({
      ...node(),
      buffer: null,
      playbackRate: param(),
      onended: null,
      start(at: number) {
        started.push({ at });
      },
      stop() {},
    }),
  };
  return { ctx: ctx as unknown as BaseAudioContext, started };
}

const sounds = Object.fromEntries(
  SOUND_NAMES.map((n) => [n, blank(8000, 0.01)]),
) as Record<SoundName, Float32Array>;

describe("Player", () => {
  it("schedules a moment's sounds just ahead of now and tells its listeners which", () => {
    const { ctx, started } = fakeContext(2);
    const player = new Player(ctx, sounds);
    const heard: Scheduled[] = [];
    player.subscribe((s) => heard.push(s));
    player.moment({ k: "votePass" });
    expect(heard.map((s) => s.name)).toEqual([
      "heavy0",
      "bell_g5",
      "bell_e5",
      "bell_c5",
    ]);
    expect(heard.every((s) => s.moment === "votePass")).toBe(true);
    expect(heard[0]?.at).toBeCloseTo(2.03, 9);
    expect(started).toHaveLength(4);
  });

  it("a delay moves a moment later on the audio clock", () => {
    const { ctx } = fakeContext(1);
    const player = new Player(ctx, sounds);
    const heard: Scheduled[] = [];
    player.subscribe((s) => heard.push(s));
    player.moment({ k: "mark", x: 0, n: 1 }, 0.26);
    expect(heard[0]?.at).toBeCloseTo(1.29, 9);
  });

  it("off is silent: nothing is scheduled, greeting included, until it is on again", () => {
    const { ctx, started } = fakeContext();
    const player = new Player(ctx, sounds);
    player.setMuted(true);
    player.moment({ k: "finish" });
    player.greet();
    expect(started).toHaveLength(0);
    player.setMuted(false);
    player.greet();
    expect(started).toHaveLength(2);
  });

  it("plays a show's own sounds by name through the same room, and takes one back", () => {
    const { ctx, started } = fakeContext(2);
    const player = new Player(ctx, {});
    const heard: Scheduled[] = [];
    player.subscribe((one) => heard.push(one));
    expect(player.cue({ name: "show bell 84", in: 0.1, db: 0 })).toBeNull();
    player.add("show bell 84", blank(8000, 0.01));
    const cue = player.cue({ name: "show bell 84", in: 0.1, db: 0, room: -6 });
    expect(started.map(({ at }) => at)).toEqual([2.1]);
    expect(heard).toEqual([{ name: "show bell 84", at: 2.1, moment: "show" }]);
    expect(() => cue!.fade(0.1)).not.toThrow();
    player.setMuted(true);
    expect(player.cue({ name: "show bell 84", in: 0, db: 0 })).toBeNull();
    expect(started).toHaveLength(1);
  });
});
