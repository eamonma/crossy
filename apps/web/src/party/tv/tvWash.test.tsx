// @vitest-environment happy-dom
// The wash on the TV: each person's squares wear their colour over the moonlit cell at the TV's own
// strength, stronger than a phone's, so a colour reads as itself from a sofa (cobalt as blue, not
// grey-blue). Phones keep theirs. Every letter still reads on every person's wash.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../../demo/endgameFixtures";
import { StageBoard } from "../../endgame/StageBoard";
import type { StageBoardApi } from "../../endgame/StageBoard";
import { IDENTITY_ROSTER } from "../../ui/identityRoster";
import { WASH_ALPHA } from "../../ui/mosaicReveal";
import type { ShownWord } from "../follower/follower";
import { createScreenPlayer } from "../follower/screen";
import type { ScreenPlayer } from "../follower/screen";
import { FinishBoard } from "./FinishBoard";
import { boardBox } from "./layout";
import { LiftedWord } from "./LiftedWord";
import { TV_WASH_ALPHA, contrast, tvColor } from "./tvColor";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = endgameFixture("four");
const puzzle = fixture.puzzle;
const writers = new Map<number, string>();
for (const e of fixture.keystrokes.events)
  if (e.value !== null) writers.set(e.cell, e.userId);
const RED = () => "#e5484d";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", () => 1);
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

/** The opacity of every wash the board shows. */
const washes = (selector: string): string[] =>
  [...host.querySelectorAll<SVGElement>(selector)]
    .map((el) => el.style.opacity)
    .filter((o) => o !== "0");

/** tv.css's paint token, read from the file. */
function token(name: string): string {
  const css = readFileSync(join(process.cwd(), "src/party/tv/tv.css"), "utf8");
  const m = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6});`).exec(css);
  if (m === null) throw new Error(`no ${name} in tv.css`);
  return m[1] as string;
}

/** `color` at `alpha` over `ground`, as the browser composites the wash. */
function over(color: string, alpha: number, ground: string): string {
  const ch = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const g = ch(ground);
  return `#${ch(color)
    .map((v, i) =>
      Math.round(v * alpha + (g[i] as number) * (1 - alpha))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

describe("the wash on the TV", () => {
  it("the TV's wash is its own, stronger than a phone's; a phone keeps 0.3", () => {
    expect(WASH_ALPHA).toBe(0.3);
    expect(TV_WASH_ALPHA).toBe(0.5);
  });

  it("a phone's stage board washes a right letter at the phone's strength", () => {
    const api = createRef<StageBoardApi>();
    act(() =>
      root.render(
        <StageBoard
          ref={api}
          puzzle={puzzle}
          log={null}
          colorOf={RED}
          dots={new Set()}
          interactive={false}
          label=""
        />,
      ),
    );
    const cell = [...writers.keys()][0] as number;
    api.current?.set(cell, {
      cell,
      userId: writers.get(cell) as string,
      value: "A",
      atSeconds: 0,
      correct: true,
      first: true,
    });
    expect(washes("[data-wash]")).toEqual([String(WASH_ALPHA)]);
  });

  it("the TV's finished board washes every square at the TV's strength", () => {
    act(() =>
      root.render(
        <FinishBoard
          puzzle={puzzle}
          letters={fixture.letters}
          writers={writers}
          colorOf={RED}
          bloom="gone"
        />,
      ),
    );
    const seen = washes("[data-wash]");
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([String(TV_WASH_ALPHA)]));
  });

  it("a word lifted on the TV wears the TV's wash", () => {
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
    const shown: ShownWord = {
      word: { dir: "across", num: puzzle.acrossClues[0]!.number },
      by: "fixture-user-2",
      take: 1,
    };
    act(() =>
      root.render(
        <LiftedWord
          shown={shown}
          puzzle={puzzle}
          player={player}
          box={boardBox(puzzle.cols, puzzle.rows)}
          colorOf={RED}
          reduced={false}
        />,
      ),
    );
    const seen = washes(".tv-lifted-wash");
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([String(TV_WASH_ALPHA)]));
  });

  it("every person's letters read on their wash: at least 3:1, large text, the letter at two thirds of the square", () => {
    const cell = token("--cell-default");
    const letter = token("--letter");
    for (let i = 0; i < IDENTITY_ROSTER.length; i++) {
      const wire = `#${i.toString(16).padStart(6, "0")}`;
      const sq = over(tvColor(wire), TV_WASH_ALPHA, cell);
      expect(
        contrast(letter, sq),
        IDENTITY_ROSTER[i]?.name,
      ).toBeGreaterThanOrEqual(3);
    }
  });
});
