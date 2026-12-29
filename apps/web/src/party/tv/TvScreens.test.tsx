// @vitest-environment happy-dom
// The TV's screens as a sofa sees them: the pairing screen (PairingScreen.tsx) in each of its states,
// and the screening (PartyTv with a screening, screening.ts) driven through the real store, the TV's
// real replay player and the follower, as TvApp drives them.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Board, Participant, RoomPlayback } from "@crossy/protocol";
import { endgameFixture } from "../../demo/endgameFixtures";
import { GameStore } from "../../store/gameStore";
import { createFollower, roomFeedOf } from "../follower/follower";
import { createScreenPlayer, TV_TIMING } from "../follower/screen";
import { storyCounts, storyTimes } from "../follower/wordPage";
import { pairingLink, PairingScreen } from "./PairingScreen";
import type { PairingShown } from "./PairingScreen";
import { PartyTv } from "./PartyTv";
import type { TvScreening } from "./useScreening";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const cleanups: (() => void)[] = [];

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  for (const c of cleanups.splice(0)) c();
});

const render = (node: React.ReactNode) => act(() => root.render(node));

describe("the pairing screen", () => {
  const pair = (shown: PairingShown, lost = false) =>
    render(<PairingScreen shown={shown} lost={lost} />);

  it("shows the code as six squares in two groups of three, spoken one character at a time", () => {
    pair({ kind: "showing", code: "ABC347" });
    const groups = host.querySelectorAll(".tv-code-group");
    expect(groups).toHaveLength(2);
    expect([...groups].map((g) => g.textContent)).toEqual(["ABC", "347"]);
    expect(
      host.querySelector(".tv-code-squares")?.getAttribute("aria-label"),
    ).toBe(Copy.party.pair.codeLabel({ code: "A B C 3 4 7" }));
    expect(host.textContent).toContain(Copy.party.pair.title);
    expect(host.textContent).toContain(Copy.party.pair.how);
  });

  it("§12b: puts the invite host's /tv/{code} link in the QR, never anything that pairs", () => {
    pair({ kind: "showing", code: "ABC347" });
    expect(host.querySelector(".tv-pair-qr svg")).not.toBeNull();
    expect(host.textContent).toContain(Copy.party.pair.scan);
    expect(pairingLink("ABC347")).toBe("https://crossy.ing/tv/ABC347");
  });

  it("says what it is doing while there is no code", () => {
    pair({ kind: "asking" });
    expect(host.textContent).toContain(Copy.party.pair.asking);
    expect(host.querySelector(".tv-pair-qr")).toBeNull();
    pair({ kind: "offline" });
    expect(host.textContent).toContain(Copy.party.pair.offline);
    pair({ kind: "opening" });
    expect(host.textContent).toContain(Copy.party.opening);
    expect(host.querySelector(".tv")?.getAttribute("data-tv-state")).toBe(
      "opening",
    );
  });

  it("says once that the room was taken off the screen", () => {
    pair({ kind: "showing", code: "ABC347" }, true);
    expect(host.textContent).toContain(Copy.party.pair.lost);
  });
});

// ---- The screening -------------------------------------------------------------------------

const fixture = endgameFixture("four");
const puzzle = fixture.puzzle;
const CELLS = puzzle.cols * puzzle.rows;
const MOVER = fixture.members[1]!;

function participants(): Participant[] {
  return fixture.members.map((m) => ({
    userId: m.userId,
    displayName: m.name,
    avatarUrl: null,
    color: "#e5484d",
    role: "solver",
    connected: true,
  }));
}

function completedBoard(playback: RoomPlayback | null): Board {
  return {
    seq: 40,
    status: "completed",
    firstFillAt: "2026-12-15T20:00:00Z",
    completedAt: "2026-12-15T20:09:00Z",
    abandonedAt: null,
    cells: Array.from({ length: CELLS }, (_, i) =>
      puzzle.blocks.has(i)
        ? { v: null, by: null }
        : { v: fixture.letters.get(i) ?? "A", by: MOVER.userId },
    ),
    checkedWrongCells: [],
    checkCount: 0,
    checkVote: null,
    participants: participants(),
    cursors: [],
    recentCommandIds: [],
    stats: {
      solveTimeSeconds: 540,
      totalEvents: 20,
      participantCount: 4,
      checkCount: 0,
    },
    playback,
    screens: 1,
  };
}

