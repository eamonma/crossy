// @vitest-environment happy-dom
// The remote mounted as the endgame mounts it: inside the player's context, over a real store. The
// remote appears only when a TV is in the room (PROTOCOL.md §12b `board.screens`); with no TV the
// endgame is the person's own and nothing goes on the wire.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Board, ClientMessage, ServerMessage } from "@crossy/protocol";
import { endgameFixture } from "../../demo/endgameFixtures";
import { peopleOf } from "../../endgame/people";
import { EndgamePlayer } from "../../endgame/player";
import { MomentLift } from "../../endgame/MomentLift";
import { EngineContext } from "../../endgame/playerContext";
import { buildPlayLog } from "../../endgame/playLog";
import { QuietContext, createQuietSlot } from "../../endgame/pageQuiet";
import type { QuietSlot } from "../../endgame/pageQuiet";
import { RoomContext } from "../../endgame/roomBits";
import {
  WordActionContext,
  createWordActionSlot,
  useWordAction,
} from "../../endgame/wordAction";
import { WordFoldContext, createWordFoldSlot } from "../../endgame/wordFold";
import type { WordFoldSlot } from "../../endgame/wordFold";
import { DEFAULT_RESOLVED_REACTION_SET } from "../../reactions/reactionSet";
import type { UseReactions } from "../../reactions/useReactions";
import { GameStore } from "../../store/gameStore";
import { followerLogOf } from "../follower/followerLog";
import { PartyRemote } from "./PartyRemote";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const INERT: UseReactions = {
  entries: [],
  hudOpen: false,
  hudCell: null,
  send: () => {},
  sendFromHud: () => {},
  closeHud: () => {},
  handleKeyDown: () => false,
  handleKeyUp: () => {},
};

const ME = "fixture-user-1";

let host: HTMLDivElement;
let root: Root;
let sent: ClientMessage[];
let store: GameStore;
let engine: EndgamePlayer;
let fp: string;
let quiet: QuietSlot;
let fold: WordFoldSlot;
/** The shared row of each of this phone's rows. */
let shared: readonly number[];

function board(o: Partial<Board>): Board {
  return {
    seq: 0,
    status: "completed",
    firstFillAt: null,
    completedAt: "2026-12-15T00:00:00Z",
    abandonedAt: null,
    cells: [],
    checkedWrongCells: [],
    checkCount: 0,
    participants: [],
    cursors: [],
    recentCommandIds: [],
    stats: null,
    ...o,
  };
}

/** The word view's header, as StoryHead draws the slot: the word action for 5 Across. */
function WordHead() {
  const action = useWordAction();
  return (
    <header data-testid="word-head">
      {action?.({ number: 5, direction: "across" })}
    </header>
  );
}

