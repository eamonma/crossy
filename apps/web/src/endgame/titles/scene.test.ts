// Where the reveal plays and how (design/post-game/ENDGAME-SURFACE.md 2.8 rules 14, 17 and 21,
// ENDGAME.md 5.9 "Where it shows"). A room with a TV: the TV plays it big and the phones stay
// quiet, but for their owner's buzz in the beat and their colour at their name. Together
// remotely: each screen is its own stage, on the same clock from the finish. At the finish it is
// a ceremony nobody steps out of; a room opened afterwards plays nothing by itself (owner ruling
// 2026-12-19), and Play again is a person rewatching, so it can be stepped out of.
import { describe, expect, it } from "vitest";
import { CAST, DAILY, nameOf } from "./fixture.test-util";
import { endOf } from "./light";
import {
  againScene,
  anchorOf,
  buzzOf,
  caughtUpAt,
  holdsPage,
  plainBoard,
  sceneFor,
} from "./scene";
import { TIMING, buildSequence, positionAt } from "./sequence";

describe("which screen stages the reveal", () => {
  it("the TV stages a finish it saw land, and nothing for a room it opened finished", () => {
    expect(
      sceneFor({
        surface: "tv",
        live: true,
        tvInRoom: true,
        solo: false,
      }),
    ).toEqual({
      role: "stage",
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      buzz: false,
      skippable: false,
    });
    expect(
      sceneFor({
        surface: "tv",
        live: false,
        tvInRoom: true,
        solo: false,
      }),
    ).toBeNull();
  });

  it("a phone in a room with a TV stays quiet, with its owner's buzz", () => {
    expect(
      sceneFor({
        surface: "page",
        live: true,
        tvInRoom: true,
        solo: false,
      }),
    ).toEqual({
      role: "quiet",
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      buzz: true,
      skippable: false,
    });
  });

  it("together remotely, every page is its own stage on the finish's clock", () => {
    expect(
      sceneFor({
        surface: "page",
        live: true,
        tvInRoom: false,
        solo: false,
      }),
    ).toEqual({
      role: "stage",
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      buzz: true,
      skippable: false,
    });
  });

  it("a room opened afterwards plays nothing by itself, TV or not (ruling of 2026-12-19)", () => {
    for (const tvInRoom of [false, true])
      for (const solo of [false, true])
        expect(
          sceneFor({ surface: "page", live: false, tvInRoom, solo }),
        ).toBeNull();
  });

  it("solo stages it with no buzz: there was never anyone to keep it from", () => {
    expect(
      sceneFor({
        surface: "page",
        live: true,
        tvInRoom: false,
        solo: true,
      })?.buzz,
    ).toBe(false);
  });
});

describe("the buzz", () => {
  const seq = buildSequence({
    titles: DAILY,
    solo: false,
    beat: TIMING.beat,
    first: TIMING.liveFirst,
    closing: "We solved the puzzle.",
    cast: CAST,
    nameOf,
  })!;

  it("taps only the named person's phone, in the beat, before anyone else knows", () => {
    const feat = seq.cards[0]!;
    const beat = feat.steps.find((s) => s.step === "beat")!;
    const mid = positionAt(seq, (beat.start + beat.end) / 2);
    expect(buzzOf(mid, "ann")).toBe(true);
    expect(buzzOf(mid, "bo")).toBe(false);
    const name = feat.steps.find((s) => s.step === "name")!;
    expect(buzzOf(positionAt(seq, name.start + 0.1), "ann")).toBe(false);
  });

  it("the room's moment buzzes nobody", () => {
    const room = seq.cards[3]!;
    const beat = room.steps.find((s) => s.step === "beat")!;
    const mid = positionAt(seq, (beat.start + beat.end) / 2);
    for (const self of CAST) expect(buzzOf(mid, self)).toBe(false);
  });
});

