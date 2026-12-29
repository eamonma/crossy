// Who sits in the strip of names and faces under the board, and how each is lit.
import { describe, expect, it } from "vitest";
import type { CheckVoteView, Participant } from "@crossy/protocol";
import { castOf, roomCredits, strip, STRIP_CAP } from "./strip";
import type { StripInputs } from "./strip";

function person(
  userId: string,
  displayName: string,
  over: Partial<Participant> = {},
): Participant {
  return {
    userId,
    displayName,
    avatarUrl: null,
    color: "#e5484d",
    role: "solver",
    connected: true,
    ...over,
  };
}

const TV = person("tv", "Living room", { role: "host" });
const ADA = person("ada", "Ada Lovelace");
const BO = person("bo", "Bo");
const CY = person("cy", "Cy", { connected: false });
const DEE = person("dee", "Dee", { role: "spectator" });

function inputs(over: Partial<StripInputs>): StripInputs {
  return {
    phase: "solving",
    participants: [TV, ADA, BO, CY, DEE],
    selfUserId: "tv",
    active: new Set(),
    writers: new Set(),
    vote: null,
    ...over,
  };
}

const ids = (i: StripInputs) => strip(i).members.map((m) => m.userId);

describe("strip: who is in it", () => {
  it("names the connected solvers, never the TV's own seat, a leaver or a watcher", () => {
    expect(ids(inputs({}))).toEqual(["ada", "bo"]);
  });

  it("names everyone connected with no live cursor, five or more of them (the blank rail bug)", () => {
    const many = Array.from({ length: 6 }, (_, i) => person(`p${i}`, `P${i}`));
    const s = strip(inputs({ participants: [TV, ...many] }));
    expect(s.members.map((m) => m.userId)).toEqual(many.map((p) => p.userId));
    expect(s.members.every((m) => m.glow === "rest")).toBe(true);
  });

  it("at the finish and after, names who wrote the board, gone home or not", () => {
    const writers = new Set(["cy", "ada"]);
    expect(ids(inputs({ phase: "finish", writers }))).toEqual(["ada", "cy"]);
    expect(ids(inputs({ phase: "rest", writers }))).toEqual(["ada", "cy"]);
  });

  it("falls back to the whole room, here or gone, when no letter has a known writer", () => {
    expect(ids(inputs({ phase: "rest" }))).toEqual(["ada", "bo", "cy"]);
  });

  it("at the finish and after, a phone that locks takes no one out of the credits", () => {
    // Presence churns all evening (a phone in a pocket disconnects); who is credited must not.
    const locked = [TV, { ...ADA, connected: false }, BO, CY, DEE];
    for (const phase of ["finish", "rest"] as const) {
      expect(ids(inputs({ phase, participants: locked }))).toEqual(
        ids(inputs({ phase })),
      );
      const writers = new Set(["ada", "bo"]);
      expect(ids(inputs({ phase, writers, participants: locked }))).toEqual([
        "ada",
        "bo",
      ]);
    }
  });

  it("caps the row and counts the rest, so a crowd never overflows the TV", () => {
    const many = Array.from({ length: STRIP_CAP + 3 }, (_, i) =>
      person(`p${i}`, `P${i}`),
    );
    const s = strip(inputs({ participants: many, selfUserId: null }));
    expect(s.members).toHaveLength(STRIP_CAP);
    expect(s.extra).toBe(3);
  });
});

describe("roomCredits: who the titles credit", () => {
  it("everyone in the room, here or gone, in room order; never the TV or a watcher", () => {
    expect(roomCredits([TV, ADA, BO, CY, DEE], "tv")).toEqual([
      "ada",
      "bo",
      "cy",
    ]);
  });

  it("does not follow presence: a member whose phone locks stays credited", () => {
    expect(
      roomCredits([TV, { ...ADA, connected: false }, BO, CY, DEE], "tv"),
    ).toEqual(roomCredits([TV, ADA, BO, CY, DEE], "tv"));
  });
});

