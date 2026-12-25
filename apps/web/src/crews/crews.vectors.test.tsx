// @vitest-environment happy-dom
// vectors/crews as the web takes them: a list as the server sends it put where placement.json says, the
// crew of a finish as crewNear has it, and the chairs the table draws. The names are words.test.ts's. The
// rest of the folder is the server's and the phones' (vectors/crews/README.md).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { placeInvitations } from "@crossy/protocol";
import type {
  CrewBrief,
  Invitations,
  NearCrew,
  NearestInput,
  Placement,
  PlacementInput,
  Seat,
} from "@crossy/protocol";
import { CrewTable } from "./CrewTable";
import { crewNear } from "./nearCrew";
import { toPlace } from "./invitationStore";
import { show } from "./crews.test-util";
import type { Screen } from "./crews.test-util";

interface Case<Given, Then> {
  readonly name: string;
  readonly given: Given;
  readonly then: Then;
}
const read = <T,>(file: string): T =>
  JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, "../../../../vectors/crews", file),
      "utf-8",
    ),
  ) as T;

/** An absent key of a placement is empty (README.md). */
const NOWHERE: Placement = {
  count: 0,
  band: null,
  passed: [],
  notices: [],
  toast: null,
  card: null,
  arrives: null,
  aside: [],
  told: [],
};

/** The list the server would send for a reduced one. */
function sent(list: PlacementInput["list"]): Invitations {
  const crew = (crewId: string): CrewBrief => ({
    crewId,
    name: null,
    people: [],
  });
  const row = (id: string, crewId: string) => ({
    invitationId: id,
    crew: crew(crewId),
    askedBy: null,
    fromGameId: null,
  });
  return {
    waiting: list.waiting.map(({ id, crewId, ...rest }) => ({
      ...row(id, crewId),
      ...rest,
    })),
    passed: list.passed.map((one) => row(one.id, one.crewId)),
    ended: list.ended.map((one) => row(one.id, one.crewId)),
    notices: list.notices.map(({ id }) => {
      const [kind, crewId] = id.split(":");
      return { kind, crew: crew(crewId!) };
    }),
  } as unknown as Invitations;
}

describe("crews/placement.json", () => {
  const cases =
    read<Case<PlacementInput, Partial<Placement>>[]>("placement.json");
  it("has every case", () => expect(cases).toHaveLength(64));
  it.each(cases)("$name", ({ given, then }) => {
    expect(
      placeInvitations({ ...given, list: toPlace(sent(given.list)) }),
    ).toEqual({ ...NOWHERE, ...then });
  });
});

describe("crews/nearest.json", () => {
  const { nearest: cases } = read<{
    nearest: Case<NearestInput, NearCrew | null>[];
  }>("nearest.json");
  it("has every case", () => expect(cases).toHaveLength(28));
  it.each(cases)("$name", ({ given, then }) => {
    const near = crewNear(
      given.you,
      given.people,
      given.crews as readonly CrewBrief[],
      given.roomCrewId,
    );
    if (then === null) expect(near).toBeNull();
    else {
      expect(near).toMatchObject(then);
      expect(near!.crew.crewId).toBe(then.crewId);
    }
  });
});

describe("crews/table.json: seats", () => {
  let table: Screen | null = null;
  afterEach(async () => {
    await table?.close();
    table = null;
  });
  const { seats: cases } = read<{
    seats: Case<{ people: string[]; you: string | null }, { seats: Seat[] }>[];
  }>("table.json");
  it("has every case", () => expect(cases).toHaveLength(16));
  it.each(cases)("$name", async ({ given, then }) => {
    table = await show(
      <CrewTable
        names
        you={given.you}
        // Whoever looks in from the link has a chair kept for them, as CrewLinkPage draws it.
        chairs={[
          ...given.people,
          ...(given.you === null || given.people.includes(given.you)
            ? []
            : [given.you]),
        ].map((id) => ({
          id,
          name: id,
          slot: 0,
          state: "up",
        }))}
      />,
    );
    const drawn = [
      ...table.host.querySelectorAll<HTMLElement>(".crew-seat"),
    ].map((seat) => Number.parseFloat(seat.style.getPropertyValue("--turn")));
    const called = [...table.host.querySelectorAll(".crew-name-who")];
    expect(called.map((name) => name.textContent)).toEqual(
      then.seats.map(({ userId }) => userId),
    );
    then.seats.forEach(({ angle }, i) =>
      expect(Math.abs(drawn[i]! - angle)).toBeLessThan(0.01),
    );
  });
});
