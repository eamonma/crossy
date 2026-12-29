// A finished game's command menu rows, pure: each stands exactly where its control does, is named
// for what that control will do, and calls that control's handler.
import { describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../domain/types";
import { boardCommands } from "../ui/boardCommands";
import { endgameCommands } from "./commandRows";
import type { EndgameCommandInput } from "./commandRows";
import { playOffer } from "./controls";

const clues: Clue[] = [
  { number: 1, direction: "across", cells: [0, 1], text: "Opposite of west" },
  { number: 14, direction: "down", cells: [2, 7], text: "Bread unit" },
];

const rows = (over: Partial<EndgameCommandInput> = {}) =>
  endgameCommands({
    heading: "Sunday",
    mac: true,
    clues,
    play: "play",
    folded: false,
    onClue: () => {},
    onPlay: () => {},
    onTitles: () => {},
    ...over,
  }).filter((c) => c.when !== false);
const byId = (id: string, over: Partial<EndgameCommandInput> = {}) =>
  rows(over).find((c) => c.id === id);

describe("a finished game's rows", () => {
  it("Go to clue is the solve's row, page and search, under ids of its own", () => {
    const onClue = vi.fn();
    const mine = byId("endgame.goToClue", { onClue })!;
    const solving = boardCommands({
      heading: "Sunday",
      across: [clues[0]!],
      down: [clues[1]!],
      solvers: [],
      boardShown: true,
      onClue: () => {},
      onPerson: () => {},
    })[0]!;
    expect(mine.label).toBe(solving.label);
    expect(mine.keywords).toEqual(solving.keywords);
    expect(mine.page!.placeholder).toBe(solving.page!.placeholder);
    expect(mine.page!.items.map((i) => [i.id, i.tag, i.label])).toEqual(
      solving.page!.items.map((i) => [i.id, i.tag, i.label]),
    );
    expect(mine.id).not.toBe(solving.id);
    expect(mine.page!.id).not.toBe(solving.page!.id);
    expect(mine.page!.filter!("down-14", "14d")).toBe(1);
    expect(mine.page!.filter!("across-1", "14d")).toBe(0);
    mine.page!.items[1]!.run();
    expect(onClue).toHaveBeenCalledWith(clues[1]);
  });

  it("the play row says what the play button says, for the solve and for an open word", () => {
    const label = (play: EndgameCommandInput["play"]) =>
      byId("endgame.play", { play })!.label;
    expect(label("play")).toBe(Copy.endgame.play.start);
    expect(label("pause")).toBe(Copy.endgame.play.pause);
    expect(label("resumeWord")).toBe(Copy.endgame.word.resumeReplay);
    expect(label("pauseWord")).toBe(Copy.endgame.word.pauseReplay);
  });

  it("with the word up on a TV it plays the room on, whatever this screen's replay does, and shows no key: Space does not do that", () => {
    const row = byId("endgame.play", { play: "pauseWord", folded: true })!;
    expect(row.label).toBe(Copy.endgame.play.start);
    expect(row.shortcut).toBeUndefined();
  });

  it("watching the titles again is there only with titles to watch", () => {
    const onTitles = vi.fn();
    const row = byId("endgame.titles", { onTitles })!;
    expect(row.label).toBe(Copy.command.game.titles);
    if (row.page === undefined) row.run();
    expect(onTitles).toHaveBeenCalledTimes(1);
    expect(byId("endgame.titles", { onTitles: null })).toBeUndefined();
  });
});

describe("what the play button offers", () => {
  it("is the word's replay while one is open, the solve otherwise", () => {
    const at = (
      storyKey: string | null,
      storyRunning: boolean,
      playing: boolean,
    ) => playOffer({ storyKey, storyRunning, playing });
    expect(at(null, false, false)).toBe("play");
    expect(at(null, false, true)).toBe("pause");
    expect(at("1across", true, false)).toBe("pauseWord");
    expect(at("1across", false, true)).toBe("resumeWord");
  });
});
