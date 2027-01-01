// INV-6 and INV-S10: solutions never leave the server, and a maker's letters (the Studio's opaque
// Fill) never enter a solving payload. DESIGN.md §4 requires a serialization golden proving no
// client-facing payload type carries a solution-typed field. This file is that golden in two
// layers: a compile-time structural proof (a leak is a tsc error under `pnpm typecheck`) and a
// runtime proof that a serialized ClientPuzzle contains no solution.
import { describe, expect, it } from "vitest";
import { deriveMask, toClientPuzzle } from "./puzzle";
import type { ClientPuzzle, ServerPuzzle, Solution } from "./puzzle";
import type {
  ArtLayer,
  EndingLayer,
  EndingPicture,
  ShownEndingPicture,
} from "./art";
import type {
  Board as StripBoard,
  BoardLayer,
  Drawing,
  DrawnLayer,
  EndingStrip,
  Mark,
  StillMark,
  Strip,
  Thing,
  ThingChange,
} from "./boards";
import { showEnding } from "./ending";
import type { PuzzleEnding, ShownEnding, ShownEndingStrip } from "./ending";
import { showStaged } from "./stage";
import type { EndingShow, StagedEnding } from "./stage";
import type { Board } from "./board";
import type { ClientMessage, ServerMessage } from "./messages";
import type {
  ScreenPollResponse,
  ScreenSeatList,
  ScreensNotice,
  SeatWelcomeMessage,
} from "./seat";
import type {
  Crew,
  CrewErrorBody,
  CrewLinkView,
  CrewPage,
  GameCrewName,
  Invitations,
} from "./crews";
import type {
  GameSlop,
  SlopErrorBody,
  SlopLinkView,
  SlopWait,
  SlopWall,
} from "./slop";
import type { Asks, RoomAsks } from "./asks";
import type { Usage } from "./plans";
import {
  toFill,
  type EditionList,
  type Fill,
  type PuzzleList,
  type PuzzleOpened,
  type PuzzleSaved,
  type Published,
  type StudioDocument,
  type StudioErrorBody,
  type VersionList,
} from "./studio";

// --- Compile-time structural proof ---
//
// ContainsAnswers<T> is true iff a Solution, a Fill or any part of an ending appears anywhere in T,
// transitively through objects and arrays (so a leak "embedded in clue structures" is caught too). All are
// branded, so a plain string never matches; only a real solution, a maker's letter or an ending does.
//
// A strip of boards is branded whole, and a part of one is known by what it says: anything that moves, is done
// to the letters, or is a board of several. What is drawn on the board being solved says none of these.
type SaidOfAStrip =
  "boards" | "moves" | "when" | "ease" | "shown" | "over" | "gone" | "dark";
type ContainsAnswers<T> = T extends
  | Solution
  | Fill
  | EndingPicture
  | ShownEndingPicture
  | EndingStrip
  | ShownEndingStrip
  | EndingShow
  | StagedEnding["show"]
  ? true
  : T extends Drawing<StillMark>
    ? false
    : T extends readonly (infer U)[]
      ? ContainsAnswers<U>
      : T extends object
        ? [Extract<keyof T, SaidOfAStrip>] extends [never]
          ? true extends ContainsAnswersInObject<T>
            ? true
            : false
          : true
        : false;
type ContainsAnswersInObject<T> = {
  [K in keyof T]-?: ContainsAnswers<T[K]>;
}[keyof T];

// These aliases turn a leak into a type error: IsFalse<true> is `never`, so `= true` fails to
// compile the moment a client-facing payload gains a Solution or Fill field.
type IsFalse<T> = [T] extends [false] ? true : never;
type IsTrue<T> = [T] extends [true] ? true : never;

