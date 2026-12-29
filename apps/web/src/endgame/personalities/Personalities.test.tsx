// The rows as markup (design/post-game/PERSONALITIES.md): what stands before a press and after it,
// for a person who placed squares and for one who placed none, and what a screen reader meets. The
// light on the board, the keys and the places are the e2e spec's (e2e/src/endgamePersonalities.spec.ts).
import { Copy } from "@crossy/copy/web";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fixturePersonalities } from "../../demo/personalitiesFixture";
import { endgameFixture } from "../../demo/endgameFixtures";
import { DEFAULT_RESOLVED_REACTION_SET } from "../../reactions/reactionSet";
import type { UseReactions } from "../../reactions/useReactions";
import { peopleOf } from "../people";
import { RoomContext } from "../roomBits";
import { Personalities } from "./Personalities";
import { sayPersonalities } from "./reader";
import { tell } from "./sentence";
import type { PersonalitiesView } from "./usePersonalities";

const room = endgameFixture("four");
const said = sayPersonalities(fixturePersonalities(room));
const [mara, ivo, sena, dario] = room.members.map((m) => m.userId);

function html(self: string | null, over: Partial<PersonalitiesView> = {}) {
  const view: PersonalitiesView = {
    ...tell(over.others ? over.others : said, self),
    tonight: false,
    open: false,
    pressed: null,
    toggle: () => {},
    press: () => {},
    point: () => {},
    ...over,
  };
  return renderToStaticMarkup(
    <RoomContext.Provider
      value={{
        reactions: {} as UseReactions,
        options: DEFAULT_RESOLVED_REACTION_SET.options,
        people: peopleOf(room.members, false),
      }}
    >
      <Personalities view={view} />
    </RoomContext.Provider>,
  );
}
const text = (markup: string): string =>
  markup.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

describe("before a press", () => {
  it("says yours and your counted line, and nobody else's", () => {
    const out = html(mara!);
    expect(text(out)).toContain("You were a meddler in this puzzle.");
    expect(text(out)).toContain("Finished 22 answers someone else started.");
    for (const name of ["Ivo", "Sena", "Dario"])
      expect(out).not.toContain(name);
    expect(out).toContain('aria-expanded="false"');
    expect(text(out)).toContain(Copy.personality.everyone);
  });

  it("says tonight when it was", () => {
    expect(text(html(mara!, { tonight: true }))).toContain(
      "You were a meddler tonight.",
    );
  });

  it("with one other person, the button is their name", () => {
    const two = said.filter((p) => p.userId === mara || p.userId === ivo);
    const out = html(mara!, {
      mine: two.find((p) => p.userId === mara)!,
      others: two.filter((p) => p.userId === ivo),
    });
    expect(out).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Ivo</);
  });
});

/** Each row's own markup, in order. */
const rowsOf = (markup: string): string[] =>
  [...markup.matchAll(/<button[^>]*class="ps-row"[^]*?<\/button>/g)].map(
    (m) => m[0],
  );

describe("everyone", () => {
  const out = html(mara!, { open: true, pressed: sena! });
  const rows = rowsOf(out);

  it("is a row each, you first and then by first square, a square of the board with an initial before each", () => {
    expect(rows.map((row) => text(row))).toEqual([
      "MYou were a meddler in this puzzle.",
      "SSena was a metronomePlaced at least three squares in every tenth of the solve.",
      "IIvo was a homebody",
      "DDario was a late bloomer",
    ]);
  });

  it("has one person's line on the page, whoever is pressed and until then yours", () => {
    expect(text(out)).not.toMatch(/\d/);
    const nobody = rowsOf(html(mara!, { open: true }));
    expect(nobody.map((row) => row.includes("ps-line"))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it("each row is a button in its person's colour that says whether it is pressed and what it does", () => {
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toContain("--c:#");
      expect(row).toContain("aria-describedby");
      // The initial is a picture of who: the words say the name.
      expect(row).toMatch(/class="ps-square" aria-hidden="true"/);
    }
    expect(rows.map((row) => row.includes('aria-pressed="true"'))).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(out).toContain(Copy.personality.light);
  });

  it("the way back is the same button, under the rows, and says what it leaves", () => {
    expect(out).toMatch(/<button[^>]*aria-expanded="true"[^>]*>Only you</);
    expect(out.indexOf("Only you")).toBeGreaterThan(out.indexOf("Dario"));
    expect(text(out)).not.toContain(Copy.personality.everyone);
  });

  it("the line about whoever is pressed is announced", () => {
    expect(out).toMatch(/<p[^>]*aria-live="polite"[^>]*>Placed at least/);
    expect(html(mara!, { open: true })).toMatch(
      /<p[^>]*aria-live="polite"[^>]*><\/p>/,
    );
  });
});

it("someone who placed nothing reads everyone else's straight away, with no line until they press", () => {
  const out = html("a-watcher");
  expect(rowsOf(out).map((row) => text(row).slice(1, 5))).toEqual([
    "Mara",
    "Sena",
    "Ivo ",
    "Dari",
  ]);
  expect(text(out)).not.toContain("You were");
  expect(out).not.toContain("ps-line");
  expect(out).not.toContain("aria-expanded");
  expect(dario).toBeDefined();
});
