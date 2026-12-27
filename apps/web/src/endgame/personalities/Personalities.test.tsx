// The sentence as markup (design/post-game/PERSONALITIES.md): what stands before a press and after it,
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
    expect(out).toMatch(/<button[^>]*>Ivo<\/button>/);
  });
});

describe("everyone", () => {
  const out = html(mara!, { open: true, pressed: sena! });

  it("is one sentence, you first and then by first square, with nobody's count but the one pressed", () => {
    expect(text(out)).toContain(
      "You were a meddler in this puzzle. Sena was a metronome, Ivo was a homebody, and Dario was a late bloomer.",
    );
    expect(text(out)).toContain(
      "Sena Placed at least three squares in every tenth of the solve.",
    );
    expect(text(out)).not.toMatch(/\d/);
  });

  it("each part is a button in its person's colour that says whether it is pressed and what it does", () => {
    const parts = [...out.matchAll(/<span role="button"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(parts).toHaveLength(4);
    for (const part of parts) {
      expect(part).toContain('tabindex="0"');
      expect(part).toContain("--c:#");
      expect(part).toContain("aria-describedby");
    }
    expect(parts.map((p) => p.includes('aria-pressed="true"'))).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(out).toContain(Copy.personality.light);
  });

  it("the way back is the same button, under the words, and says what it leaves", () => {
    expect(out).toMatch(
      /<button[^>]*aria-expanded="true"[^>]*>Only you<\/button>/,
    );
    expect(out.indexOf("Only you")).toBeGreaterThan(out.indexOf("Dario"));
    expect(text(out)).not.toContain(Copy.personality.everyone);
  });

  it("the line about whoever is pressed is announced", () => {
    expect(out).toMatch(/<p[^>]*aria-live="polite"[^>]*>.*Sena/);
  });
});

it("someone who placed nothing reads everyone else's straight away, with no line of their own", () => {
  const out = html("a-watcher");
  expect(text(out)).toContain(
    "Mara was a meddler, Sena was a metronome, Ivo was a homebody, and Dario was a late bloomer.",
  );
  expect(text(out)).not.toContain("You were");
  expect(out).not.toContain("<button");
  expect(dario).toBeDefined();
});
