// The room's TV shows a call (design/solve/FLARE.md F19): the caller takes the roll's place, their
// name in their colour, the clue's number and direction and its full text; the called word lights
// on the TV's board with the called square solid. With the open clues up there is no board, so the
// call carries the word's own squares. Nothing in it is interactive.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Board } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { fixturePuzzle } from "../../flare/fixture";
import type { FlareShown } from "../../flare/model";
import { GameStore } from "../../store/gameStore";
import { SolveFrame } from "./SolveFrame";
import type { SolveFrameProps } from "./SolveFrame";
import { TV_FLARE_MS, TvCall, tvBoardFlare } from "./TvCall";

const puzzle = fixturePuzzle();
const word = puzzle.acrossClues.find((c) => c.number === 4)!;
const COLORS: Record<string, string> = { mara: "#C0A8FF", jun: "#FF7C00" };
const colorOf = (id: string) => COLORS[id] ?? "grey";

function call(names: [string, string, number][]): FlareShown {
  return {
    key: 1,
    clue: word,
    callers: names.map(([userId, name, cell]) => ({
      userId,
      name,
      color: "#000000",
      avatarUrl: null,
      cell,
    })),
    until: 8000,
    went: null,
  };
}

describe("F19 the TV's call", () => {
  it("F19: holds about 8 seconds", () => {
    expect(TV_FLARE_MS).toBe(8000);
  });

  it("F19: names the caller in their colour, then the clue's number and direction and its text", () => {
    const html = renderToStaticMarkup(
      <TvCall
        shown={call([["mara", "Mara", 8]])}
        phase="on"
        colorOf={colorOf}
        squares={null}
      />,
    );
    expect(html).toMatch(/style="color:#C0A8FF"[^>]*>Mara</);
    expect(html).toContain(" is here");
    expect(html).toContain(
      Copy.solve.clueName({ number: 4, direction: "across" }),
    );
    expect(html).toContain("Harbor sight at dawn");
    expect(html).not.toContain("tv-sq");
    expect(html).not.toMatch(/<button|tabindex/i);
  });

  it("F19, F14: a joined call names everyone, each in their own colour", () => {
    const html = renderToStaticMarkup(
      <TvCall
        shown={call([
          ["mara", "Mara", 8],
          ["jun", "Jun", 9],
        ])}
        phase="on"
        colorOf={colorOf}
        squares={null}
      />,
    );
    expect(html).toMatch(/color:#C0A8FF[^>]*>Mara</);
    expect(html).toMatch(/color:#FF7C00[^>]*>Jun</);
    expect(html).toContain(" and ");
    expect(html).toContain(" are here");
  });

  it("F19: with no board on screen, the call carries the word's squares, the called one solid", () => {
    const html = renderToStaticMarkup(
      <TvCall
        shown={call([["mara", "Mara", 8]])}
        phase="on"
        colorOf={colorOf}
        squares={{
          fills: new Map([[7, "S"]]),
          marks: { pencil: new Set(), wrong: new Set() },
        }}
      />,
    );
    expect(html.match(/class="tv-sq"/g)).toHaveLength(3);
    expect(html).toMatch(/data-called="true"[^>]*style="--at:#C0A8FF"/);
    expect(html).toContain(">S<");
  });

  it("F19: the TV's board lights the called word in the caller's colour, the called square solid", () => {
    const f = tvBoardFlare(call([["mara", "Mara", 8]]), "on", colorOf);
    expect(f.word).toEqual([7, 8, 9]);
    expect(f.wash).toContain("#C0A8FF");
    expect(f.squares.get(8)?.fill).toContain("#C0A8FF");
    expect(f.squares.get(8)?.initial).toBe("M");
  });
});

function frame(mode: "roll" | "open", shown: FlareShown | null): string {
  const store = new GameStore({ transport: { send() {} } });
  const board: Board = {
    seq: 1,
    status: "ongoing",
    firstFillAt: null,
    completedAt: null,
    abandonedAt: null,
    cells: [],
    checkedWrongCells: [],
    checkCount: 0,
    participants: [],
    cursors: [],
    recentCommandIds: [],
    stats: null,
  };
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "tv", role: "host" },
    board,
  });
  const props: SolveFrameProps = {
    mode,
    reduced: false,
    store,
    puzzle,
    fills: new Map(),
    pencil: new Set(),
    words: [],
    resting: new Set(),
    colorOf,
    onNight: (c) => c,
    rows: [],
    extra: 0,
    lit: [],
    open: [word],
    head: null,
    clock: "12:00",
    progress: "",
    note: null,
    say: null,
    joinCode: null,
    stickers: null,
    reactions: { entries: [], bursts: [] },
    call: shown === null ? null : { shown, phase: "on" },
  };
  return renderToStaticMarkup(<SolveFrame {...props} />);
}

describe("F19 in either solve mode", () => {
  it("F19: in Roll call the roll steps back for the call, and the board lights the word", () => {
    const html = frame("roll", call([["mara", "Mara", 8]]));
    expect(html).toContain('data-call="on"');
    expect(html).toContain("tv-call");
    expect(html).toContain('data-flare="on"');
    expect(html).not.toContain("data-called");
  });

  it("F19: with the open clues up, the call brings its own squares", () => {
    const html = frame("open", call([["mara", "Mara", 8]]));
    expect(html).toContain('data-call="on"');
    expect(html).toContain('data-called="true"');
  });

  it("F19: with no call, nothing of it is drawn", () => {
    const html = frame("roll", null);
    expect(html).not.toContain("data-call");
    expect(html).not.toContain("tv-call");
  });
});
