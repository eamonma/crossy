// Which form the endgame takes for what the device holds (ENDGAME.md section 3), in the solving
// room's own frame (ENDGAME-WEB-ROOM-PROTO.md, "No jump at completion"), and what a screen reader
// meets in each (ENDGAME-SURFACE.md section 3), as rendered markup. Motion and pointer behaviour
// are pure modules' tests and the e2e spec's; these hold the structure that does not move.
import { renderToStaticMarkup } from "react-dom/server";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { fixturePersonalities } from "../demo/personalitiesFixture";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import { joinSeries } from "../ui/listJoin";
import { Endgame } from "./Endgame";
import { wordKey } from "./logRows";
import { buildPlayLog } from "./playLog";
import { toldRows } from "./told";
import type { EndgameData } from "./wire";

const fixture = endgameFixture("seven");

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

function render(data: EndgameData): string {
  return renderToStaticMarkup(
    <Endgame
      data={data}
      puzzle={fixture.puzzle}
      members={fixture.members}
      letters={fixture.letters}
      reactions={reactions}
      reactionSet={DEFAULT_RESOLVED_REACTION_SET}
      clue={fixture.puzzle.acrossClues[0]}
      cursor={null}
    />,
  );
}

const count = (html: string, needle: string): number =>
  html.split(needle).length - 1;
/** The markup of the board's own drawing. */
const boardOf = (html: string): string => {
  const at = html.indexOf("eg-board");
  return html.slice(at, html.indexOf("</svg>", at));
};
/** The markup of the column, the clue rail's cell. */
const columnOf = (html: string): string =>
  html.slice(html.indexOf('class="er-column"'));

const words = [...fixture.puzzle.acrossClues, ...fixture.puzzle.downClues];
const told = toldRows(
  buildPlayLog(fixture.keystrokes),
  fixture.keystrokes.rows,
  fixture.picks,
  words,
  (id) => fixture.members.find((m) => m.userId === id)?.name ?? null,
);

describe("the play: both routes answered", () => {
  const html = render({
    kind: "play",
    keystrokes: fixture.keystrokes,
    picks: fixture.picks,
  });
  const column = columnOf(html);

  it("keeps the solving room's frame: the band, the board's stage and fit box, the tray's row", () => {
    expect(html).toContain('data-testid="endgame"');
    expect(html).toContain('data-form="play"');
    expect(html).toContain("board-stage");
    expect(html).toContain("board-fit board-scroll");
    expect(html).toContain("er-trayslot");
    // The band names the clue the solve ended on.
    const first = fixture.puzzle.acrossClues[0]!;
    expect(html).toContain(
      Copy.solve.clueTag({ number: first.number, direction: first.direction }),
    );
    expect(html).not.toContain(Copy.solve.noWord);
  });

  it("the demo's opening is one sentence, one row, lighting the square of the first keystroke", () => {
    const opening = fixture.picks.find((p) => p.slot === "opening");
    expect(opening?.sentences.map((s) => s.key)).toEqual(["opening.square"]);
    const first = fixture.keystrokes.events[0];
    expect(opening?.cells).toEqual([first?.cell]);
    expect(opening?.atSeconds).toBe(first?.atSeconds);
  });

  it("draws one row per told row: every word, every pick, and the end", () => {
    const of = (kind: string) => told.filter((r) => r.kind === kind).length;
    expect(count(column, 'data-kind="word"')).toBe(of("word"));
    expect(count(column, 'data-kind="pick"')).toBe(of("pick"));
    expect(count(column, 'data-kind="end"')).toBe(1);
  });

  it("the foot is one bar: react, then speed, previous, play and next", () => {
    const foot = column.slice(column.indexOf("ec-foot"));
    const at = (label: string) => foot.indexOf(`aria-label="${label}"`);
    expect(at(Copy.room.reactions.tray)).toBeGreaterThan(-1);
    expect(at(Copy.endgame.step.previous)).toBeGreaterThan(
      at(Copy.room.reactions.tray),
    );
    expect(at(Copy.endgame.play.start)).toBeGreaterThan(
      at(Copy.endgame.step.previous),
    );
    expect(at(Copy.endgame.step.next)).toBeGreaterThan(
      at(Copy.endgame.play.start),
    );
  });

  it("a screen reader reaches the log as one group, every row in order (section 3)", () => {
    expect(column).toContain(
      `role="group" aria-label="${Copy.endgame.log.name}"`,
    );
    // No separate list of moments ahead of it: the log does that job.
    expect(column).not.toContain(`aria-label="${Copy.endgame.moments.name}"`);
  });

  it("the log's name is spoken and never set in type: no band over Paper's rows (copy: Not visible)", () => {
    expect(count(column, Copy.endgame.log.name)).toBe(1);
    expect(column).not.toContain(`>${Copy.endgame.log.name}<`);
    // Story's pager and × have a header; Paper has none, so its rows start at the column's top.
    expect(column).not.toContain("ec-header");
    expect(column).not.toContain("ec-label");
  });

  it("a word row speaks every clue in it and opens the first; a further word is its own button", () => {
    const row = told.find((r) => r.kind === "word" && r.words.length > 1);
    if (row?.kind !== "word") throw new Error("the fixture has a two-word row");
    const names = row.words.map((w) => Copy.solve.clueName(w.clue));
    expect(column).toContain(
      `aria-label="${Copy.endgame.log.openWord({ label: joinSeries(names) })}"`,
    );
    expect(column).toContain(
      `aria-label="${Copy.endgame.log.openNamed({ label: names[1]! })}"`,
    );
    for (const member of fixture.members)
      expect(names.join(" ")).not.toContain(member.name);
  });

  it("a sentence row reads its time and its sentence; the end row reads the finished board", () => {
    expect(column).toMatch(
      new RegExp(
        `data-kind="end"[^>]*aria-label="[0-9:]+ ${Copy.endgame.log.finished}"`,
      ),
    );
  });

  it("no row is a tab stop: the log moves with Down, Up and Enter", () => {
    const rows = column.slice(
      column.indexOf('role="group"'),
      column.indexOf("ec-foot"),
    );
    expect(count(rows, "<button")).toBe(count(rows, 'tabindex="-1"'));
  });

  it("the board takes focus for the keyboard, under the room's name for a finished board", () => {
    expect(html).toContain(
      `tabindex="0" aria-label="${Copy.completion.grid.focus}"`,
    );
  });
});

