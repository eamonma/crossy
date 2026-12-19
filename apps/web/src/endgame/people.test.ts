// The room's people as the endgame draws them, and the plain page a quiet phone shows while the TV
// names them (ENDGAME.md rulings 50 and 52): the same names, no one's colour.
import { describe, expect, it } from "vitest";
import { identityColor } from "../ui/identityRoster";
import { UNKNOWN_COLOR, peopleOf, plainPeople } from "./people";

const members = [
  { userId: "u-mara", name: "Mara", color: "#3e63dd" },
  { userId: "u-ivo", name: "Ivo", color: "#e5484d" },
];

describe("the quiet phone's log shows no one's colour (ENDGAME.md ruling 52)", () => {
  it("keeps every name and draws every person in the neutral an unknown person gets", () => {
    const people = peopleOf(members, false);
    const plain = plainPeople(people);
    expect(plain.nameOf("u-mara")).toBe("Mara");
    expect(plain.nameOf("u-ivo")).toBe("Ivo");
    for (const id of ["u-mara", "u-ivo", "u-gone", null, undefined])
      expect(plain.colorOf(id)).toBe(UNKNOWN_COLOR);
  });

  it("leaves the people it came from as they were", () => {
    const people = peopleOf(members, false);
    plainPeople(people);
    expect(people.colorOf("u-mara")).toBe(identityColor("#3e63dd", false));
  });
});
