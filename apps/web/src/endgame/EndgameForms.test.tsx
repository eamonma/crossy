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
import { spokenRows } from "./logTouch";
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
/** The markup of the log's rows. */
const logOf = (bay: string): string =>
  bay.slice(
    bay.indexOf("<div data-rows"),
    bay.lastIndexOf('<div class="eg-log-pad"'),
  );
const openingTag = (html: string): string =>
  html.slice(0, html.indexOf(">") + 1);
const unescape = (s: string): string =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
/** The names of the buttons in some markup, in document order. */
const buttonsOf = (html: string): string[] =>
  [...html.matchAll(/<button [^>]*aria-label="([^"]*)"/g)].map((m) =>
    unescape(m[1]!),
  );

/** The log's rows for the fixture, as the play builds them. */
function fixtureRows() {
  const names = new Map(fixture.members.map((m) => [m.userId, m.name]));
  const log = buildPlayLog(fixture.keystrokes);
  const picks = renderPicks(fixture.picks, (id) => names.get(id) ?? null);
  return logRows(
    log,
    fixture.keystrokes.rows,
    picks,
    indexWords(fixture.puzzle.acrossClues, fixture.puzzle.downClues),
  );
}

describe("the play: both routes answered", () => {
  const html = render({
    kind: "play",
    keystrokes: fixture.keystrokes,
    picks: fixture.picks,
  });
  const bay = bayOf(html);
  const rows = fixtureRows();

  it("draws the log's head, the log, and one row per word, pick and the end", () => {
    expect(bay).toContain(`aria-label="${Copy.endgame.play.start}"`);
    expect(bay).toContain(`aria-label="${Copy.endgame.step.previous}"`);
    expect(bay).toContain(`aria-label="${Copy.endgame.step.next}"`);
    expect(count(bay, 'data-kind="pick"')).toBe(7);
    expect(count(bay, 'data-kind="end"')).toBe(1);
    expect(count(bay, 'data-kind="word"')).toBe(fixture.keystrokes.rows.length);
  });

  it("ENDGAME-SURFACE section 3: the play keeps no hidden list of picks; the log is the way in", () => {
    expect(bay).not.toContain("<ol");
    expect(bay).not.toContain(`aria-label="${Copy.endgame.moments.name}"`);
  });

  it("ENDGAME-SURFACE section 3: every row of the log is reached, in order, one element each", () => {
    // Each row's markup, in order, and the controls a screen reader meets in it: the row's own
    // button first (a word row's first word, or the sentence or end row itself), then a word
    // row's further words.
    const log = logOf(bay);
    const rowsHtml = log.split(/(?=<(?:div|button) [^>]*data-row=")/).slice(1);
    expect(rowsHtml.length).toBe(rows.length);
    const spoken = spokenRows(rows);
    rowsHtml.forEach((html, i) => {
      const s = spoken[i]!;
      // Nothing in the log is hidden from a screen reader.
      expect(openingTag(html)).not.toContain("aria-hidden");
      const controls = buttonsOf(html);
      if (s.kind === "moment") {
        // A sentence row or the end row is itself a button: its time and its sentence.
        expect(html.startsWith("<button")).toBe(true);
        expect(controls).toEqual([s.label]);
      } else {
        // A word row is a button for its first word, named for all of its clues, then one
        // named control for each further word.
        expect(controls).toEqual([s.label, ...s.more.map((m) => m.label)]);
      }
    });
    // The rows are not tab stops: the log is one, and Down, Up and Enter move through it.
    expect(count(log, 'tabindex="-1"')).toBe(count(log, "<button"));
    expect(bay).toMatch(/class="eg-log" role="group"[^>]*tabindex="0"/);
  });

  it("ENDGAME-SURFACE section 3: a row of several words names them all, and each further word on its own", () => {
    const spoken = spokenRows(rows);
    // The last keystroke but one finished 54 Across and 50 Down together.
    const multi = rows.findIndex(
      (row) =>
        row.kind === "word" &&
        row.words.length === 2 &&
        row.words[0]!.clue.number === 54,
    );
    const s = spoken[multi]!;
    if (s.kind !== "word") throw new Error("not a word row");
    expect(s.label).toBe(
      Copy.endgame.log.openWord({
        label: Copy.common.list.series({
          first: Copy.solve.clueName({ number: 54, direction: "across" }),
          rest: Copy.solve.clueName({ number: 50, direction: "down" }),
        }),
      }),
    );
    expect(s.more.map((m) => m.label)).toEqual([
      Copy.endgame.log.openNamed({
        label: Copy.solve.clueName({ number: 50, direction: "down" }),
      }),
    ]);
    expect(bay).toContain(`aria-label="${s.label}"`);
    expect(bay).toContain(`aria-label="${s.more[0]!.label}"`);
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
