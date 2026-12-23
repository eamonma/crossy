// When something is drawn, when the letters go in, and how each way out of it ends.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AutofillAnimation } from "../contracts";
import {
  drawn,
  endedRun,
  fakeAutofill,
  fakePreferences,
  fakeStudio,
  workingRun,
} from "../contracts/fakes";
import { createConductor } from "./conductor";
import { recordedRun } from "./recorded/runs.test-util";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setUp({
  still = false,
  animation = "letters" as AutofillAnimation,
} = {}) {
  const { pattern, chunks, result } = recordedRun("fifteen");
  const session = fakeAutofill();
  const studio = fakeStudio(drawn(pattern));
  const conductor = createConductor({
    studio,
    session,
    preferences: fakePreferences({ autofillAnimation: animation }),
    still: () => still,
  });
  const close = conductor.open();
  const trace = { chunks: chunks.map(({ chunk }) => chunk) };
  const letters = new Map(
    "squares" in result ? (result.squares as [number, string][]) : [],
  );
  let first = false;
  const place = vi.fn(() =>
    session.run.set(endedRun({ first, trace, letters, replayable: true })),
  );
  return {
    session,
    conductor,
    place,
    close,
    showing: () => conductor.showing.read(),
    begin(isFirst: boolean) {
      first = isFirst;
      session.run.set(workingRun({ first, trace }));
    },
    end() {
      session.run.set(
        endedRun({ first, trace, placed: false, letters, replayable: true }),
      );
      session.show(place);
    },
    /** Let the drawing run for this long. */
    play(ms: number) {
      for (let t = 0; t < ms; t += 16) {
        const now = conductor.showing.read();
        if ("drawing" in now) now.drawing.tick(16);
      }
    },
  };
}

describe("the first search", () => {
  it("is drawn from its first moment, and the letters go in when it has played", () => {
    const it = setUp();
    it.begin(true);
    expect(it.showing().show).toBe("first");
    it.end();
    expect(it.place).not.toHaveBeenCalled();
    it.play(1000);
    expect(it.place).not.toHaveBeenCalled();
    it.play(4000);
    expect(it.place).toHaveBeenCalledTimes(1);
    expect(it.showing()).toMatchObject({ show: "first", leaving: true });
    it.conductor.gone();
    expect(it.showing().show).toBe("nothing");
  });

  it("holds the maker under four and a half seconds past its end", () => {
    const it = setUp();
    it.begin(true);
    it.end();
    it.play(4500);
    expect(it.place).toHaveBeenCalled();
  });

  it("goes in at once when it is skipped", () => {
    const it = setUp();
    it.begin(true);
    it.end();
    it.play(300);
    it.conductor.skip();
    expect(it.place).toHaveBeenCalledTimes(1);
    expect(it.showing()).toMatchObject({ leaving: true });
  });

  it("skipped before the search is over, goes in as soon as it is found", () => {
    const it = setUp();
    it.begin(true);
    it.conductor.skip();
    expect(it.showing().show).toBe("waiting");
    it.end();
    expect(it.place).toHaveBeenCalledTimes(1);
    expect(it.showing().show).toBe("nothing");
  });

  it("gives way when the session puts the letters in by itself", () => {
    const it = setUp();
    it.begin(true);
    it.end();
    it.session.run.set(endedRun({ first: true, placed: true }));
    expect(it.showing()).toMatchObject({ show: "first", leaving: true });
  });

  it("goes away when the maker changed the grid under it", () => {
    const it = setUp();
    it.begin(true);
    it.session.run.set(endedRun({ ending: "stopped", gridChanged: true }));
    expect(it.showing().show).toBe("nothing");
  });

  it.each([[{ still: true }], [{ animation: "none" as const }]])(
    "is not drawn with %o",
    (options) => {
      const it = setUp(options);
      it.begin(true);
      expect(it.showing().show).toBe("nothing");
      vi.advanceTimersByTime(300);
      expect(it.showing().show).toBe("waiting");
      it.end();
      expect(it.place).toHaveBeenCalledTimes(1);
      expect(it.showing().show).toBe("nothing");
    },
  );
});

describe("a later fill", () => {
  it("under a quarter of a second shows nothing and goes in at once", () => {
    const it = setUp();
    it.begin(false);
    vi.advanceTimersByTime(200);
    expect(it.showing().show).toBe("nothing");
    it.end();
    expect(it.place).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(it.showing().show).toBe("nothing");
  });

  it("past that shows its letters as they are tried, and still goes in at once", () => {
    const it = setUp();
    it.begin(false);
    vi.advanceTimersByTime(260);
    expect(it.showing()).toMatchObject({ show: "live", leaving: false });
    it.play(500);
    it.end();
    expect(it.place).toHaveBeenCalledTimes(1);
    expect(it.showing()).toMatchObject({ show: "live", leaving: true });
  });

  it("can be a heat map", () => {
    const it = setUp({ animation: "heatMap" });
    it.begin(false);
    vi.advanceTimersByTime(260);
    expect(it.showing()).toMatchObject({ show: "live", heat: true });
  });

  it("shows again when it goes on after running out of time", () => {
    const it = setUp();
    it.begin(false);
    vi.advanceTimersByTime(260);
    it.session.run.set(endedRun({ ending: "ranOutOfTime" }));
    expect(it.showing()).toMatchObject({ leaving: true });
    it.conductor.gone();
    it.begin(false);
    vi.advanceTimersByTime(260);
    expect(it.showing()).toMatchObject({ show: "live", leaving: false });
  });
});

describe("a replay", () => {
  function filled() {
    const it = setUp();
    it.begin(false);
    it.end();
    return it;
  }
  it("plays the run again over the finished grid, and puts nothing in", () => {
    const it = filled();
    it.conductor.replay();
    expect(it.showing()).toMatchObject({ show: "replay", leaving: false });
    it.play(120_000);
    // Its end stays, with what the run took, until the maker ends it.
    const showing = it.showing();
    if (showing.show !== "replay") throw new Error("no replay");
    expect(showing.leaving).toBe(false);
    expect(showing.replay.state.read().over).toBe(true);
    expect(it.place).toHaveBeenCalledTimes(1);
  });

  it("ends when it is skipped", () => {
    const it = filled();
    it.conductor.replay();
    it.conductor.skip();
    expect(it.showing()).toMatchObject({ show: "replay", leaving: true });
  });

  it("is not for a grid that has changed since", () => {
    const it = filled();
    it.session.run.set(endedRun({ stale: true, replayable: true }));
    it.conductor.replay();
    expect(it.showing().show).toBe("nothing");
  });

  it("ends if the grid changes under it", () => {
    const it = filled();
    it.conductor.replay();
    it.session.run.set(endedRun({ stale: true, replayable: true }));
    expect(it.showing()).toMatchObject({ leaving: true });
  });
});

it("draws nothing once the puzzle is closed", () => {
  const it = setUp();
  it.begin(true);
  it.close();
  expect(it.showing().show).toBe("nothing");
  vi.advanceTimersByTime(1000);
  expect(it.showing().show).toBe("nothing");
});
