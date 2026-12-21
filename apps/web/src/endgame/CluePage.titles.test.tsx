// Watching the titles again (ENDGAME.md 5.9): once the reveal is over on this device, a finished
// room's clue list opens on its titles, each its name, its line and who, the room's moment naming
// nobody, under a heading that holds the one control to play them again from the top. A room with
// no titles shows neither. As rendered markup.
import { renderToStaticMarkup } from "react-dom/server";
import { createRef } from "react";
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { endgameFixture } from "../demo/endgameFixtures";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import { CluePage } from "./CluePage";
import { peopleOf } from "./people";
import { EndgamePlayer } from "./player";
import { EngineContext } from "./playerContext";
import { buildPlayLog } from "./playLog";
import { RoomContext } from "./roomBits";
import { restingCredits } from "./titles/credits";
import { RestingTitlesContext } from "./titles/TitlesSection";
import type { RestingTitles } from "./titles/TitlesSection";
import { DAILY, colorOf, nameOf } from "./titles/fixture.test-util";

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

function render(titles: RestingTitles | null): string {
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
  return renderToStaticMarkup(
    <RoomContext.Provider
      value={{
        reactions,
        options: DEFAULT_RESOLVED_REACTION_SET.options,
        people: peopleOf(members, false),
      }}
    >
      <EngineContext.Provider value={engine}>
        <RestingTitlesContext.Provider value={titles}>
          <CluePage open onClose={() => {}} opener={createRef()} />
        </RestingTitlesContext.Provider>
      </EngineContext.Provider>
    </RoomContext.Provider>,
  );
}

describe("the titles at rest, at the head of the clue list", () => {
  const credits = restingCredits(DAILY, false, nameOf, colorOf)!;
  const html = render({ credits, play: () => {}, playOne: () => {} });

  it("heads the list with the titles and the one control to play them again", () => {
    expect(html).toContain(Copy.endgame.reveal.list.title);
    expect(html.match(/data-again=""/g)).toHaveLength(1);
    expect(html).toContain(Copy.endgame.reveal.again);
    // Before Across.
    expect(html.indexOf("ec-titles")).toBeLessThan(
      html.indexOf('data-section="across"'),
    );
  });

  it("reads each title in the order it played, its name, line and who", () => {
    let from = 0;
    for (const t of DAILY) {
      const at = html.indexOf(t.name, from);
      expect(at).toBeGreaterThan(from);
      from = at;
    }
    expect(html).toContain(
      "For taking turns on 37 Down, back and forth four times.",
    );
    expect(html).toContain(">Bo<");
    expect(html).toContain("colour-of-bo");
  });

  it("shows no section and no control for a room with no titles, or while the reveal plays", () => {
    const none = render(null);
    expect(none).not.toContain("ec-titles");
    expect(none).not.toContain("data-again");
  });
});