describe("the reduced states", () => {
  it("a person without the keystrokes gets the picks as a list on the finished board, with no play", () => {
    const html = render({ kind: "list", picks: fixture.picks });
    const column = columnOf(html);
    expect(html).toContain('data-form="list"');
    expect(column).toContain(`aria-label="${Copy.endgame.moments.name}"`);
    expect(count(column, 'class="ec-row ec-moment"')).toBe(
      fixture.picks.length + 1,
    );
    expect(column).not.toContain(`aria-label="${Copy.endgame.play.start}"`);
    expect(column).not.toContain(Copy.endgame.log.name);
    // The finished board is the game view's letters and nothing else: no owner tint, because
    // who placed what travels only with the keystrokes (INV-6).
    const board = boardOf(html);
    expect(count(board, "data-letter")).toBe(fixture.letters.size);
    expect(board).not.toMatch(/data-wash="\d+"[^>]*fill=/);
  });

  it("neither route answered: the finished board, an empty column, no control and no notice", () => {
    const html = render({ kind: "rest" });
    expect(html).toContain('data-form="rest"');
    expect(columnOf(html)).not.toContain("<button");
    expect(columnOf(html)).not.toContain(Copy.endgame.log.name);
    expect(boardOf(html)).toContain("data-letter");
  });

  it("while the answers are on their way the column holds nothing visible: the log, named and busy", () => {
    const html = render({ kind: "loading" });
    const column = columnOf(html);
    expect(column).toContain(`aria-label="${Copy.endgame.log.name}"`);
    expect(column).toContain('aria-busy="true"');
    expect(column).not.toContain(`>${Copy.endgame.log.name}<`);
    expect(column).not.toContain("ec-header");
    expect(column).not.toContain("<button");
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

describe("a word row names its words by clue", () => {
  it("keys every word button by its clue, for the whole-row tap", () => {
    const html = render({
      kind: "play",
      keystrokes: fixture.keystrokes,
      picks: fixture.picks,
    });
    const first = told.find((r) => r.kind === "word");
    if (first?.kind !== "word") throw new Error("no word row");
    expect(html).toContain(`data-word="${wordKey(first.words[0]!.clue)}"`);
  });
});

it("nothing of what everyone was like is on the page before its ceremony is known to be over", () => {
  // The first render of a room: whether titles will play is not decided yet (titles/TitlesReveal.tsx).
  const personalities = fixturePersonalities(fixture);
  for (const data of [
    {
      kind: "play",
      keystrokes: fixture.keystrokes,
      picks: fixture.picks,
      personalities,
    },
    { kind: "list", picks: fixture.picks, personalities },
  ] as const)
    expect(render(data)).not.toContain('data-part="personalities"');
});
