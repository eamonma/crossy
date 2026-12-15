// A pick this build cannot say (vectors/endgame/log-rows.json): it keeps its row in the play and
// plays as a moment with its squares lit and no sentence. No caption text, no placeholder copy,
// and no kind read to guess the words. The list form, which has no play, still leaves it out.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { indexWords, logRows } from "./logRows";
import { spokenRows } from "./logTouch";
import { peopleOf } from "./people";
import { buildPlayLog } from "./playLog";
import { RoomContext } from "./roomBits";
import {
  isSaid,
  playPicks,
  renderPick,
  renderPicks,
  unsaid,
} from "./sentences";
import type { RenderedPick } from "./sentences";
import { Said } from "./textParts";
import type { WirePick, WireSentence } from "./wire";

const nameOf = (id: string): string | null =>
  ({ u1: "Ada", u2: "Bo" })[id] ?? null;

const GAP: WireSentence = {
  key: "silence.gap",
  args: { span: { duration: 94 } },
};
const pick = (
  slot: string,
  atSeconds: number,
  sentences: WireSentence[],
): WirePick => ({
  slot,
  kind: slot,
  atSeconds,
  playFromSeconds: atSeconds,
  cells: [1, 2],
  sentences,
});

const SAID = pick("stall", 4, [GAP]);
const UNKNOWN_KEY = pick("aside", 2.5, [
  { key: "cameo.lookedOn", args: { user: { user: "u2" } } },
]);
const NONE = pick("run", 2, []);
// One sentence this build knows, one it does not: the pick is unsaid whole, never half said.
const HALF = pick("holdout", 6, [
  GAP,
  { key: "wrongLetter.someday", args: {} },
]);
const ODD_VALUE = pick("clash", 7, [
  { key: "silence.gap", args: { span: { fortnight: 1 } } },
]);
const UNSAYABLE = [UNKNOWN_KEY, NONE, HALF, ODD_VALUE];

const people = peopleOf(
  [
    { userId: "u1", name: "Ada", color: "#c33" },
    { userId: "u2", name: "Bo", color: "#33c" },
  ],
  false,
);
const markup = (p: RenderedPick) =>
  renderToStaticMarkup(
    <RoomContext.Provider
      value={{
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
        options: [],
        people,
      }}
    >
      <Said pick={p} />
    </RoomContext.Provider>,
  );

describe("playPicks: every pick the server sent, said or not", () => {
  it("keeps every pick in the order sent, the ones it can say rendered as renderPick renders them", () => {
    const sent = [UNKNOWN_KEY, SAID, NONE, HALF, ODD_VALUE];
    const play = playPicks(sent, nameOf);
    expect(play.map((p) => p.pick)).toEqual(sent);
    expect(play[1]).toEqual(renderPick(SAID, nameOf));
    expect(isSaid(play[1]!)).toBe(true);
  });

  it("a pick it cannot say keeps its moment and squares, with no words, no clues and no placeholder", () => {
    for (const wire of UNSAYABLE) {
      const [p] = playPicks([wire], nameOf);
      expect(p, wire.slot).toEqual(unsaid(wire));
      expect(p!.pick.atSeconds, wire.slot).toBe(wire.atSeconds);
      expect(p!.pick.cells, wire.slot).toEqual([1, 2]);
      expect(p!.text, wire.slot).toBe("");
      expect(p!.parts, wire.slot).toEqual([]);
      expect(p!.clues, wire.slot).toEqual([]);
      expect(isSaid(p!), wire.slot).toBe(false);
    }
  });

  it("the list, which has no play and no index, still shows only what it can say", () => {
    expect(
      renderPicks([...UNSAYABLE, SAID], nameOf).map((p) => p.pick),
    ).toEqual([SAID]);
  });
});

describe("an unsaid pick draws no sentence", () => {
  it("its row and caption set nothing, though one of its sentences is known", () => {
    for (const wire of UNSAYABLE)
      expect(markup(unsaid(wire)), wire.slot).toBe("");
    expect(markup(renderPick(SAID, nameOf)!)).toContain("pw-headline");
  });

  it("a screen reader hears its time, and no sentence it does not have", () => {
    const keystrokes = {
      durationSeconds: 8,
      events: [
        {
          cell: 0,
          userId: "u1",
          value: "A",
          atSeconds: 0,
          correct: true,
          first: true,
        },
      ],
      rows: [],
    };
    const log = buildPlayLog(keystrokes);
    const rows = logRows(
      log,
      [],
      playPicks([UNKNOWN_KEY], nameOf),
      indexWords([], []),
    );
    expect(rows.map((r) => r.kind)).toEqual(["pick", "end"]);
    expect(spokenRows(rows)[0]).toEqual({
      kind: "moment",
      row: 0,
      label: "0:02",
    });
  });
});
