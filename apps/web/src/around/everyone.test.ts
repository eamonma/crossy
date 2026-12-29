import { describe, expect, it } from "vitest";
import type { CrewBrief } from "@crossy/protocol";
import type { StackMember } from "../ui/primitives";
import { everyone, inOrder } from "./everyone";
import { slotForWireColor } from "../ui/identityRoster";

const person = (
  userId: string,
  more: Partial<StackMember> = {},
): StackMember => ({
  userId,
  name: userId,
  initial: userId[0]!.toUpperCase(),
  avatarUrl: null,
  color: "#000001",
  connected: true,
  role: "solver",
  ...more,
});
const crew = (...ids: string[]): CrewBrief => ({
  crewId: "c",
  name: null,
  people: ids.map((userId, slot) => ({
    userId,
    name: userId === "nameless" ? null : userId,
    avatarUrl: null,
    slot,
    joinedAt: userId === "asked" ? null : "2026-01-01T00:00:00.000Z",
    asked: userId === "asked",
  })),
});
/** `name` for somebody in the room and `(name)` for an outline, in the order they stand in. */
const said = (
  members: StackMember[],
  of: CrewBrief | null,
  more: { over?: boolean; were?: string[] } = {},
): string[] => {
  const { people, toCome } = everyone({
    members,
    crew: of,
    selfId: "me",
    over: more.over ?? false,
    were: new Set(more.were ?? []),
  });
  return inOrder(people, toCome, of, "me").map((one) =>
    toCome.includes(one) ? `(${one.userId})` : one.userId,
  );
};

describe("who stands round the board", () => {
  it("is you and nobody else where you are alone and there is no crew", () => {
    expect(said([person("me")], null)).toEqual(["me"]);
  });

  it("has an outline for each of the crew who has not come, the ones asked into the crew among them", () => {
    expect(said([person("me")], crew("ada", "me", "bo", "asked"))).toEqual([
      "me",
      "(bo)",
      "(asked)",
      "(ada)",
    ]);
  });

  it("fills an outline where it stands as that person comes in, and moves nobody", () => {
    const of = crew("ada", "me", "bo", "cy");
    expect(said([person("me"), person("ada")], of)).toEqual([
      "me",
      "(bo)",
      "(cy)",
      "ada",
    ]);
    expect(said([person("me"), person("ada"), person("cy")], of)).toEqual([
      "me",
      "(bo)",
      "cy",
      "ada",
    ]);
  });

  it("has no outline for somebody who came and went, was watching, or was removed", () => {
    const of = crew("me", "ada", "bo", "cy");
    expect(
      said(
        [
          person("me"),
          person("ada", { connected: false }),
          person("bo", { connected: false, role: "spectator" }),
        ],
        of,
        { were: ["cy"] },
      ),
    ).toEqual(["me", "ada"]);
  });

  it("stands a person of the room who is not in the crew after the crew's", () => {
    expect(
      said(
        [person("guest"), person("me"), person("bo")],
        crew("me", "ada", "bo"),
      ),
    ).toEqual(["me", "(ada)", "bo", "guest"]);
  });

  it("waits for nobody once the puzzle is over", () => {
    expect(
      said([person("me"), person("bo")], crew("me", "ada", "bo"), {
        over: true,
      }),
    ).toEqual(["me", "bo"]);
  });

  it("wears the crew's colour, and is Someone without a name", () => {
    const { toCome } = everyone({
      members: [person("me")],
      crew: crew("me", "ada", "nameless"),
      selfId: "me",
      over: false,
      were: new Set(),
    });
    expect(toCome.map((one) => slotForWireColor(one.color))).toEqual([1, 2]);
    expect(toCome[1]!.name).toBe("Someone");
    expect(toCome.every((one) => !one.connected)).toBe(true);
  });
});
