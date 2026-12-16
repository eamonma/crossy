// One moment at a time (ENDGAME-SURFACE.md 2.8): on a desktop a caption has the whole caption
// room, at the room's one type size (captionFit.ts `captionStep`), chosen from its height and
// never from the caption. On a phone a moment is one line in the strip under the board, its
// first sentence alone, so the log's row never says the same words beside it. As rendered markup.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { captionStep } from "./captionFit";
import { CaptionRoom, Strip } from "./EndgameColumn";
import { peopleOf } from "./people";
import { RoomContext } from "./roomBits";
import { renderPicks } from "./sentences";

const fixture = endgameFixture("seven");
const people = peopleOf(
  fixture.members.map(({ userId, name, color }) => ({ userId, name, color })),
  false,
);
const said = renderPicks(fixture.picks, (id) => people.nameOf(id));

function within(node: React.ReactNode): string {
  return renderToStaticMarkup(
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
      {node}
    </RoomContext.Provider>,
  );
}

const steps = (html: string): string[] =>
  [...html.matchAll(/--cap-step:\s*([\d.]+)/g)].map((m) => m[1]!);

describe("a desktop's caption", () => {
  it("has the whole room, at the room's one size, whatever its length", () => {
    for (const pick of said)
      for (const room of [50, 84, 120, 200, 291]) {
        const html = within(
          <CaptionRoom pick={pick} room={room} register={() => {}} />,
        );
        expect(steps(html)).toEqual([String(captionStep(room, true))]);
        expect(html).toContain(`top:0px;height:${room}px`);
      }
  });
});

describe("a phone's strip", () => {
  it("says a moment's first sentence alone, never its deck", () => {
    const pick = said.find((p) => p.pick.sentences.length > 1)!;
    const html = within(<Strip pick={pick} register={() => {}} />);
    expect(html).toContain("pw-headline");
    expect(html).not.toContain("pw-deck");
    expect(html).toContain('data-part="strip"');
  });
});
