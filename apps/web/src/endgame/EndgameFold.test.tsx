// @vitest-environment happy-dom
// The word view folded to a remote (wordFold.ts): while the word open here is up on a TV, the
// column keeps only the word's controls (its name, the pager, the word action), the clue and its
// times, and a transport that plays the room on. Story's rows, its tape, its close and the
// board's replay of the word step away; without the fold, Story is as it was
// (party/remote/WORD-ON-TV.md).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import { EndgameRoom } from "./EndgameRoom";
import { peopleOf } from "./people";
import { EndgamePlayer } from "./player";
import { EngineContext } from "./playerContext";
import { buildPlayLog } from "./playLog";
import { QuietContext, createQuietSlot } from "./pageQuiet";
import { RoomContext } from "./roomBits";
import { WordActionContext, createWordActionSlot } from "./wordAction";
import { WordFoldContext, createWordFoldSlot } from "./wordFold";
import type { WordFold } from "./wordFold";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = endgameFixture("four");
const members = fixture.members.map(({ userId, name, color }) => ({
  userId,
  name,
  color,
}));
const reactions: UseReactions = {
  entries: [],
  hudOpen: false,
  hudCell: null,
  send: () => {},
  sendFromHud: () => {},
  closeHud: () => {},
  handleKeyDown: () => false,
  handleKeyUp: () => {},
};
const word = fixture.puzzle.acrossClues[0]!;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function mount(fold: WordFold | null) {
  const engine = new EndgamePlayer(
    {
      puzzle: fixture.puzzle,
      members,
      log: buildPlayLog(fixture.keystrokes),
      finished: fixture.keystrokes.rows,
      picks: fixture.picks,
      words: [...fixture.puzzle.acrossClues, ...fixture.puzzle.downClues],
    },
    false,
    () => {},
  );
  engine.openWord(word);
  const slot = createWordFoldSlot();
  slot.set(fold);
  act(() =>
    root.render(
      <RoomContext.Provider
        value={{
          reactions,
          options: DEFAULT_RESOLVED_REACTION_SET.options,
          people: peopleOf(members, false),
        }}
      >
        <EngineContext.Provider value={engine}>
          <WordActionContext.Provider value={createWordActionSlot()}>
            <QuietContext.Provider value={createQuietSlot()}>
              <WordFoldContext.Provider value={slot}>
                <EndgameRoom
                  form="play"
                  puzzle={fixture.puzzle}
                  letters={fixture.letters}
                  picks={null}
                  solve={undefined}
                  cursor={null}
                  initialClue={undefined}
                />
              </WordFoldContext.Provider>
            </QuietContext.Provider>
          </WordActionContext.Provider>
        </EngineContext.Provider>
      </RoomContext.Provider>,
    ),
  );
  return { engine, slot };
}

const fold = (over: Partial<WordFold> = {}): WordFold => ({
  page: () => {},
  play: () => {},
  ...over,
});

describe("Story, unfolded", () => {
  it("the word's page: its rows, its clue and its tape, with the close", () => {
    mount(null);
    expect(host.querySelector(".ec-rows")).not.toBeNull();
    expect(host.querySelector(".ec-slot-story")).not.toBeNull();
    expect(host.querySelector(".er-face[data-face=story]")).not.toBeNull();
    expect(host.querySelector(".ec-close")).not.toBeNull();
  });
});

describe("the word view folded to a remote while its word is up on a TV", () => {
  it("keeps the word's name, pager, clue and times; the rows, counts, tape and close fold away", () => {
    mount(fold());
    expect(host.querySelector(".ec-header .ec-label")?.textContent).toBe(
      "1 Across",
    );
    expect(host.querySelector(".ec-prev")).not.toBeNull();
    expect(host.querySelector(".ec-next")).not.toBeNull();
    expect(host.querySelector(".ec-rows")).toBeNull();
    expect(host.querySelector(".ec-counts")).toBeNull();
    expect(host.querySelector(".er-face[data-face=story]")).toBeNull();
    expect(host.querySelector(".ec-close")).toBeNull();
    const folded = host.querySelector("[data-part=word-fold]");
    // The title binds short words with no-break spaces.
    expect(
      folded?.querySelector(".er-cluetitle")?.textContent?.replace(/\s/g, " "),
    ).toBe(word.text);
    expect(folded?.querySelector(".ec-times")).not.toBeNull();
  });

  it("says nothing of who is showing it: the band's line above already does", () => {
    mount(fold());
    expect(
      host.querySelector("[data-part=word-fold]")?.textContent,
    ).not.toMatch(/showing/);
    expect(host.querySelector(".ec-fold")).toBeNull();
  });

  it("the bar is the transport alone: no reactions, no clue list", () => {
    mount(fold());
    expect(host.querySelector(".er-bar[data-fold]")).not.toBeNull();
    expect(host.querySelector(".er-play")).not.toBeNull();
    expect(host.querySelector(".er-clues")).toBeNull();
    expect(host.querySelector(".er-react")).toBeNull();
  });

  it("the pager sends the next or previous word up through the fold; the transport plays the room on", () => {
    const page = vi.fn();
    const play = vi.fn();
    mount(fold({ page, play }));
    act(() => (host.querySelector(".ec-next") as HTMLButtonElement).click());
    act(() => (host.querySelector(".ec-prev") as HTMLButtonElement).click());
    act(() => (host.querySelector(".er-play") as HTMLButtonElement).click());
    expect(page.mock.calls).toEqual([[1], [-1]]);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("this screen's own replay of the word folds away: the word rests whole", () => {
    const { engine } = mount(fold());
    expect(engine.getSnapshot().storyRunning).toBe(false);
    expect(engine.story?.replay).toMatchObject({
      kind: "rest",
      step: engine.story?.parts.count,
    });
  });

  it("taking the fold away brings Story back", () => {
    const { slot } = mount(fold());
    act(() => slot.set(null));
    expect(host.querySelector(".ec-rows")).not.toBeNull();
    expect(host.querySelector(".ec-close")).not.toBeNull();
  });
});
