// The website's own way out for a show's sounds: what it plays and when, and that nothing is heard of it where the
// browser does not allow any, or once it is closed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebOutlet } from "./outlet";

function context(state = "running") {
  const started: number[] = [];
  const stopped: number[] = [];
  const node = () => ({
    gain: { value: 1, setTargetAtTime: vi.fn() },
    connect: (to: unknown) => to,
    disconnect: vi.fn(),
  });
  const ctx = {
    state,
    currentTime: 2,
    sampleRate: 8000,
    outputLatency: 0.04,
    destination: node(),
    createGain: node,
    createConvolver: node,
    createBuffer: () => ({ copyToChannel: () => {} }),
    createBufferSource: () => ({
      ...node(),
      start: (at: number) => started.push(at),
      stop: (at: number) => stopped.push(at),
    }),
  };
  return { ctx: ctx as unknown as AudioContext, started, stopped };
}
const POP = { name: "show pop", in: 0.2, db: 0, room: -12 };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the website's way out for a show's sounds", () => {
  it("plays one that it was given, when it was asked to, and can take it back", () => {
    const { ctx, started, stopped } = context();
    const outlet = new WebOutlet(ctx);
    expect(outlet.cue(POP)).toBeNull();
    outlet.add(POP.name, new Float32Array(8));
    const cue = outlet.cue(POP);
    expect(started).toEqual([2.2]);
    cue!.fade(0.1);
    expect(stopped[0]).toBeCloseTo(2.4);
    expect(outlet.delay).toBe(0.04);
  });

  it("says that nothing is heard where the browser does not allow it, or once it is closed", () => {
    const asleep = context("suspended");
    const silent = new WebOutlet(asleep.ctx);
    silent.add(POP.name, new Float32Array(8));
    expect(silent.cue(POP)).toBeNull();
    const awake = context();
    const closed = new WebOutlet(awake.ctx);
    closed.add(POP.name, new Float32Array(8));
    closed.close();
    expect(closed.cue(POP)).toBeNull();
    expect([...asleep.started, ...awake.started]).toEqual([]);
  });
});
