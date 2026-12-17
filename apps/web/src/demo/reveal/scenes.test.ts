// The reveal prototype's settings (`?demo=reveal`), each one scene of screens on one clock.
// Written before scenes.ts.
//
// Room with a TV: the TV is the stage; the phones stay quiet (ENDGAME-SURFACE.md 2.8 rule 17)
// except your own private buzz in the beat and your colour at your name. Together remotely: every
// screen is its own stage, in sync. In between: a TV room with one remote person, and a room
// with no TV. Later, alone: no buzz, a shorter beat. Solo: one person, no one to keep it from.
import { describe, expect, it } from "vitest";
import type { TitleLine, WireTitles } from "../titles/titlesWire";
import { frameAt, sceneFor, SCENES } from "./scenes";
import type { Scene } from "./scenes";
import { buildSequence, press, sceneTime, TIMING } from "./sequence";
import type { Sequence } from "./sequence";

const line = (text: string): TitleLine => ({ key: text, args: {} });
const MEMBERS = ["ann", "bo", "cy", "dee", "eve"];
const TITLES: WireTitles = {
  credits: [
    {
      userId: "bo",
      kind: "k",
      atSeconds: 100,
      cells: [1, 2, 3],
      name: line("The saboteur"),
      detail: line("Wrote over seven squares."),
    },
    {
      userId: "cy",
      kind: "k",
      atSeconds: 900,
      cells: [9],
      name: line("The closer"),
      detail: line("Last square, in 23 Down."),
    },
  ],
  shared: [],
  bows: [],
  room: null,
};

const seqFor = (scene: Scene): Sequence =>
  buildSequence({
    titles: TITLES,
    members: MEMBERS,
    nameOf: (id) => id,
    say: (l) => l.key,
    beat: scene.beat,
  });

/** A moment in the first reveal's step, Bo's. */
const during = (seq: Sequence, step: number): number => {
  const s = seq.cards[0]!.steps[step]!;
  return (s.start + s.end) / 2;
};

describe("the settings", () => {
  it("has every setting the specification names, as one scene each", () => {
    expect(SCENES.map((s) => s.key)).toEqual([
      "tv",
      "remote",
      "tv-remote",
      "no-tv",
      "later",
      "solo",
    ]);
  });

  it("Room with a TV: the TV is the one stage, everyone's phone in the room is quiet (ENDGAME-SURFACE 2.8 rule 17)", () => {
    const scene = sceneFor("tv", MEMBERS);
    const stages = scene.screens.filter((s) => s.role === "stage");
    expect(stages.map((s) => s.form)).toEqual(["tv"]);
    const phones = scene.screens.filter((s) => s.form === "phone");
    expect(phones.map((p) => p.owner)).toEqual(MEMBERS);
    expect(phones.every((p) => p.role === "quiet")).toBe(true);
  });

  it("Together remotely: each person's screen is its own stage", () => {
    const scene = sceneFor("remote", MEMBERS);
    expect(scene.screens.map((s) => s.owner)).toEqual(MEMBERS);
    expect(scene.screens.every((s) => s.role === "stage")).toBe(true);
    expect(scene.screens.every((s) => s.where === "remote")).toBe(true);
  });

  it("In between: a TV room with one remote person, whose own screen is a stage", () => {
    const scene = sceneFor("tv-remote", MEMBERS);
    const remote = scene.screens.filter((s) => s.where === "remote");
    expect(remote).toHaveLength(1);
    expect(remote[0]!.role).toBe("stage");
    expect(scene.screens.filter((s) => s.form === "tv")).toHaveLength(1);
  });

  it("In between: a room without a TV, where the phones are the stage", () => {
    const scene = sceneFor("no-tv", MEMBERS);
    expect(scene.screens.every((s) => s.form === "phone")).toBe(true);
    expect(scene.screens.every((s) => s.role === "stage")).toBe(true);
  });

  it("Later, alone: a shorter beat and no buzz", () => {
    const scene = sceneFor("later", MEMBERS);
    expect(scene.beat).toBeCloseTo(TIMING.laterBeat, 6);
    expect(scene.buzz).toBe(false);
  });
});

describe("the buzz: a private haptic on the named person's own phone, in the beat only", () => {
  it("buzzes only the named person's phone, only in the beat", () => {
    const scene = sceneFor("tv", MEMBERS);
    const seq = seqFor(scene);
    const beat = frameAt(scene, seq, during(seq, 2));
    const buzzing = scene.screens.filter((s) => beat.views[s.id]!.buzz);
    expect(buzzing.map((s) => s.owner)).toEqual(["bo"]);
    for (const step of [0, 1, 3]) {
      const f = frameAt(scene, seq, during(seq, step));
      expect(scene.screens.some((s) => f.views[s.id]!.buzz)).toBe(false);
    }
  });

  it("gives nothing away before the name: no screen wears anyone's colour in the title, deed or beat", () => {
    for (const key of ["tv", "remote", "tv-remote", "no-tv"] as const) {
      const scene = sceneFor(key, MEMBERS);
      const seq = seqFor(scene);
      for (const step of [0, 1, 2]) {
        const f = frameAt(scene, seq, during(seq, step));
        expect(scene.screens.some((s) => f.views[s.id]!.mine)).toBe(false);
      }
    }
  });

  it("lights the named person's own screen in their colour at the name", () => {
    const scene = sceneFor("tv", MEMBERS);
    const seq = seqFor(scene);
    const f = frameAt(scene, seq, during(seq, 3));
    const mine = scene.screens.filter((s) => f.views[s.id]!.mine);
    expect(mine.map((s) => s.owner)).toEqual(["bo"]);
  });

  it("never buzzes later and alone, or alone at all", () => {
    for (const key of ["later", "solo"] as const) {
      const scene = sceneFor(key, MEMBERS.slice(0, 1));
      const seq = seqFor(scene);
      for (let t = 0; t < seq.restAt; t += 0.1) {
        const f = frameAt(scene, seq, t);
        expect(scene.screens.some((s) => f.views[s.id]!.buzz)).toBe(false);
      }
    }
  });
});

describe("sync: every stage in a scene is at the same step on one clock", () => {
  it("puts every screen on the same card and step at every moment", () => {
    for (const key of ["remote", "tv-remote", "no-tv"] as const) {
      const scene = sceneFor(key, MEMBERS);
      const seq = seqFor(scene);
      for (let t = 0; t < seq.restAt + 1; t += 0.25) {
        const f = frameAt(scene, seq, t);
        const at = scene.screens.map((s) => {
          const v = f.views[s.id]!;
          return `${v.pos.phase}:${v.pos.index}:${v.pos.step}`;
        });
        expect(new Set(at).size).toBe(1);
      }
    }
  });

  it("advances every screen together when anyone presses Next", () => {
    const scene = sceneFor("no-tv", MEMBERS);
    const seq = seqFor(scene);
    const wall = during(seq, 0);
    // Whoever presses, the scene's one clock moves; every screen reads it.
    const t = sceneTime(press({ shift: 0 }, seq, wall), wall);
    const f = frameAt(scene, seq, t);
    for (const s of scene.screens) {
      expect(f.views[s.id]!.pos).toMatchObject({
        phase: "card",
        index: 0,
        step: "deed",
      });
    }
  });
});