function screeningRoom(
  playback: RoomPlayback | null,
  people: Participant[] = participants(),
): {
  store: GameStore;
  screening: TvScreening;
} {
  const store = new GameStore({ transport: { send() {} } });
  const player = createScreenPlayer({
    play: { keystrokes: fixture.keystrokes, picks: fixture.picks },
    puzzle,
    members: fixture.members.map(({ userId, name }) => ({
      userId,
      name,
      color: "#e5484d",
    })),
    reduceMotion: true,
  });
  store.receive({
    type: "sync",
    board: { ...completedBoard(playback), participants: people },
  });
  const follower = createFollower({
    role: "tv",
    userId: null,
    log: player.log,
    player: player.handle,
    feed: roomFeedOf(store),
    reduceMotion: true,
    timing: TV_TIMING,
  });
  cleanups.push(() => follower.dispose());
  return { store, screening: { player, follower } };
}

const fp = () =>
  createScreenPlayer({
    play: { keystrokes: fixture.keystrokes, picks: fixture.picks },
    puzzle,
    members: [],
    reduceMotion: true,
  }).log.fp;

const tvOf = () => host.querySelector(".tv")!;

describe("the screening's cast key shows people's pictures (PROTOCOL.md section 4)", () => {
  const PICTURE = "data:image/gif;base64,R0lGODlhAQABAAAAACw7";
  const screen = (people: Participant[]) => {
    const { store, screening } = screeningRoom(
      {
        rev: 1,
        touchRev: 1,
        fp: fp(),
        row: 3,
        state: "playing",
        by: MOVER.userId,
      },
      people,
    );
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
  };
  const faces = () => [
    ...host.querySelectorAll<HTMLElement>(".tv-cast .tv-cast-face"),
  ];

  it("a picture lies over the initial, for whoever has one", () => {
    const people = participants().map((p, i) =>
      i === 1 ? { ...p, avatarUrl: PICTURE } : p,
    );
    screen(people);
    expect(host.querySelector(".tv-cast")?.getAttribute("data-form")).toBe(
      "faces",
    );
    expect(
      faces().map((f) => f.querySelector("img")?.getAttribute("src") ?? null),
    ).toEqual(people.map((p) => p.avatarUrl));
    expect(faces().map((f) => f.textContent)).toEqual(
      people.map((p) => p.displayName[0]),
    );
  });

  it("a crowd's dots stay dots", () => {
    screen(
      Array.from({ length: 10 }, (_, i) => ({
        ...participants()[0]!,
        userId: `p${i}`,
        displayName: `Bartholomew ${i}`,
        avatarUrl: PICTURE,
      })),
    );
    expect(host.querySelector(".tv-cast")?.getAttribute("data-form")).not.toBe(
      "faces",
    );
    expect(faces()).toHaveLength(10);
    expect(host.querySelector(".tv-cast img")).toBeNull();
  });
});

