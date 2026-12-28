// Which asks may be told of outside their room (design/solve/ASKING.md A21, A24).
import { describe, expect, it } from "vitest";
import { askBy, crewOf, roomOf, seat } from "./fixture";
import { askId, couldAsk, freshIn, isQuiet } from "./waiting";

const greg = askBy("greg", 36, "down");
const ana = askBy("ana", 4, "across");
const crew = (
  id: string,
  invitations: "on" | "muted" | "quiet",
  people: string[],
  on: string[] = [],
) => ({
  ...crewOf(
    id,
    people.map((one) => seat(one)),
  ),
  you: { invitations, asked: [] },
  on: on.map((gameId) => ({ gameId })) as never,
});

describe("A21 a muted room is quiet", () => {
  it("A21: by its own switch, or by its crew's", () => {
    const room = roomOf("g1", [greg]);
    expect(isQuiet(room, [])).toBe(false);
    expect(isQuiet({ ...room, muted: true }, [])).toBe(true);
    expect(isQuiet(room, [crew("c", "muted", ["greg"], ["g1"])])).toBe(true);
    expect(isQuiet(room, [crew("c", "on", ["greg"], ["g1"])])).toBe(false);
    // Its person did not choose that.
    expect(isQuiet(room, [crew("c", "quiet", ["greg"], ["g1"])])).toBe(false);
    // Somebody with a seat in a room of no crew hears from it whoever asks.
    expect(isQuiet(room, [crew("c", "muted", ["greg"])])).toBe(false);
  });

  it("A21: from outside a room, when every crew shared with whoever asked is muted", () => {
    const room = roomOf("g1", [greg], { inRoom: false });
    const muted = crew("c1", "muted", ["greg"]);
    expect(isQuiet(room, [muted])).toBe(true);
    expect(isQuiet(room, [muted, crew("c2", "on", ["greg"])])).toBe(false);
    expect(isQuiet(room, [muted, crew("c2", "on", ["ana"])])).toBe(true);
    expect(isQuiet({ ...room, asks: [ana, greg] }, [muted])).toBe(false);
  });

  it("A24: what is left of a room is what has not been seen", () => {
    const room = roomOf("g1", [ana, greg]);
    expect(freshIn(room, () => false)).toEqual(room);
    expect(freshIn(room, (id) => id === askId("g1", ana))?.asks).toEqual([
      greg,
    ]);
    expect(freshIn(room, () => true)).toBeNull();
  });
});

describe("A24 whether anybody could ask", () => {
  const muted = (id: string) => id === "g1";
  it("A24: not when the rooms of theirs are muted and every crew is", () => {
    expect(couldAsk({ rooms: ["g1"], muted, crews: [] })).toBe(false);
    expect(
      couldAsk({ rooms: ["g1"], muted, crews: [crew("c", "muted", ["ana"])] }),
    ).toBe(false);
  });
  it("A24: a room that is not muted could, and so could a crew or what is not known", () => {
    expect(couldAsk({ rooms: ["g1", "g2"], muted, crews: [] })).toBe(true);
    expect(
      couldAsk({ rooms: ["g1"], muted, crews: [crew("c", "on", ["ana"])] }),
    ).toBe(true);
    expect(couldAsk({ rooms: null, muted, crews: [] })).toBe(true);
    expect(couldAsk({ rooms: ["g1"], muted, crews: null })).toBe(true);
  });
});
