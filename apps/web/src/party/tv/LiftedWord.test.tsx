// @vitest-environment happy-dom
// Lifted on the party TV (brand log 2026-12-15): a word a member shows rises out of the board,
// replays its tries, holds, and goes back down on Close; under Reduce Motion it never travels.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../../demo/endgameFixtures";
import type { ShownWord } from "../follower/follower";
import { createScreenPlayer } from "../follower/screen";
import type { ScreenPlayer } from "../follower/screen";
import { SCREENING } from "../follower/wordScreening";
import { boardBox } from "./layout";
import { A_HAND, handsOf } from "../../grid/hands.test-util";
import { Lifted, LiftedWord } from "./LiftedWord";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = endgameFixture("four");
const puzzle = fixture.puzzle;
const clue = puzzle.acrossClues[0]!;
// The screening reads the word's story (the phone's own), the play log and where the board stands:
// at rest on the finish.
const { board, storyOf } = createScreenPlayer({
  play: { keystrokes: fixture.keystrokes, picks: [] },
  puzzle,
  members: [],
  reduceMotion: false,
});
const player = {
  board,
  storyOf,
  pos: () => board.count,
} as unknown as ScreenPlayer;

let ms = 1000;
let frames: FrameRequestCallback[] = [];
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  ms = 1000;
  frames = [];
  vi.spyOn(performance, "now").mockImplementation(() => ms);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function render(shown: ShownWord | null, reduced = false): void {
  act(() =>
    root.render(
      <LiftedWord
        shown={shown}
        puzzle={puzzle}
        player={player}
        box={boardBox(puzzle.cols, puzzle.rows)}
        colorOf={() => "#e5484d"}
        reduced={reduced}
      />,
    ),
  );
}

/** Run `seconds` of frames. */
function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    ms += 1000 / 60;
    const due = frames;
    frames = [];
    act(() => {
      for (const cb of due) cb(ms);
    });
  }
}

const lifted = () => host.querySelector<HTMLElement>(".tv-lifted");
const lift = () => Number(lifted()?.style.getPropertyValue("--lift"));
const show = (take: number): ShownWord => ({
  word: { dir: "across", num: clue.number },
  by: "fixture-user-2",
  take,
});

describe("Lifted", () => {
  it("§9a: nothing over the board until a member shows a word", () => {
    render(null);
    expect(lifted()).toBeNull();
  });

  it("§9a: the word rises out of the board in its own squares, replays its tries and holds", () => {
    render(show(1));
    expect(host.querySelectorAll(".tv-lifted-sq")).toHaveLength(
      clue.cells.length,
    );
    expect(lift()).toBe(0);
    run(SCREENING.openMs / 1000);
    expect(lift()).toBe(1);
    // The tries are Story's replay of the word (ENDGAME-SURFACE.md 5): over by its own clock.
    run(SCREENING.leadMs / 1000 + storyOf(clue).clock.duration(0) + 0.1);
    expect(lifted()?.dataset.phase).toBe("held");
    // The clue number rides the first square.
    expect(host.querySelector(".tv-lifted-sq text")?.textContent).toBe(
      String(clue.number),
    );
  });

  it("§9a: Close sets the word back down into the board, then the board is whole again", () => {
    render(show(1));
    run(3);
    render(null);
    expect(lifted()?.dataset.phase).toBe("closing");
    run(SCREENING.closeMs / 1000 + 0.1);
    expect(lifted()).toBeNull();
  });

  it("§9a: the same word shown again replays its tries without rising again", () => {
    render(show(1));
    run(SCREENING.openMs / 1000 + 1);
    render(show(2));
    expect(lifted()?.dataset.phase).toBe("lead");
    expect(lift()).toBe(1);
  });

  it("Reduce Motion: up at once and gone at once, nothing travels", () => {
    render(show(1), true);
    expect(lift()).toBe(1);
    expect(lifted()?.dataset.reduced).toBeDefined();
    render(null, true);
    expect(lifted()).toBeNull();
  });
});

describe("D54 a word written by hand", () => {
  it("rises and holds as it was written, where the TV has the finished answer and no tries", () => {
    const [first, second] = clue.cells as [number, number];
    act(() =>
      root.render(
        <LiftedWord
          shown={show(1)}
          puzzle={puzzle}
          player={null}
          finished={{
            letters: new Map([
              [first, "A"],
              [second, "B"],
            ]),
            writers: new Map(),
            hands: handsOf({ [first]: A_HAND }),
          }}
          box={boardBox(puzzle.cols, puzzle.rows)}
          colorOf={() => "gray"}
          reduced
        />,
      ),
    );
    const [written, typed] = host.querySelectorAll(".tv-lifted-sq");
    const hand = written!.querySelector('path[aria-label="A"]')!;
    expect(hand.getAttribute("fill")).toBe("var(--letter)");
    expect(written!.querySelector("text[text-anchor]")).toBeNull();
    expect(typed!.querySelector("text[text-anchor]")!.textContent).toBe("B");
  });
});

describe("R24 a lifted square's letters (design/solve/REBUS.md)", () => {
  /** The word up, its first square holding `value`; the text that holds it. */
  const letterOf = (value: string): SVGTextElement => {
    act(() =>
      root.render(
        <Lifted
          show={{
            clue,
            parts: null,
            screening: null,
            moment: null,
            phase: "held",
            open: 1,
            faces: [
              {
                k: "letter",
                letter: value,
                correct: true,
                by: "ann",
                fresh: false,
              },
            ],
            ink: 1,
            step: 0,
            settled: true,
          }}
          puzzle={puzzle}
          box={boardBox(puzzle.cols, puzzle.rows)}
          colorOf={() => "gray"}
          reduced={false}
        />,
      ),
    );
    return host.querySelector<SVGTextElement>(
      ".tv-lifted-sq text[text-anchor]",
    )!;
  };

  it("a single letter is the 24-unit glyph on the 32 baseline, untracked", () => {
    const text = letterOf("A");
    expect(text.textContent).toBe("A");
    expect(text.getAttribute("x")).toBe("18");
    expect(text.getAttribute("y")).toBe("32");
    expect(text.getAttribute("font-size")).toBe("24");
    expect(text.hasAttribute("letter-spacing")).toBe(false);
  });

  it("a rebus takes the ladder's lines, size and tracking", () => {
    const text = letterOf("HEART");
    expect([...text.children].map((t) => t.textContent)).toEqual(["HEA", "RT"]);
    expect(text.getAttribute("font-size")).toBe("11");
    expect(Number(text.getAttribute("letter-spacing"))).toBeCloseTo(0.33);
  });
});