// Checked by `pnpm typecheck`; the runtime body is a formality. Every client-facing payload is
// asserted answer-free; ServerPuzzle and StudioDocument are the positive controls proving the
// detector bites on each brand.
function structuralProof(): void {
  const clientPuzzle: IsFalse<ContainsAnswers<ClientPuzzle>> = true;
  const board: IsFalse<ContainsAnswers<Board>> = true;
  const serverMessage: IsFalse<ContainsAnswers<ServerMessage>> = true;
  const clientMessage: IsFalse<ContainsAnswers<ClientMessage>> = true;
  // What a screen seat is sent (PROTOCOL.md §12b): a TV reads what a member reads, no more.
  const seatWelcome: IsFalse<ContainsAnswers<SeatWelcomeMessage>> = true;
  const screensNotice: IsFalse<ContainsAnswers<ScreensNotice>> = true;
  const screenPoll: IsFalse<ContainsAnswers<ScreenPollResponse>> = true;
  const screenList: IsFalse<ContainsAnswers<ScreenSeatList>> = true;
  const endingControl: IsTrue<ContainsAnswers<EndingLayer>> = true;
  // What `GET /games/{id}/ending` answers is an answer too, so any other payload that carried it fails here.
  const shownEndingControl: IsTrue<ContainsAnswers<ShownEnding>> = true;
  // A show spells its puzzle's letters, kept or shown.
  const showControl: IsTrue<ContainsAnswers<{ show: EndingShow }>> = true;
  const stagedControl: IsTrue<ContainsAnswers<StagedEnding>> = true;
  // The board being solved may be drawn on, by a picture or by a drawing that never moves.
  const boardArt: IsFalse<ContainsAnswers<ArtLayer>> = true;
  const boardLayer: IsFalse<ContainsAnswers<BoardLayer>> = true;
  const drawnLayer: IsFalse<ContainsAnswers<DrawnLayer>> = true;
  // A strip of boards is an answer whole and in its parts, branded or not.
  const storedControl: IsTrue<ContainsAnswers<PuzzleEnding>> = true;
  const stripControl: IsTrue<ContainsAnswers<{ strip: EndingStrip }>> = true;
  const shownStripControl: IsTrue<ContainsAnswers<ShownEndingStrip>> = true;
  const makersControl: IsTrue<ContainsAnswers<Strip>> = true;
  const thingControl: IsTrue<ContainsAnswers<{ of: readonly Thing[] }>> = true;
  const changeControl: IsTrue<ContainsAnswers<ThingChange>> = true;
  const oneBoardControl: IsTrue<ContainsAnswers<StripBoard>> = true;
  const markControl: IsTrue<ContainsAnswers<Mark>> = true;
  const drawingControl: IsTrue<ContainsAnswers<{ drawing: Drawing }>> = true;
  const serverPuzzleControl: IsTrue<ContainsAnswers<ServerPuzzle>> = true;
  const studioControl: IsTrue<ContainsAnswers<StudioDocument>> = true;
  // INV-S10: of the Studio's own answers (PROTOCOL.md section 12c), only one that carries a whole
  // document holds letters. The lists and the errors hold none.
  const studioOpenedControl: IsTrue<ContainsAnswers<PuzzleOpened>> = true;
  const studioSaved: IsFalse<ContainsAnswers<PuzzleSaved>> = true;
  const studioList: IsFalse<ContainsAnswers<PuzzleList>> = true;
  const studioVersions: IsFalse<ContainsAnswers<VersionList>> = true;
  const studioPublished: IsFalse<ContainsAnswers<Published>> = true;
  const studioEditions: IsFalse<ContainsAnswers<EditionList>> = true;
  const studioError: IsFalse<ContainsAnswers<StudioErrorBody>> = true;
  // What someone is sent about a crew's puzzle, its room joined or not (PROTOCOL.md section 12d).
  const crew: IsFalse<ContainsAnswers<Crew>> = true;
  const crewPage: IsFalse<ContainsAnswers<CrewPage>> = true;
  const crewLink: IsFalse<ContainsAnswers<CrewLinkView>> = true;
  const crewInvitations: IsFalse<ContainsAnswers<Invitations>> = true;
  const crewOfGame: IsFalse<ContainsAnswers<GameCrewName>> = true;
  const crewError: IsFalse<ContainsAnswers<CrewErrorBody>> = true;
  // What someone is sent about a puzzle Slop is making, or made (PROTOCOL.md section 12e). The person who
  // asked is about to solve it like everyone else.
  const slopWait: IsFalse<ContainsAnswers<SlopWait>> = true;
  const slopLink: IsFalse<ContainsAnswers<SlopLinkView>> = true;
  const slopWall: IsFalse<ContainsAnswers<SlopWall>> = true;
  const slopOfGame: IsFalse<ContainsAnswers<GameSlop>> = true;
  const slopError: IsFalse<ContainsAnswers<SlopErrorBody>> = true;
  // What someone asked about a clue is sent (PROTOCOL.md section 12h), its room joined or not.
  const asks: IsFalse<ContainsAnswers<Asks>> = true;
  const roomAsks: IsFalse<ContainsAnswers<RoomAsks>> = true;
  // An account's own puzzles in `GET /me/usage` (PROTOCOL.md section 12f), which it may not have solved.
  const usage: IsFalse<ContainsAnswers<Usage>> = true;
  const strip = {} as EndingStrip;
  // @ts-expect-error a strip has no place among what is on the board being solved
  const asArt: ClientPuzzle["art"] = [strip];
  // @ts-expect-error nor has a drawing that is still to move
  const moving: BoardLayer = { ...({} as DrawnLayer), drawing: {} as Drawing };
  // @ts-expect-error and one leaves the server by showEnding alone
  const shown: ShownEndingStrip = strip;
  // INV-S10: a maker's letter cannot ride out in a string field such as a clue's text.
  // @ts-expect-error a Fill is not a string
  const text: string = toFill("CAT");
  // @ts-expect-error a string is not a Fill
  const fill: Fill = "CAT";
  void [
    clientPuzzle,
    board,
    serverMessage,
    clientMessage,
    seatWelcome,
    screensNotice,
    screenPoll,
    screenList,
    endingControl,
    shownEndingControl,
    showControl,
    stagedControl,
    boardArt,
    boardLayer,
    drawnLayer,
    storedControl,
    stripControl,
    shownStripControl,
    makersControl,
    thingControl,
    changeControl,
    oneBoardControl,
    markControl,
    drawingControl,
    asArt,
    moving,
    shown,
    serverPuzzleControl,
    studioControl,
    studioOpenedControl,
    studioSaved,
    studioList,
    studioVersions,
    studioPublished,
    studioEditions,
    studioError,
    crew,
    crewPage,
    crewLink,
    crewInvitations,
    crewOfGame,
    crewError,
    slopWait,
    slopLink,
    slopWall,
    slopOfGame,
    slopError,
    asks,
    roomAsks,
    usage,
    text,
    fill,
  ];
}

