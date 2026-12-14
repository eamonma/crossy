// The header mark's lamp: its gold cell goes grey while the room is reconnecting and relights when
// it is back, never on a page's first connect.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LAMP_GRACE_MS,
  createRoomLamp,
  lampFor,
  observeLamp,
} from "./roomLamp";
import type { SyncState } from "../store/gameStore";

/** The lamp after a run of sync states, from a page load. */
function run(states: SyncState[]): boolean[] {
  let seen = false;
  return states.map((s) => {
    seen = observeLamp(seen, s);
    return lampFor(seen, s) === "out";
  });
}

describe("the lamp from the room's connection", () => {
  it("stays lit through a page's first connect, even one that has to retry", () => {
    expect(run(["connecting", "reconnecting", "connecting", "live"])).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("goes out while a room that was live is reconnecting, and relights when it is back", () => {
    expect(run(["connecting", "live", "reconnecting", "live"])).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });

  it("stays lit while the room only catches up (a resync over a live socket)", () => {
    expect(run(["live", "resyncing", "live"])).toEqual([false, false, false]);
  });
});

describe("the lamp store the header reads", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ignores a drop shorter than its grace, so a routine proxy cycle never blinks the mark", () => {
    const lamp = createRoomLamp();
    const seen: string[] = [];
    lamp.subscribe(() => seen.push(lamp.get()));
    lamp.feed("live");
    lamp.feed("reconnecting");
    vi.advanceTimersByTime(LAMP_GRACE_MS - 50);
    lamp.feed("live");
    vi.advanceTimersByTime(LAMP_GRACE_MS * 4);
    expect(lamp.get()).toBe("lit");
    expect(seen).toEqual([]);
  });

  it("goes out once a drop outlasts the grace, relights the moment the room is back, and is lit again when the room is left", () => {
    const lamp = createRoomLamp();
    lamp.feed("connecting");
    lamp.feed("live");
    lamp.feed("reconnecting");
    vi.advanceTimersByTime(LAMP_GRACE_MS + 1);
    expect(lamp.get()).toBe("out");
    lamp.feed("live");
    expect(lamp.get()).toBe("lit");
    lamp.feed("reconnecting");
    vi.advanceTimersByTime(LAMP_GRACE_MS + 1);
    expect(lamp.get()).toBe("out");
    lamp.leave();
    expect(lamp.get()).toBe("lit");
    // a new room starts from its own first connect
    lamp.feed("reconnecting");
    vi.advanceTimersByTime(LAMP_GRACE_MS * 4);
    expect(lamp.get()).toBe("lit");
  });
});
