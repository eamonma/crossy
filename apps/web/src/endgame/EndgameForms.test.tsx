// Which form the endgame takes for what the device holds (ENDGAME.md section 3), and what a
// screen reader meets in each (ENDGAME-SURFACE.md section 3), as rendered markup. Motion and
// pointer behaviour are checked in a browser; these hold the structure that does not move.
import { renderToStaticMarkup } from "react-dom/server";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { Endgame } from "./Endgame";
import { momentsOf } from "./EndgameMoments";
import { indexWords, logRows } from "./logRows";
import { buildPlayLog } from "./playLog";
import { renderPicks } from "./sentences";
import type { EndgameData } from "./wire";

const fixture = endgameFixture("seven");

function render(data: EndgameData): string {
  return renderToStaticMarkup(
    <Endgame
      data={data}
      puzzle={fixture.puzzle}
      members={fixture.members}
      letters={fixture.letters}
    />,
  );
}

const count = (html: string, needle: string): number =>
  html.split(needle).length - 1;
/** The markup of the bay, the space beside the board. */
const bayOf = (html: string): string =>
  html.slice(html.indexOf('<section class="eg-bay"'));

describe("the play: both routes answered", () => {
  const html = render({
    kind: "play",
    keystrokes: fixture.keystrokes,
    picks: fixture.picks,
  });
  const bay = bayOf(html);

  it("draws the log's head, the log, and one row per word, pick and the end", () => {
    expect(bay).toContain(`aria-label="${Copy.endgame.play.start}"`);
    expect(bay).toContain(`aria-label="${Copy.endgame.step.previous}"`);
    expect(bay).toContain(`aria-label="${Copy.endgame.step.next}"`);
    expect(count(bay, 'data-kind="pick"')).toBe(7);
    expect(count(bay, 'data-kind="end"')).toBe(1);
    expect(count(bay, 'data-kind="word"')).toBe(fixture.keystrokes.rows.length);
  });

  it("after the board, the first thing in the bay is the picks as a list in time order", () => {
    const list = bay.indexOf(`<ol class="sr-only"`);
    expect(list).toBeGreaterThan(-1);
    // Before any control of the play.
    expect(list).toBeLessThan(bay.indexOf("eg-head"));
    const items = bay.slice(list, bay.indexOf("</ol>"));
    expect(count(items, "<li>")).toBe(8);
    expect(items).toContain(Copy.endgame.log.finished);
    // Each item reads its time, then its sentence.
    expect(items).toMatch(/0:00<\/span> <span class="eg-caption">/);
    // It is for assistive technology: out of the tab order, since a sighted keyboard has the
    // step buttons and the arrow keys.
    expect(count(items, 'tabindex="-1"')).toBe(8);
  });

  it("the board is an image whose label reads the moment", () => {
    const board = html.slice(html.indexOf("<svg"), html.indexOf("</svg>"));
    expect(board).toContain('role="img"');
    expect(board).toContain("ph-no-capture");
  });

  it("a word in a word row is a button named for its clue, and names nobody", () => {
    const label = Copy.endgame.log.openWord({
      label: Copy.solve.clueName({ number: 39, direction: "across" }),
    });
    expect(bay).toContain(`aria-label="${label}"`);
    for (const member of fixture.members)
      expect(label).not.toContain(member.name);
    // The chips, which carry colour, are hidden from speech.
    expect(bay).toMatch(/class="eg-chips ph-no-capture" aria-hidden="true"/);
  });

  it("the log's pick rows are hidden from speech, which has the list instead", () => {
    expect(
      count(bay, 'data-kind="pick" class="eg-row" aria-hidden="true"'),
    ).toBe(7);
  });

  it("has a polite live region for steps, empty until one is taken", () => {
    expect(bay).toContain('<div class="sr-only" aria-live="polite"></div>');
  });
});

describe("the reduced states", () => {
  it("a person without the keystrokes gets the list on the finished board, with no play", () => {
    const html = render({ kind: "list", picks: fixture.picks });
    const bay = bayOf(html);
    expect(bay).toContain(`<ol class="eg-moments"`);
    expect(count(bay, 'class="eg-moment"')).toBe(8);
    expect(bay).not.toContain("eg-head");
    expect(bay).not.toContain("eg-log");
    expect(bay).not.toContain("eg-steps");
    // The finished board is the game view's letters and nothing else: no owner tint, because
    // who placed what travels only with the keystrokes (INV-6).
    const board = html.slice(html.indexOf("<svg"), html.indexOf("</svg>"));
    expect(count(board, "data-letter")).toBe(fixture.letters.size);
    expect(board).not.toMatch(/data-wash="\d+"[^>]*fill=/);
  });

  it("neither route answered: the finished board, an empty bay, no control and no notice", () => {
    const html = render({ kind: "rest" });
    expect(bayOf(html)).toBe('<section class="eg-bay"></section></div>');
    expect(html).toContain("<svg");
  });

  it("while the answers are on their way it is the same quiet board", () => {
    expect(render({ kind: "loading" })).toBe(render({ kind: "rest" }));
  });

  it("the play with no pick this build can say still has every word row and the end", () => {
    const html = render({
      kind: "play",
      keystrokes: fixture.keystrokes,
      picks: [],
    });
    expect(count(html, 'data-kind="pick"')).toBe(0);
    expect(count(html, 'data-kind="word"')).toBe(
      fixture.keystrokes.rows.length,
    );
    expect(count(html, 'data-kind="end"')).toBe(1);
  });
});

describe("the moments of a log", () => {
  it("are its picks in order, then the finished board", () => {
    const names = new Map(fixture.members.map((m) => [m.userId, m.name]));
    const log = buildPlayLog(fixture.keystrokes);
    const picks = renderPicks(fixture.picks, (id) => names.get(id) ?? null);
    const rows = logRows(
      log,
      fixture.keystrokes.rows,
      picks,
      indexWords(fixture.puzzle.acrossClues, fixture.puzzle.downClues),
    );
    const moments = momentsOf(rows);
    expect(moments.map((m) => m.pick)).toEqual([...picks, null]);
    expect(moments[moments.length - 1]?.row).toBe(rows.length - 1);
    for (let i = 1; i < moments.length; i++)
      expect(moments[i]!.seconds).toBeGreaterThanOrEqual(
        moments[i - 1]!.seconds,
      );
  });
});