// --- Runtime serialization golden ---

function sampleServerPuzzle(): ServerPuzzle {
  return {
    rows: 1,
    cols: 2,
    blocks: [1],
    circles: [],
    clues: {
      across: [{ number: 1, text: "Feline pet", cellIndices: [0] }],
      down: [],
    },
    // cell 0 is a rebus solution; cell 1 is a black square.
    solution: ["CAT" as unknown as Solution, null],
    either: [
      {
        cells: [0],
        ways: [["CAT" as unknown as Solution], ["DOG" as unknown as Solution]],
      },
    ],
    art: [{ picture: "b0a2d", alt: null, frame: { x: 0, y: 0, w: 2, h: 1 } }],
    ending: {
      art: [
        {
          picture: "e4d1" as EndingPicture,
          alt: "A cat asleep",
          frame: { x: 0, y: 0, w: 2, h: 1 },
          over: true,
        },
      ],
    },
  };
}

/** Two boards: a drawing at rest, and then it moves and a letter lights. */
const STRIP = {
  things: [
    {
      id: "a",
      drawing: {
        box: [0, 0, 2, 1],
        paths: ["M0 0 L2 0 L2 1 Z"],
        marks: [{ path: 0, size: [1, 3] }],
      },
    },
    { id: "b", picture: "f00d" as EndingPicture },
  ],
  boards: [
    { things: { a: { shown: 1 } } },
    { ms: 900, things: { a: { state: 1 } }, lit: { cells: [0], line: "CAT" } },
  ],
} as unknown as EndingStrip;

