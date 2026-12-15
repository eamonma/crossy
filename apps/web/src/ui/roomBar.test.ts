// The room bar's derivations: its order and contents per phase and role, which faces stand in
// the group, the clock's mark and what the clock's door offers. Pure, so the bar is a thin render.
import { describe, expect, it } from "vitest";
import {
  barParts,
  clockDoor,
  clockMark,
  groupOf,
  phaseSlot,
  playersHere,
  roomPhase,
} from "./roomBar";
import type { StackMember } from "./primitives";

function member(
  userId: string,
  overrides: Partial<StackMember> = {},
): StackMember {
  return {
    userId,
    name: userId,
    initial: userId.charAt(0),
    avatarUrl: null,
    color: "#000001",
    connected: true,
    role: "solver",
    ...overrides,
  };
}

describe("the room's phase drives the bar's right-hand slot", () => {
  it("fills while fewer than two people solve", () => {
    expect(
      roomPhase({ status: "ongoing", players: 1, elapsedSeconds: 600 }),
    ).toBe("filling");
  });

  it("fills through the first minute even with company", () => {
    expect(
      roomPhase({ status: "ongoing", players: 3, elapsedSeconds: 59 }),
    ).toBe("filling");
  });

  it("solves once two or more people have been at it past a minute", () => {
    expect(
      roomPhase({ status: "ongoing", players: 2, elapsedSeconds: 60 }),
    ).toBe("solving");
  });

  it("is solved once completed and ended once abandoned", () => {
    expect(
      roomPhase({ status: "completed", players: 3, elapsedSeconds: 900 }),
    ).toBe("solved");
    expect(
      roomPhase({ status: "abandoned", players: 3, elapsedSeconds: 900 }),
    ).toBe("ended");
  });

  it("labels Invite while filling, a quiet share mid-solve, Share the solve once solved, nothing once ended", () => {
    expect(phaseSlot("filling")).toBe("invite");
    expect(phaseSlot("solving")).toBe("share");
    expect(phaseSlot("solved")).toBe("shareSolve");
    expect(phaseSlot("ended")).toBeNull();
  });

  it("counts only connected hosts and solvers as players", () => {
    expect(
      playersHere([
        member("a", { role: "host" }),
        member("b"),
        member("c", { connected: false }),
        member("d", { role: "spectator" }),
      ]),
    ).toBe(2);
  });
});

describe("the bar's order: back, the room's name, the clock, the group, the phase slot, you", () => {
  it("a host or solver mid-solve sees every part, you at the far right", () => {
    expect(barParts({ phase: "solving", others: 2, self: true })).toEqual([
      "back",
      "room-name",
      "clock",
      "presence",
      "phase",
      "self",
    ]);
  });

  it("a room alone drops the group: there is no one else to open", () => {
    expect(barParts({ phase: "filling", others: 0, self: true })).toEqual([
      "back",
      "room-name",
      "clock",
      "phase",
      "self",
    ]);
  });

  it("an ended room drops the phase slot", () => {
    expect(barParts({ phase: "ended", others: 3, self: true })).toEqual([
      "back",
      "room-name",
      "clock",
      "presence",
      "self",
    ]);
  });

  it("back leads at every width and phase; no sidebar trigger, no theme toggle", () => {
    for (const phase of ["filling", "solving", "solved", "ended"] as const) {
      const parts = barParts({ phase, others: 1, self: true });
      expect(parts[0]).toBe("back");
      expect(parts).not.toContain("theme");
      expect(parts).not.toContain("sidebar");
    }
  });
});

describe("the group is everyone else", () => {
  it("leaves you out and keeps the stack's rule: connected people, plus hosts and solvers who are away", () => {
    const shown = groupOf(
      [
        member("me"),
        member("a"),
        member("b", { connected: false }),
        member("c", { connected: false, role: "spectator" }),
        member("d", { role: "spectator" }),
      ],
      "me",
    ).map((m) => m.userId);
    expect(shown).toEqual(["a", "b", "d"]);
  });
});

describe("the clock's mark", () => {
  it("lights while live, greys while it reconnects, checks once solved, says nothing once ended", () => {
    expect(clockMark("ongoing", "live")).toBe("live");
    expect(clockMark("ongoing", "reconnecting")).toBe("waiting");
    expect(clockMark("ongoing", "connecting")).toBe("waiting");
    expect(clockMark("completed", "live")).toBe("solved");
    expect(clockMark("abandoned", "live")).toBe("none");
  });
});

describe("the clock's door: the game", () => {
  const base = {
    status: "ongoing" as const,
    spectator: false,
    sync: "live" as const,
    hostHere: false,
    canEnd: true,
  };

  it("a solver can check; only the host can end", () => {
    expect(clockDoor(base)).toEqual({ check: true, endGame: false });
    expect(clockDoor({ ...base, hostHere: true })).toEqual({
      check: true,
      endGame: true,
    });
  });

  it("a spectator sees the facts only", () => {
    expect(clockDoor({ ...base, spectator: true, hostHere: true })).toEqual({
      check: false,
      endGame: false,
    });
  });

  it("a finished or ended room offers no actions", () => {
    for (const status of ["completed", "abandoned"] as const) {
      expect(clockDoor({ ...base, status, hostHere: true })).toEqual({
        check: false,
        endGame: false,
      });
    }
  });

  it("before the first welcome the placeholder status offers nothing", () => {
    expect(clockDoor({ ...base, sync: "connecting", hostHere: true })).toEqual({
      check: false,
      endGame: false,
    });
  });

  it("End game needs its REST wiring", () => {
    expect(clockDoor({ ...base, hostHere: true, canEnd: false })).toEqual({
      check: true,
      endGame: false,
    });
  });
});
