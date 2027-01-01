// A dressed puzzle in a room, behind `?demo=boards` in development only (App.tsx): the production room (LiveApp's
// LiveGame) or its TV on the real store, with two people in it, fed in memory the frames a session would send
// (fakeSession.ts). Every letter is there but one. Type it, or wait, and the puzzle ends as its maker had it.
//
//   look=current | windowBox | lanterns      the strip, made for the grid (boardsFixture.ts)
//   grid=15 | 25 | 5
//   show=goose | pirates | clocks | goose2 | pirates2 | clocks2 | bees | beesLean
//                                            in place of both: a puzzle that ends with a show (showsFixture.ts)
//   fill=most | half | none                  how much of it is solved
//   marks=1                                  pencilled letters, squares a check marked wrong, circles and shades
//   finish=2                                 the last letter lands by itself, so many seconds on
//   tv=1                                     the room's TV
//
// `window.boardsLab.finish()` lands the last letter from a script. No networking happens here.
import { useEffect, useMemo } from "react";
import { BoardArtProvider } from "../art/BoardArt";
import { EndingProvider } from "../art/ending/EndingProvider";
import type { Board } from "../domain/boards";
import { puzzleOfView } from "../domain/puzzleView";
import { createMockIdentity } from "../identity";
import { LiveGame } from "../LiveApp";
import type { Ready } from "../LiveApp";
import type { WsTransport } from "../net/wsTransport";
import { PartyTv } from "../party/tv/PartyTv";
import { GRIDS, LOOKS, dressed } from "./boardsFixture";
import type { GridName, Look, Solved } from "./boardsFixture";
import { SHOWS } from "./showsFixture";
import type { ShowName } from "./showsFixture";
import { createFakeSession, SELF_USER_ID } from "./fakeSession";

/** As the game view would have it. */
function puzzleOf(
  { cols, rows, blocks, across, down }: Solved,
  art: ReturnType<typeof dressed>["art"],
  marks: boolean,
) {
  const clues = (of: Readonly<Record<number, string>>) =>
    Object.entries(of).map(([number, text]) => ({
      number: Number(number),
      text,
    }));
  return puzzleOfView({
    cols,
    rows,
    blocks: [...blocks],
    clues: { across: clues(across), down: clues(down) },
    ...(marks && { circles: [33, 34, 35, 110], shadedCircles: [20, 21, 111] }),
    ...(art && { art }),
  });
}

const oneOf = <T extends string>(all: readonly T[], said: string | null): T =>
  all.find((one) => one === said) ?? all[0]!;

export default function BoardsLab({ params }: { params: URLSearchParams }) {
  const look = oneOf(Object.keys(LOOKS) as Look[], params.get("look"));
  const size = oneOf(["15", "25", "5"], params.get("grid"));
  const show = Object.hasOwn(SHOWS, params.get("show") ?? "")
    ? SHOWS[params.get("show") as ShowName]
    : null;
  const fill = oneOf(["most", "half", "none"], params.get("fill"));
  const marks = params.get("marks") === "1";
  const finish = Number(params.get("finish"));
  const room = useMemo(() => {
    const grid = show?.grid ?? GRIDS[Number(size) as GridName];
    const { art, ending } =
      show === null
        ? dressed(look, grid)
        : { art: undefined, ending: { art: [], show: show.show } };
    const open = grid.letters.flatMap((one, cell) =>
      one === "#" ? [] : [cell],
    );
    const last = open.at(-1)!;
    const puzzle = puzzleOf(grid, art, marks);
    const there = (cell: number): boolean =>
      fill === "most" ? cell !== last : fill === "half" && cell % 7 < 4;
    const board: Board = {
      id: "boards",
      label: "",
      puzzle,
      initialFills: new Map(
        open.filter(there).map((cell) => [cell, grid.letters[cell]!]),
      ),
      teammates: [
        {
          id: "ana",
          initial: "A",
          cell: open[Math.floor(open.length * 0.4)]!,
          direction: "across",
        },
        { id: "kofi", initial: "K", cell: open.at(-20)!, direction: "down" },
      ],
    };
    const session = createFakeSession(board, {
      by: (cell) =>
        (Math.floor(cell / grid.cols) * 3 + (cell % grid.cols)) % 8 < 4
          ? "ana"
          : SELF_USER_ID,
      pencil: (cell) => marks && cell % 11 === 3,
      wrong: marks ? open.filter((cell) => cell % 37 === 20) : [],
    });
    const { store } = session;
    return {
      ending,
      grid,
      puzzle,
      store,
      session,
      finish(): void {
        for (const cell of open)
          if (store.renderValue(cell) !== grid.letters[cell])
            store.placeLetter(cell, grid.letters[cell]!);
        // Once the letters have come back from the session.
        window.setTimeout(() => session.completeGame(), 240);
      },
    };
  }, [look, size, show, fill, marks]);
  const identity = useMemo(
    () =>
      createMockIdentity({
        initialSession: {
          userId: SELF_USER_ID,
          displayName: "You",
          isAnonymous: false,
          avatarUrl: null,
        },
      }),
    [],
  );
  useEffect(() => {
    (window as unknown as Record<string, unknown>)["boardsLab"] = room;
    // The last letter typed by hand ends it too.
    const { store, grid, session } = room;
    const off = store.subscribe(() => {
      if (
        store.status === "ongoing" &&
        grid.letters.every(
          (one, cell) => one === "#" || store.renderValue(cell) === one,
        )
      )
        window.setTimeout(() => session.completeGame(), 240);
    });
    const timer =
      finish > 0 ? window.setTimeout(room.finish, finish * 1000) : undefined;
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [room, finish]);

  const name = show?.title ?? "Friday five";
  const nobody = () => Promise.resolve(new Response(null, { status: 404 }));
  const inRoom = (children: React.ReactNode) => (
    <BoardArtProvider puzzle={room.puzzle} read={nobody}>
      <EndingProvider
        key={`${look} ${size} ${show?.title}`}
        ask={() => Promise.resolve(Response.json(room.ending))}
        read={nobody}
        grid={room.puzzle}
      >
        {children}
      </EndingProvider>
    </BoardArtProvider>
  );
  if (params.get("tv") === "1")
    return inRoom(
      <PartyTv
        store={room.store}
        puzzle={room.puzzle}
        gameId="boards-lab"
        code="SECONDBR"
        name={name}
      />,
    );
  const ready: Ready = {
    connection: {
      store: room.store,
      transport: {} as WsTransport,
      close: () => {},
    },
    puzzle: room.puzzle,
    role: "solver",
    gameId: "boards-lab",
    code: null,
    name,
    apiBase: "",
    selfId: SELF_USER_ID,
    isAnonymous: false,
    members: room.store.participants.map((p) => ({
      userId: p.userId,
      role: p.role,
      joinedAt: new Date(0).toISOString(),
    })),
    puzzleTitle: null,
    puzzleAuthor: null,
    crew: null,
  };
  return inRoom(
    <LiveGame
      ready={ready}
      identity={identity}
      navigate={() => {}}
      inShell={false}
      params={params}
    />,
  );
}