describe("no solution leak (INV-6, DESIGN.md §4, §7)", () => {
  it("INV-6: a strip is shown whole, by `showEnding` alone, with no layers beside it", () => {
    const { ending } = sampleServerPuzzle();
    expect(showEnding({ ...ending!, strip: STRIP })).toEqual({
      art: [],
      strip: STRIP,
    });
  });

  it("INV-6: a dressed puzzle on the wire has its first board and no sign of another", () => {
    const layer: DrawnLayer = {
      drawing: {
        box: [0, 0, 2, 1],
        paths: ["M0 0 L2 0 L2 1 Z"],
        marks: [{ path: 0 }],
      },
      colors: { day: ["#14657a"], night: ["#0f4b60"] },
      alt: "A river",
      frame: { x: 0, y: 0, w: 2, h: 1 },
      on: "black",
    };
    const { ending, ...bare } = sampleServerPuzzle();
    void ending;
    const plain: ServerPuzzle = { ...bare, art: [layer] };
    const dressed: ServerPuzzle = {
      ...plain,
      ending: { art: [], strip: STRIP },
    };
    expect(toClientPuzzle(dressed).art).toEqual([layer]);
    expect(JSON.stringify(toClientPuzzle(dressed))).toBe(
      JSON.stringify(toClientPuzzle(plain)),
    );
  });

  it("INV-6: an ending is shown by `showEnding`, its layers and nothing else that is with them", () => {
    const { ending } = sampleServerPuzzle();
    const [layer] = ending!.art;
    const shown = showEnding({
      art: [
        { ...layer!, answer: "CAT" } as EndingLayer,
        { picture: layer!.picture, alt: null, frame: layer!.frame },
      ],
    });
    expect(shown).toEqual({
      art: [
        {
          picture: "e4d1",
          alt: "A cat asleep",
          frame: { x: 0, y: 0, w: 2, h: 1 },
          over: true,
        },
        { picture: "e4d1", alt: null, frame: { x: 0, y: 0, w: 2, h: 1 } },
      ],
    });
  });

  it("INV-6: a show is shown by `showStaged`, with no layers beside it", () => {
    const show = { props: [], events: [], home: 5, still: 4 };
    expect(showStaged(show as unknown as EndingShow)).toEqual({
      art: [],
      show,
    });
  });

  it("INV-6, INV-S10: the structural proof compiles, so no client-facing payload carries a Solution or a Fill", () => {
    // The guarantee is the successful typecheck; calling it here keeps the symbol live.
    expect(structuralProof).not.toThrow();
  });

  it("INV-6: toClientPuzzle drops the solution by construction, not by runtime stripping", () => {
    const client = toClientPuzzle(sampleServerPuzzle());
    expect("solution" in (client as unknown as Record<string, unknown>)).toBe(
      false,
    );
  });

  it("INV-6: a serialized ClientPuzzle contains no solution key and no solution value", () => {
    const client: ClientPuzzle = toClientPuzzle(sampleServerPuzzle());
    const json = JSON.stringify(client);
    expect(json).not.toContain("solution");
    expect(json).not.toContain("CAT");
    // Nor that the square is right in another way, or that any is (PROTOCOL.md section 10).
    expect(json).not.toMatch(/either|ways|DOG/);
    // Nor what it ends with, or that it ends with anything (section 12).
    expect(json).not.toMatch(/ending|e4d1|asleep|over/);
    expect(client.art).toMatchObject([{ picture: "b0a2d" }]);
    // The client shape still carries geometry and clues.
    expect(json).toContain("Feline pet");
  });
});

describe("deriveMask, the black-square silhouette (PROTOCOL.md §12; INV-6)", () => {
  it("matches the puzzle geometry: rows strings, each cols characters", () => {
    // A 3x4 grid with two blocks; the mask is row-major (cell i = r*cols + c).
    const mask = deriveMask({ rows: 3, cols: 4, blocks: [1, 11] });
    expect(mask).toHaveLength(3);
    expect(mask.every((row) => row.length === 4)).toBe(true);
    expect(mask).toEqual([".#..", "....", "...#"]);
  });

  it("marks black squares only, from the block indices and nothing else", () => {
    // Every character is one of the two pattern glyphs; the block count matches exactly.
    const mask = deriveMask({ rows: 2, cols: 2, blocks: [0, 3] });
    expect(mask).toEqual(["#.", ".#"]);
    const flat = mask.join("");
    expect(flat).toMatch(/^[#.]+$/);
    expect([...flat].filter((ch) => ch === "#")).toHaveLength(2);
  });

  it("INV-6: the mask carries no letter, number, or solution content, ever", () => {
    // Derived from a rebus puzzle whose solution plants a distinctive marker; the marker
    // (and any letter or digit) must never surface, because deriveMask never reads the solution.
    const server = sampleServerPuzzle();
    const mask = deriveMask(server);
    // Every row is only the two pattern glyphs; no letter, digit, or solution content survives.
    expect(mask.every((row) => /^[#.]*$/.test(row))).toBe(true);
    const json = JSON.stringify(mask);
    expect(json).not.toContain("CAT");
    expect(json).not.toMatch(/[A-Za-z0-9]/); // no letters or digits leak into the pattern
  });

  it("is derivable from ClientPuzzle geometry alone, no ServerPuzzle needed (INV-6)", () => {
    // The list endpoints hold only public geometry; the mask must derive from that, not the
    // solution. This proves the derivation's inputs are the INV-6-safe fields.
    const client: ClientPuzzle = toClientPuzzle(sampleServerPuzzle());
    expect(deriveMask(client)).toEqual([".#"]); // 1x2, cell 1 is the black square
  });
});
