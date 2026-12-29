// @vitest-environment happy-dom
// The finished room's menu rows against the endgame's own slots: the word's remote (wordFold.ts),
// the titles at rest, and the clue list open over the word already in Story.
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import {
  CommandMenuProvider,
  useCommandRegistry,
} from "../commands/CommandMenuProvider";
import type { CommandRegistry } from "../commands/registry";
import { endgameFixture } from "../demo/endgameFixtures";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import { CluePage } from "./CluePage";
import { EndgameCommands } from "./EndgameCommands";
import { peopleOf } from "./people";
import { EndgamePlayer } from "./player";
import { EngineContext } from "./playerContext";
import { buildPlayLog } from "./playLog";
import { RoomContext } from "./roomBits";
import type { RoomBits } from "./roomBits";
import { RestingTitlesContext } from "./titles/TitlesSection";
import { WordFoldContext, createWordFoldSlot } from "./wordFold";
import type { WordFoldSlot } from "./wordFold";

const fixture = endgameFixture("four");
const { puzzle } = fixture;
const clue = puzzle.acrossClues[0]!;

const bits: RoomBits = {
  reactions: {
    entries: [],
    hudOpen: false,
    hudCell: null,
    send: () => {},
    sendFromHud: () => {},
    closeHud: () => {},
    handleKeyDown: () => false,
    handleKeyUp: () => {},
  },
  options: DEFAULT_RESOLVED_REACTION_SET.options,
  people: peopleOf(fixture.members, false),
};

let host: HTMLDivElement;
let root: Root;
let registry: CommandRegistry;
let engine: EndgamePlayer;
let slot: WordFoldSlot;

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  slot = createWordFoldSlot();
  engine = new EndgamePlayer(
    {
      puzzle,
      members: fixture.members,
      log: buildPlayLog(fixture.keystrokes),
      finished: fixture.keystrokes.rows,
      picks: fixture.picks,
      words: [...puzzle.acrossClues, ...puzzle.downClues],
    },
    false,
    () => {},
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Registry() {
  registry = useCommandRegistry()!;
  return null;
}

function mount({
  play = () => {},
  onClose,
}: { play?: () => void; onClose?: () => void } = {}) {
  act(() =>
    root.render(
      <CommandMenuProvider>
        <Registry />
        <EngineContext.Provider value={engine}>
          <WordFoldContext.Provider value={slot}>
            <RestingTitlesContext.Provider
              value={{ credits: [], play, playOne: () => {} }}
            >
              <EndgameCommands heading="Sunday" titlesPlaying={false} />
              {onClose !== undefined && (
                <RoomContext.Provider value={bits}>
                  <CluePage open onClose={onClose} opener={createRef()} />
                </RoomContext.Provider>
              )}
            </RestingTitlesContext.Provider>
          </WordFoldContext.Provider>
        </EngineContext.Provider>
      </CommandMenuProvider>,
    ),
  );
}
const labels = () => registry.snapshot().map((c) => c.label);
const run = (id: string) =>
  act(() => registry.snapshot().find((c) => c.id === id)!.run!());

describe("the rows and the endgame's slots", () => {
  it("the titles' row does what the clue list's Play again does", () => {
    const play = vi.fn();
    mount({ play });
    run("endgame.titles");
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("while the open word is up on a TV, the play row is the remote's: it plays the room on", () => {
    const play = vi.fn();
    const toggle = vi.spyOn(engine, "toggle");
    engine.openWord(clue);
    slot.set({ page: () => {}, play });
    mount();
    expect(labels()).toEqual([
      Copy.command.game.goToClue,
      Copy.endgame.play.start,
    ]);
    run("endgame.play");
    expect(play).toHaveBeenCalledTimes(1);
    expect(toggle).not.toHaveBeenCalled();
  });

  it("Go to clue closes the clue list, for the word already open in Story too", () => {
    engine.openWord(clue);
    const onClose = vi.fn();
    mount({ onClose });
    expect(onClose).not.toHaveBeenCalled();
    act(() =>
      registry
        .snapshot()
        .find((c) => c.id === "endgame.goToClue")!
        .page!.items[0]!.run(),
    );
    expect(engine.story?.parts.word).toEqual(clue);
    expect(onClose).toHaveBeenCalled();
  });
});