const receive = (m: ServerMessage) => act(() => store.receive(m));
const text = () => host.textContent?.replace(/\s+/g, " ") ?? "";

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  sent = [];
  store = new GameStore({ transport: { send: (m) => sent.push(m) } });
  const f = endgameFixture("four");
  const members = f.members.map(({ userId, name, color }) => ({
    userId,
    name,
    color,
  }));
  const room = {
    puzzle: f.puzzle,
    members,
    log: buildPlayLog(f.keystrokes),
    finished: f.keystrokes.rows,
    picks: f.picks,
    words: [...f.puzzle.acrossClues, ...f.puzzle.downClues],
  };
  engine = new EndgamePlayer(room, false, () => {});
  fp = followerLogOf(room).fp;
  shared = followerLogOf(room).toShared;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  quiet = createQuietSlot();
  fold = createWordFoldSlot();
  act(() =>
    root.render(
      <RoomContext.Provider
        value={{
          reactions: INERT,
          options: DEFAULT_RESOLVED_REACTION_SET.options,
          people: peopleOf(members, false),
        }}
      >
        <EngineContext.Provider value={engine}>
          <WordActionContext.Provider value={createWordActionSlot()}>
            <QuietContext.Provider value={quiet}>
              <WordFoldContext.Provider value={fold}>
                <PartyRemote store={store} selfId={ME} />
                <WordHead />
                <div data-testid="lift">
                  <MomentLift desktop={false} />
                </div>
              </WordFoldContext.Provider>
            </QuietContext.Provider>
          </WordActionContext.Provider>
        </EngineContext.Provider>
      </RoomContext.Provider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const welcome = (screens: number): ServerMessage => ({
  type: "welcome",
  protocolVersion: 1,
  self: { userId: ME, role: "solver" },
  board: board({ playback: null, screens }),
});

describe("the remote at the head of the finished room", () => {
  it("§12b: with no TV it draws nothing, and the person's play sends nothing", () => {
    receive(welcome(0));
    expect(host.querySelector("section")).toBeNull();
    act(() => engine.toggle());
    expect(sent).toEqual([]);
  });

  it("§12b: a TV paired turns Watching together on, and Band appears", () => {
    receive(welcome(0));
    receive({ type: "screens", count: 1 });
    expect(text()).toContain(Copy.remote.state.waiting);
    expect(
      host.querySelector('[role="switch"]')?.getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("§9a: following, the person's play goes to the room, and the room's state reads in words", () => {
    receive(welcome(1));
    act(() => engine.toggle());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "movePlayback",
      fp,
      via: "press",
      state: "playing",
    });
    const nonce = (sent[0] as { nonce: string }).nonce;
    receive({
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp,
      row: 0,
      state: "playing",
      by: ME,
      via: "press",
      nonce,
    });
    expect(text()).toContain(Copy.remote.state.playing);
    expect(text()).toContain(Copy.remote.mover.you({ verb: "play" }));
  });

  it("§9a: another member's touch names them", () => {
    receive(welcome(1));
    receive({
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp,
      row: 3,
      state: "paused",
      by: "fixture-user-2",
      via: "press",
      nonce: "n1",
    });
    expect(text()).toContain(Copy.remote.state.paused);
    expect(text()).toContain(
      Copy.remote.mover.them({ verb: "pause", name: "Ivo" }),
    );
  });

  it("Together off: watching on your own, and nothing more is sent", () => {
    receive(welcome(1));
    act(() =>
      host.querySelector<HTMLButtonElement>('[role="switch"]')!.click(),
    );
    expect(text()).toContain(Copy.remote.state.alone);
    act(() => engine.toggle());
    expect(sent).toEqual([]);
  });

  const head = () =>
    host.querySelector<HTMLElement>("[data-testid=word-head]")!;
  const headButtons = () => [...head().querySelectorAll("button")];

  it("§12b: with no TV the word view offers no Show on TV", () => {
    receive(welcome(0));
    expect(headButtons()).toEqual([]);
  });

  it("§9a: Show on TV in the word view puts the word up: a paused press carrying it, and the line says so", () => {
    receive(welcome(1));
    expect(headButtons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.show,
    ]);
    act(() => headButtons()[0]!.click());
    expect(sent.at(-1)).toMatchObject({
      type: "movePlayback",
      fp,
      state: "paused",
      via: "press",
      word: { dir: "across", num: 5 },
    });
    expect(text()).toContain(Copy.remote.shown.you({ label: "5 Across" }));
    expect(headButtons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.again,
      Copy.remote.word.close,
    ]);
    act(() => headButtons()[1]!.click());
    const close = sent.at(-1)!;
    expect(close).toMatchObject({ via: "press", state: "paused" });
    expect("word" in close).toBe(false);
    expect(text()).toContain(Copy.remote.mover.you({ verb: "close" }));
    expect(headButtons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.show,
    ]);
  });

  it("another member's word: the line names them, and a tap opens that word here", () => {
    receive(welcome(1));
    receive({
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp,
      row: 3,
      state: "paused",
      by: "fixture-user-2",
      via: "press",
      word: { dir: "across", num: 5 },
      nonce: "n1",
    });
    expect(text()).toContain(
      Copy.remote.shown.them({ name: "Ivo", label: "5 Across" }),
    );
    act(() =>
      host.querySelector<HTMLButtonElement>("[data-part=shown-word]")!.click(),
    );
    expect(engine.story?.parts.word).toMatchObject({
      number: 5,
      direction: "across",
    });
  });

  const across = (num: number) =>
    engine.room.words.find(
      (w) => w.direction === "across" && w.number === num,
    )!;
  const showMine = () => {
    act(() => engine.openWord(across(5)));
    act(() => headButtons()[0]!.click());
  };

  it("§9a: the word open here, once up on the TV, folds this screen to the word's controls; Close brings Story back", () => {
    receive(welcome(1));
    act(() => engine.openWord(across(5)));
    expect(fold.get()).toBeNull();
    act(() => headButtons()[0]!.click());
    expect(fold.get()?.line).toBe(Copy.remote.shown.you({ label: "5 Across" }));
    act(() => headButtons()[1]!.click());
    expect(fold.get()).toBeNull();
    expect(engine.story?.parts.word.number).toBe(5);
  });

  it("§9a: folded, the pager sends the next word up in its place, and this screen opens it", () => {
    receive(welcome(1));
    showMine();
    act(() => fold.get()!.page(1));
    const now = engine.story!.parts.word;
    expect(now.number === 5 && now.direction === "across").toBe(false);
    expect(sent.at(-1)).toMatchObject({
      type: "movePlayback",
      state: "paused",
      word: { dir: now.direction, num: now.number },
    });
    expect(fold.get()?.line).toBe(
      Copy.remote.shown.you({
        label: Copy.solve.clueName({
          number: now.number,
          direction: now.direction,
        }),
      }),
    );
  });

  it("§9a: folded, the transport plays the room on: the word comes down and this screen follows", () => {
    receive(welcome(1));
    showMine();
    act(() => fold.get()!.play());
    const play = sent.at(-1)!;
    expect(play).toMatchObject({ type: "movePlayback", state: "playing" });
    expect("word" in play).toBe(false);
    expect(engine.story).toBeNull();
    expect(fold.get()).toBeNull();
  });

  it("another member's word: the line opens the same controls here", () => {
    receive(welcome(1));
    receive({
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp,
      row: 3,
      state: "paused",
      by: "fixture-user-2",
      via: "press",
      word: { dir: "across", num: 5 },
      nonce: "n1",
    });
    expect(fold.get()).toBeNull();
    act(() =>
      host.querySelector<HTMLButtonElement>("[data-part=shown-word]")!.click(),
    );
    expect(fold.get()?.line).toBe(
      Copy.remote.shown.them({ name: "Ivo", label: "5 Across" }),
    );
  });

  it("a word open here that is not the one up stays this screen's Story", () => {
    receive(welcome(1));
    act(() => engine.openWord(across(1)));
    receive({
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp,
      row: 3,
      state: "paused",
      by: "fixture-user-2",
      via: "press",
      word: { dir: "across", num: 5 },
      nonce: "n1",
    });
    expect(fold.get()).toBeNull();
  });

  it("§9a: an out-of-date member is offered no Show on TV", () => {
    receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: ME, role: "solver" },
      board: board({
        playback: {
          rev: 1,
          touchRev: 1,
          fp: "13-7e5f9a01",
          row: 3,
          state: "paused",
          by: "fixture-user-2",
        },
        screens: 1,
      }),
    });
    expect(headButtons()).toEqual([]);
  });

  const playing = (
    state: "playing" | "paused",
    rev: number,
  ): ServerMessage => ({
    type: "playback",
    rev,
    touchRev: rev,
    fp,
    row: 3,
    state,
    by: "fixture-user-2",
    via: "press",
    nonce: `n${rev}`,
  });

  it("a quiet phone while a TV plays: quiet while the room plays, the page the phone's when it pauses", () => {
    receive(welcome(1));
    expect(quiet.get()).toBe(false);
    receive(playing("playing", 1));
    expect(quiet.get()).toBe(true);
    receive(playing("paused", 2));
    expect(quiet.get()).toBe(false);
    receive(playing("playing", 3));
    expect(quiet.get()).toBe(true);
    // Together off: the page is the phone's again.
    act(() =>
      host.querySelector<HTMLButtonElement>('[role="switch"]')!.click(),
    );
    expect(quiet.get()).toBe(false);
  });

  it("a quiet phone while a TV plays: the play run out to the end gives the page back", () => {
    receive(welcome(1));
    receive(playing("playing", 1));
    expect(quiet.get()).toBe(true);
    receive({
      type: "playback",
      rev: 2,
      touchRev: 1,
      fp,
      row: shared.at(-1)!,
      state: "playing",
      by: "fixture-user-2",
      via: "cue",
      nonce: "c2",
    });
    expect(quiet.get()).toBe(false);
  });

  it("a quiet phone while a TV plays: the TV leaving gives the page back", () => {
    receive(welcome(1));
    receive(playing("playing", 1));
    expect(quiet.get()).toBe(true);
    receive({ type: "screens", count: 0 });
    expect(quiet.get()).toBe(false);
  });

  const lift = () => host.querySelector<HTMLElement>("[data-testid=lift]")!;
  const liftButtons = () => [...lift().querySelectorAll("button")];
  /** The first pick row that names a word, and the first that names none. */
  const pickRow = (names: boolean) =>
    engine.rows.findIndex(
      (r) => r.kind === "pick" && r.pick.clues.length > 0 === names,
    );

  it("§9a: lift a moment to the TV: at rest on a moment, Show on TV for the word it names", () => {
    receive(welcome(1));
    const row = pickRow(true);
    expect(row).toBeGreaterThanOrEqual(0);
    const r = engine.rows[row]!;
    if (r.kind !== "pick") throw new Error("not a pick");
    const word = r.pick.clues[0]!;
    const label = Copy.solve.clueName({
      number: word.number,
      direction: word.direction,
    });
    // The room rests on the moment, as a tap on its row leaves it, and so does this phone.
    receive({
      type: "playback",
      rev: 1,
      touchRev: 1,
      fp,
      row: shared[row]!,
      state: "paused",
      by: ME,
      via: "press",
      nonce: "n0",
    });
    act(() => engine.land(row));
    expect(liftButtons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.lift({ label }),
    ]);
    act(() => liftButtons()[0]!.click());
    expect(sent.at(-1)).toMatchObject({
      type: "movePlayback",
      fp,
      state: "paused",
      via: "press",
      word: { dir: word.direction, num: word.number },
    });
    // The phone follows the room back onto the moment it paused on (a glide this test lands).
    act(() => engine.land(row));
    // Up on the TV: Show again and Close, as in the word view.
    expect(liftButtons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.again,
      Copy.remote.word.close,
    ]);
  });

  it("a moment that names no word offers nothing to the TV", () => {
    receive(welcome(1));
    const row = pickRow(false);
    expect(row).toBeGreaterThanOrEqual(0);
    act(() => engine.land(row));
    expect(liftButtons()).toEqual([]);
  });

  it("no TV, or a word row: no lift", () => {
    receive(welcome(0));
    act(() => engine.land(pickRow(true)));
    expect(liftButtons()).toEqual([]);
    receive({ type: "screens", count: 1 });
    act(() => engine.land(pickRow(true)));
    expect(liftButtons()).toHaveLength(1);
    act(() => engine.land(engine.rows.findIndex((r) => r.kind === "word")));
    expect(liftButtons()).toEqual([]);
  });

  it("§12b: the TV leaving takes Band away", () => {
    receive(welcome(1));
    expect(host.querySelector("section")).not.toBeNull();
    receive({ type: "screens", count: 0 });
    expect(host.querySelector("section")).toBeNull();
  });
});
