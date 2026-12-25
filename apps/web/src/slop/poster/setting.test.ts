import { describe, expect, it } from "vitest";
import { SLOP_WORDS_MAX } from "@crossy/protocol";
import { LINE, setting } from "./setting";
import type { Advance, Setting } from "./setting";

/** About what the two faces are. */
const advance: Advance = (face, character) =>
  character === " " ? 0.3 : face === "wide" ? 0.78 : 0.46;
/** A phone of 390 by 844 with its keyboard up. */
const ROOM = { wide: 358, tall: 300 };
const set = (
  text: string,
  room = ROOM,
  was: Setting | null = null,
  done = false,
) => setting(text, room, advance, was, done);
const FULL =
  "a retired lighthouse keeper who opens a disco for herons, loses the keys, and has to win the building back at a pub quiz run by his former b";

describe("how large the words are cast", () => {
  it("one word is as large as the poster goes, and more words are smaller", () => {
    const one = set("ham");
    expect(one).toEqual({
      face: "wide",
      em: 358 * 0.27,
      rows: 1,
      scrolls: false,
    });
    const four = set("a pigeon's five year plan");
    expect(four.face).toBe("wide");
    expect(four.em).toBeLessThan(one.em);
  });

  it("the most there can be is whole with the keyboard up, in narrow letters", () => {
    expect(FULL.length).toBe(SLOP_WORDS_MAX);
    const full = set(FULL);
    expect(full.face).toBe("narrow");
    expect(full.scrolls).toBe(false);
    expect(full.em).toBeGreaterThanOrEqual(27);
  });

  it("on the smallest phone the field scrolls before the letters are too small to read", () => {
    const full = set(FULL, { wide: 288, tall: 150 });
    expect(full).toMatchObject({ face: "narrow", em: 27, scrolls: true });
  });

  it("a word is broken only when no size keeps it whole", () => {
    const { face, em } = set("wolfeschlegelsteinhausen");
    expect(24 * 0.46 * em).toBeLessThan(ROOM.wide);
    expect(face).toBe("narrow");
    expect(set("x".repeat(60)).em).toBe(27);
  });

  it("does not leave a short first word alone on its row where a smaller size takes it along", () => {
    const { em } = set("a pigeons plan", { wide: 358, tall: 400 });
    // "a pigeons" is on one row.
    expect((8 * 0.78 + 0.3 + 0.16) * em).toBeLessThanOrEqual(358);
  });

  it("does not end on one letter alone on its row, once the typing is done", () => {
    // The last row that any one size gives.
    const last = ({ face, em }: Setting, text: string, wide: number) => {
      let row = "";
      for (const word of text.split(" ")) {
        const more = row === "" ? word : `${row} ${word}`;
        const long = [...more].reduce((all, c) => all + advance(face, c), 0);
        row = long > wide / em - 0.16 ? word : more;
      }
      return row;
    };
    let alone = 0;
    for (let wide = 300; wide <= 1000; wide += 10)
      for (let tall = 260; tall <= 560; tall += 20) {
        const typing = set(FULL, { wide, tall });
        if (last(typing, FULL, wide) !== "b") continue;
        alone += 1;
        const done = set(FULL, { wide, tall }, typing, true);
        const where = `${wide} by ${tall}`;
        expect(last(done, FULL, done.measure ?? wide), where).not.toBe("b");
        expect(done.scrolls, where).toBe(false);
        expect(done.em, where).toBe(typing.em);
      }
    expect(alone).toBeGreaterThan(3);
  });

  it("one key back and forth at an edge changes nothing", () => {
    let text = "";
    let was: Setting | null = null;
    for (const key of FULL.slice(0, 60)) {
      const before: Setting | null = was;
      text += key;
      was = set(text, ROOM, before);
      if (before === null || was.em === before.em) continue;
      // Smaller for this key, and not large again when it is taken back.
      const back: Setting = set(text.slice(0, -1), ROOM, was);
      expect(back.em, text).toBe(was.em);
    }
  });

  it("always fits, at every length", () => {
    let was: Setting | null = null;
    for (let n = 1; n <= FULL.length; n += 1) {
      was = set(FULL.slice(0, n), ROOM, was);
      expect(was.scrolls, String(n)).toBe(false);
      expect(LINE[was.face] * was.em).toBeLessThan(ROOM.tall);
    }
  });
});