describe("the screening", () => {
  it("§9a: rests on the finished board, with the room's names, until someone presses play", () => {
    const { store, screening } = screeningRoom(null);
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    expect(tvOf().getAttribute("data-screening")).toBeNull();
    expect(tvOf().getAttribute("data-phase")).toBe("rest");
    expect(host.querySelector(".tv-strip")).not.toBeNull();
  });

  it("plays with the room as a Page: the board on the left, the screening's side beside it, the cast key along the foot", () => {
    const { store, screening } = screeningRoom({
      rev: 1,
      touchRev: 1,
      fp: fp(),
      row: 3,
      state: "playing",
      by: MOVER.userId,
    });
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    expect(tvOf().getAttribute("data-screening")).toBe("playing");
    expect(host.querySelector(".tv-page .tv-board")).not.toBeNull();
    expect(host.querySelector(".tv-screening-side")).not.toBeNull();
    expect(host.querySelector(".tv-strip")).toBeNull();
    // Every member, in room order, by name, whole.
    expect(
      [...host.querySelectorAll(".tv-cast-name")].map((n) => n.textContent),
    ).toEqual(fixture.members.map((m) => m.name));
    expect(host.querySelector(".tv-mover")?.textContent).toBe(
      Copy.remote.mover.them({ verb: "play", name: MOVER.name }),
    );
    expect(host.querySelector(".tv-mark")).not.toBeNull();
    expect(host.querySelector(".tv-front-row")).toBeNull();
  });

  it("pauses with the room, and says so", () => {
    const { store, screening } = screeningRoom({
      rev: 2,
      touchRev: 2,
      fp: fp(),
      row: 3,
      state: "paused",
      by: MOVER.userId,
    });
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    expect(tvOf().getAttribute("data-screening")).toBe("paused");
    expect(host.querySelector(".tv-paused")?.textContent).toBe(
      Copy.party.screening.paused,
    );
    expect(host.querySelector(".tv-mover")?.textContent).toBe(
      Copy.remote.mover.them({ verb: "pause", name: MOVER.name }),
    );
  });

  it("sees the room out at the end with Front row in gold", () => {
    const { store, screening } = screeningRoom(null);
    const end = screening.player.log.rows.length - 1;
    // Played out: the cues that carry a playing room to its end row keep it playing (§9a).
    act(() =>
      store.receive({
        type: "sync",
        board: completedBoard({
          rev: 3,
          touchRev: 3,
          fp: fp(),
          row: end,
          state: "playing",
          by: MOVER.userId,
        }),
      }),
    );
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    expect(tvOf().getAttribute("data-screening")).toBe("end");
    expect(host.querySelector(".tv-front-row img[data-on]")).not.toBeNull();
    expect(host.textContent).toContain(
      Copy.completion.solved({ company: "solo" }),
    );
  });

  it("§9a: a room paused on its end row stays on the page, never seen out: a word closed there", () => {
    const { store, screening } = screeningRoom(null);
    const end = screening.player.log.rows.length - 1;
    act(() =>
      store.receive({
        type: "sync",
        board: completedBoard({
          rev: 3,
          touchRev: 3,
          fp: fp(),
          row: end,
          state: "paused",
          by: MOVER.userId,
        }),
      }),
    );
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    expect(tvOf().getAttribute("data-screening")).toBe("paused");
    expect(host.querySelector(".tv-page")).not.toBeNull();
    expect(host.querySelector(".tv-cast")).not.toBeNull();
    expect(host.querySelector(".tv-front-row")).toBeNull();
  });

  it("shows the TV's own notice when it has one", () => {
    const { store } = screeningRoom(null);
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        note={Copy.party.idle}
      />,
    );
    expect(host.querySelector(".tv-notice")?.textContent).toBe(Copy.party.idle);
  });
});

// ---- A word shown on a TV with no screening ------------------------------------------------

describe("a shown word on a TV that screens the replay: Page", () => {
  const word = puzzle.acrossClues[0]!;
  const shown = (): RoomPlayback => ({
    rev: 3,
    touchRev: 3,
    fp: fp(),
    row: 3,
    state: "paused",
    by: MOVER.userId,
    word: { dir: "across", num: word.number },
  });

  it("§9a: the column turns into Story's page for the word, the phone's own rows and counts", () => {
    const { store, screening } = screeningRoom(shown());
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    const parts = screening.player.storyOf(word);
    const page = host.querySelector(".tv-page-word")!;
    expect(page.querySelector(".tv-word-label")?.textContent).toBe(
      Copy.solve.clueName({ number: word.number, direction: "across" }),
    );
    expect(page.querySelector(".tv-word-by")?.textContent).toBe(
      Copy.party.screening.shownBy({ name: MOVER.name }),
    );
    expect(page.querySelectorAll(".tv-page-row")).toHaveLength(
      parts.rows.length,
    );
    expect(page.querySelectorAll(".tv-page-tape i")).toHaveLength(parts.count);
    expect(page.textContent).toContain(storyCounts(parts));
    for (const t of storyTimes(parts)) expect(page.textContent).toContain(t);
    expect(host.querySelector(".tv-lifted")).not.toBeNull();
  });

  it("§9a: a word shown with the replay run out to its end is the Page too", () => {
    const last = createScreenPlayer({
      play: { keystrokes: fixture.keystrokes, picks: fixture.picks },
      puzzle,
      members: [],
      reduceMotion: true,
    }).log.rows.length;
    const { store, screening } = screeningRoom({ ...shown(), row: last - 1 });
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    expect(host.querySelector(".tv-page-word")).not.toBeNull();
    expect(host.querySelector(".tv-front-row")).toBeNull();
  });

  it("the cast key lights the word's people and leaves everyone else resting", () => {
    const { store, screening } = screeningRoom(shown());
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    const typed = new Set(
      screening.player.storyOf(word).story.keys.map((k) => k.userId),
    );
    const names = [...host.querySelectorAll(".tv-cast-who")];
    expect(names).toHaveLength(fixture.members.length);
    fixture.members.forEach((m, i) =>
      expect(names[i]?.hasAttribute("data-lit"), m.name).toBe(
        typed.has(m.userId),
      ),
    );
  });
});

