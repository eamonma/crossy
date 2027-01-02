// A quiet page while a TV plays the room (ENDGAME-SURFACE.md 2.8, "The TV stages, the phones
// glance"): the page keeps the board, the one-line strip and the bar; the log steps away, and a
// desktop's caption room gives way to the strip, since the TV tells the moment big. As rendered
// markup.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import { EndgameRoom } from "./EndgameRoom";
import { identityColor } from "../ui/identityRoster";
import { UNKNOWN_COLOR, peopleOf } from "./people";
import { EndgamePlayer } from "./player";
import { EngineContext } from "./playerContext";
import { buildPlayLog } from "./playLog";
import { QuietContext, createQuietSlot } from "./pageQuiet";
import { RoomContext } from "./roomBits";
import { WordActionContext, createWordActionSlot } from "./wordAction";

const fixture = endgameFixture("seven");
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

function render(quiet: boolean, plain = false): string {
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
  const slot = createQuietSlot();
  slot.set(quiet);
  return renderToStaticMarkup(
    <RoomContext.Provider
      value={{
        reactions,
        options: DEFAULT_RESOLVED_REACTION_SET.options,
        people: peopleOf(members, false),
      }}
    >
      <EngineContext.Provider value={engine}>
        <WordActionContext.Provider value={createWordActionSlot()}>
          <QuietContext.Provider value={slot}>
            <EndgameRoom
              form="play"
              puzzle={fixture.puzzle}
              letters={fixture.letters}
              picks={null}
              solve={undefined}
              cursor={null}
              initialClue={undefined}
              plain={plain}
            />
          </QuietContext.Provider>
        </WordActionContext.Provider>
      </EngineContext.Provider>
    </RoomContext.Provider>,
  );
}

describe("a quiet page while a TV plays the room", () => {
  it("not quiet: the log and, on a desktop, the caption room", () => {
    const html = render(false);
    expect(html).not.toMatch(
      /class="ec-page ec-paper outline-none"[^>]*data-quiet=""/,
    );
    expect(html).toContain("ec-slot ec-captions");
    expect(html).toContain("ec-rows");
  });

  it("quiet: the board, the one-line strip and the bar; the log steps away", () => {
    const html = render(true);
    // The log stays mounted, so nothing is measured again, and steps away.
    expect(html).toMatch(
      /class="ec-page ec-paper outline-none"[^>]*data-quiet=""/,
    );
    // The moment is one line, even on a desktop: the TV tells it big.
    expect(html).not.toContain("ec-slot ec-captions");
    expect(html).toContain('class="ec-strip"');
    // The controls stay.
    expect(html).toContain("ec-foot");
    expect(html).toContain("eg-board");
  });
});

describe("the quiet phone hides the colours until its reveal is over (ENDGAME.md ruling 50)", () => {
  it("marks the room plain, so the board's washes, rings and traces stand down", () => {
    expect(render(true, true)).toMatch(
      /<div[^>]*data-testid="endgame"[^>]*data-plain=""/,
    );
  });

  it("is not plain otherwise: the board wears everyone's colours", () => {
    expect(render(true, false)).not.toContain("data-plain");
  });
});

describe("the quiet phone keeps its log plain until its reveal is over (ENDGAME.md ruling 52)", () => {
  // Every colour a person wears in this room, as the page would draw it.
  const colours = members.map((m) => identityColor(m.color, false));

  it("draws the log's squares and every dot by a name in the neutral, so no row says who", () => {
    const html = render(false, true);
    expect(html).toContain("ec-rows");
    expect(html).toContain('class="pw-sq-wash"');
    for (const c of colours) expect(html).not.toContain(c);
    expect(html).toContain(`--c:${UNKNOWN_COLOR}`);
    expect(html).toContain(`background:${UNKNOWN_COLOR}`);
  });

  it("keeps the names: they are the log's words, never a colour", () => {
    const name = members.find((m) =>
      render(false, false).includes(m.name),
    )?.name;
    expect(name).toBeDefined();
    expect(render(false, true)).toContain(name);
  });

  it("wears everyone's colours when the page is not plain", () => {
    const html = render(false, false);
    expect(colours.some((c) => html.includes(c))).toBe(true);
  });
});