describe("the quiet phone hides the colours (ENDGAME.md ruling 50)", () => {
  const page = (live: boolean, tvInRoom: boolean) =>
    sceneFor({ surface: "page", live, tvInRoom, solo: false });
  const tvLive = { live: true, tvInRoom: true };

  it("keeps the board plain while a quiet phone's reveal runs, and gives the colours back after", () => {
    expect(plainBoard(page(true, true), tvLive, false)).toBe(true);
    expect(plainBoard(page(true, true), tvLive, true)).toBe(false);
  });

  it("is plain from the finish, before the titles have said whether a reveal plays", () => {
    expect(plainBoard(undefined, tvLive, false)).toBe(true);
    expect(plainBoard(undefined, { live: true, tvInRoom: false }, false)).toBe(
      false,
    );
    expect(plainBoard(undefined, { live: false, tvInRoom: true }, false)).toBe(
      false,
    );
  });

  it("never hides them on a stage, in a room with no titles, or after the reveal", () => {
    expect(
      plainBoard(page(true, false), { live: true, tvInRoom: false }, false),
    ).toBe(false);
    expect(
      plainBoard(page(false, true), { live: false, tvInRoom: true }, false),
    ).toBe(false);
    expect(plainBoard(null, tvLive, false)).toBe(false);
  });
});

describe("playing the titles again (ENDGAME.md 5.9, watching them again)", () => {
  it("stages the same reveal on this page from the top, quick to the name, with no buzz, and lets its person step out", () => {
    expect(againScene()).toEqual({
      role: "stage",
      beat: TIMING.againBeat,
      first: TIMING.againFirst,
      buzz: false,
      skippable: true,
    });
  });
});

describe("the ceremony at the finish holds the page (ENDGAME-SURFACE.md 2.8 rule 21)", () => {
  const live = (tvInRoom: boolean, solo = false) =>
    sceneFor({ surface: "page", live: true, tvInRoom, solo });

  it("is never skippable at the live finish: a stage, a quiet phone, solo or not", () => {
    for (const tvInRoom of [false, true])
      for (const solo of [false, true])
        expect(live(tvInRoom, solo)?.skippable).toBe(false);
    expect(
      sceneFor({ surface: "tv", live: true, tvInRoom: true, solo: false })
        ?.skippable,
    ).toBe(false);
  });

  it("holds the page while it plays, on a stage and on a quiet phone, and lets go when it is over", () => {
    expect(holdsPage(live(false), false)).toBe(true);
    expect(holdsPage(live(true), false)).toBe(true);
    expect(holdsPage(live(false), true)).toBe(false);
    expect(holdsPage(live(true), true)).toBe(false);
  });

  it("never holds the page for Play again, for no reveal, or before the scene is decided", () => {
    expect(holdsPage(againScene(), false)).toBe(false);
    expect(holdsPage(null, false)).toBe(false);
    expect(holdsPage(undefined, false)).toBe(false);
  });
});

describe("when the ceremony's clock starts on this screen", () => {
  const seq = buildSequence({
    titles: DAILY,
    solo: false,
    beat: TIMING.beat,
    first: TIMING.liveFirst,
    closing: "We solved the puzzle.",
    cast: CAST,
    nameOf,
  })!;
  const finish = 1_000_000;
  const first = seq.cards[0]!.start;

  it("runs from the finish this screen saw land, so every screen in the room plays together", () => {
    expect(anchorOf(seq, finish, finish)).toBe(finish);
    expect(anchorOf(seq, finish, finish + 1000)).toBe(finish);
  });

  it("titles that arrive after the first was due start a little after they arrive, so none is cut", () => {
    const now = finish + first * 1000 + 3000;
    const anchor = anchorOf(seq, finish, now);
    expect(anchor).not.toBe("missed");
    expect(now - (anchor as number)).toBeLessThan(first * 1000);
  });

  it("a screen that catches up after the ceremony is over never starts it: it is the moment of finish", () => {
    expect(anchorOf(seq, finish, finish + endOf(seq) * 1000 + 1)).toBe(
      "missed",
    );
    expect(anchorOf(seq, finish, finish + endOf(seq) * 1000 + 60_000)).toBe(
      "missed",
    );
  });
});

describe("a page that caught up with the finish rather than saw it land", () => {
  it("runs the ceremony from the server's finish, so a late reconnect never starts it afresh", () => {
    expect(caughtUpAt(false, "2026-12-19T10:00:00Z")).toBe(
      Date.parse("2026-12-19T10:00:00Z"),
    );
  });

  it("a page that heard the finish land runs from its own moment", () => {
    expect(caughtUpAt(true, "2026-12-19T10:00:00Z")).toBeNull();
  });

  it("with no readable finish time it runs from its own moment", () => {
    expect(caughtUpAt(false, null)).toBeNull();
    expect(caughtUpAt(false, "not a time")).toBeNull();
  });
});