describe("strip: names and faces", () => {
  it("says a name whole", () => {
    const s = strip(inputs({}));
    expect(s.members[0]).toMatchObject({ name: "Ada Lovelace", initial: "A" });
  });

  it("uppercases an initial with ASCII rules only (INV-1)", () => {
    const s = strip(
      inputs({ participants: [person("i", "ilse"), person("e", "évariste")] }),
    );
    expect(s.members.map((m) => m.initial)).toEqual(["I", "é"]);
  });
});

describe("strip: how each face is lit", () => {
  it("lights whoever typed or moved in the last minute and lets the rest rest, unlit, not dimmed (the activity glow)", () => {
    const s = strip(inputs({ active: new Set(["bo"]) }));
    expect(s.members.map((m) => m.glow)).toEqual(["rest", "on"]);
  });

  it("dims everyone through a stall", () => {
    const s = strip(inputs({ phase: "stall", active: new Set(["bo"]) }));
    expect(s.members.map((m) => m.glow)).toEqual(["idle", "idle"]);
  });

  it("turns the strip into the ballot during a vote: faces, not numbers", () => {
    const vote: CheckVoteView = {
      openedSeq: 4,
      by: "ada",
      electorate: ["ada", "bo", "eve"],
      approvals: ["ada"],
      rejections: [],
      needed: 2,
      expiresAt: "2026-12-15T00:00:30Z",
    };
    const eve = person("eve", "Eve");
    const fay = person("fay", "Fay");
    const s = strip(
      inputs({ phase: "vote", vote, participants: [TV, ADA, BO, eve, fay] }),
    );
    expect(s.members.map((m) => [m.userId, m.glow])).toEqual([
      ["ada", "check"],
      ["bo", "undecided"],
      ["eve", "undecided"],
      ["fay", "idle"],
    ]);
    const kept = strip(
      inputs({
        phase: "vote",
        vote: { ...vote, rejections: ["bo"] },
        participants: [TV, ADA, BO],
      }),
    );
    expect(kept.members.map((m) => m.glow)).toEqual(["check", "keep"]);
  });

  it("lights the whole room at the finish and lets it rest after", () => {
    const writers = new Set(["ada", "bo"]);
    expect(
      strip(inputs({ phase: "finish", writers })).members.map((m) => m.glow),
    ).toEqual(["on", "on"]);
    expect(
      strip(inputs({ phase: "rest", writers })).members.map((m) => m.glow),
    ).toEqual(["rest", "rest"]);
  });

  it("arrives in the lobby lit, so a face that joins is seen", () => {
    const s = strip(inputs({ phase: "lobby" }));
    expect(s.members.map((m) => m.glow)).toEqual(["on", "on"]);
  });
});

describe("the screening's cast key", () => {
  it("every member, here or gone, in room order, never the TV or a watcher; each by name, whole, and initial", () => {
    expect(castOf([TV, ADA, BO, CY, DEE], "tv")).toEqual([
      {
        userId: "ada",
        name: "Ada Lovelace",
        initial: "A",
        color: "#e5484d",
        avatarUrl: null,
      },
      {
        userId: "bo",
        name: "Bo",
        initial: "B",
        color: "#e5484d",
        avatarUrl: null,
      },
      {
        userId: "cy",
        name: "Cy",
        initial: "C",
        color: "#e5484d",
        avatarUrl: null,
      },
    ]);
  });

  it("carries each person's picture as the room sent it (PROTOCOL.md section 4)", () => {
    const [ada, bo] = castOf([{ ...ADA, avatarUrl: "x:ada" }, BO], null);
    expect(ada?.avatarUrl).toBe("x:ada");
    expect(bo?.avatarUrl).toBeNull();
  });

  it("an initial is upper-cased in ASCII only (INV-1)", () => {
    const [i] = castOf([person("i", "istanbul")], null);
    expect(i?.initial).toBe("I");
    const [e] = castOf([person("e", "édith")], null);
    expect(e?.initial).toBe("é");
  });
});
