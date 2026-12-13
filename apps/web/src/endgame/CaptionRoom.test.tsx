// Two captions at once share one type size (ENDGAME-WEB-ROOM-PROTO.md, "Ruled since"): the size
// is the caption room's, chosen once from its height (collision.ts `captionStep`), never one
// caption's own. Two halves at two sizes read as a mistake. As rendered markup.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { captionStep, slot } from "./collision";
import { CaptionRoom } from "./EndgameColumn";
import { peopleOf } from "./people";
import { RoomContext } from "./roomBits";
import { renderPicks } from "./sentences";

const fixture = endgameFixture("seven");
const people = peopleOf(
  fixture.members.map(({ userId, name, color }) => ({ userId, name, color })),
  false,
);
const said = renderPicks(fixture.picks, (id) => people.nameOf(id));

function render(room: number, desktop: boolean, a: number, b: number) {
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
      <CaptionRoom
        room={room}
        together={2}
        desktop={desktop}
        items={[
          { index: 0, slot: 0, pick: said[a]! },
          { index: 1, slot: 1, pick: said[b]! },
        ]}
        register={() => {}}
      />
    </RoomContext.Provider>,
  );
}

const steps = (html: string): string[] =>
  [...html.matchAll(/--cap-step:\s*([\d.]+)/g)].map((m) => m[1]!);

describe("two captions at once", () => {
  it("render at one size, the room's, whatever their lengths, on a phone and a desktop", () => {
    expect(said.length).toBeGreaterThanOrEqual(3);
    // The shortest caption beside the longest, both ways round: the pair most likely to part.
    const byLength = said
      .map((s, i) => [s.text.length, i] as const)
      .sort((x, y) => x[0] - y[0]);
    const short = byLength[0]![1];
    const long = byLength[byLength.length - 1]![1];
    for (const desktop of [false, true])
      for (const room of [50, 60, 84, 120, 200, 291])
        for (const [a, b] of [
          [short, long],
          [long, short],
        ] as const) {
          const set = steps(render(room, desktop, a, b));
          expect(set).toHaveLength(2);
          expect(set[0]).toBe(set[1]);
          const half = slot(0, room, 2).height;
          expect(Number(set[0])).toBe(captionStep(half, desktop));
        }
  });

  it("each in its own half", () => {
    const html = render(60, false, 0, 1);
    expect(html).toContain("top:0px;height:25px");
    expect(html).toContain("top:35px;height:25px");
  });
});