describe("a shown word on a TV that cannot screen the replay", () => {
  const clue = puzzle.acrossClues[0]!;
  const word = { dir: "across", num: clue.number } as const;
  const shownRoom = (over: Partial<RoomPlayback> = {}): RoomPlayback => ({
    rev: 4,
    touchRev: 4,
    fp: fp(),
    row: 3,
    state: "paused",
    by: MOVER.userId,
    word,
    ...over,
  });

  /** The paused press that takes the word down: the same room, no word. */
  const closed = (): RoomPlayback => {
    const { rev, touchRev, fp, row, state, by } = shownRoom({
      rev: 5,
      touchRev: 5,
    });
    return { rev, touchRev, fp, row, state, by };
  };

  /** A paired TV the server refused the play log: the store alone, no screening. */
  function bareRoom(playback: RoomPlayback | null): GameStore {
    const store = new GameStore({ transport: { send() {} } });
    store.receive({ type: "sync", board: completedBoard(playback) });
    return store;
  }

  const lifted = () => [...host.querySelectorAll(".tv-lifted-sq")];
  const answer = () => clue.cells.map((c) => fixture.letters.get(c) ?? "");

  function expectStillWord(): void {
    expect(tvOf().hasAttribute("data-word")).toBe(true);
    expect(host.querySelector(".tv-word-label")?.textContent).toBe(
      Copy.solve.clueName({ number: clue.number, direction: "across" }),
    );
    expect(host.querySelector(".tv-word-by")?.textContent).toBe(
      Copy.party.screening.shownBy({ name: MOVER.name }),
    );
    expect(host.querySelector(".tv-subtitle")?.textContent).toBe(
      clue.text ?? "",
    );
    // The finished answer, whole, with no tries: every square right, none ringed or struck.
    expect(lifted()).toHaveLength(clue.cells.length);
    expect(
      lifted().map((sq) => sq.querySelector("text:last-of-type")?.textContent),
    ).toEqual(answer());
    expect(host.querySelector(".tv-lifted line")).toBeNull();
    expect(host.querySelector(".tv-lifted rect[fill=none]")).toBeNull();
  }

  it("§12b: without the play log, the word rises out of the finished board: its clue, its name, who showed it, the answer", () => {
    const store = bareRoom(shownRoom());
    render(<PartyTv store={store} puzzle={puzzle} code={null} name="Friday" />);
    expect(tvOf().getAttribute("data-phase")).toBe("rest");
    expectStillWord();
  });

  it("§9a: out of date, the TV keeps the finished board and still shows the word", () => {
    const { store, screening } = screeningRoom(
      shownRoom({ fp: "13-7e5f9a01" }),
    );
    render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        screening={screening}
      />,
    );
    expect(tvOf().getAttribute("data-screening")).toBeNull();
    expectStillWord();
  });

  it("§9a: Close takes the word down again", () => {
    const store = bareRoom(shownRoom());
    render(<PartyTv store={store} puzzle={puzzle} code={null} name="Friday" />);
    expect(tvOf().hasAttribute("data-word")).toBe(true);
    act(() =>
      store.receive({
        type: "playback",
        ...closed(),
        via: "press",
        nonce: "n5",
      }),
    );
    expect(tvOf().hasAttribute("data-word")).toBe(false);
    expect(host.querySelector(".tv-word-label")).toBeNull();
  });
});
