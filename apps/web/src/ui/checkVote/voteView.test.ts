// Pure check-vote derivations (PROTOCOL.md §4, §6, §10; D32). The remaining-time clamp, solo
// detection, the elector chips, and which catalog line (copy/check.yaml) each beat reads are pinned
// here, so the ceremony's semantics cannot drift. The words themselves are the catalog's.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import type { CheckVoteView, Participant } from "@crossy/protocol";
import {
  CHECK_VERB_INK,
  CHECK_VOTE_TTL_MS,
  REVEAL_BREATH_MS,
  chipSide,
  closeLine,
  closeReason,
  contrastRatio,
  electorChips,
  failedTallyLine,
  isSoloElector,
  proposalLine,
  proposalSubject,
  remainingMs,
  toFixLine,
  voteRole,
  washPerCellMs,
  washSchedule,
} from "./voteView";

// gold-9 is theme-fixed (#978365 in both light and dark), so a single ink choice defends AA in both.
const GOLD_9 = "#978365";

const vote: CheckVoteView = {
  openedSeq: 31,
  by: "u1",
  electorate: ["u1", "u2", "u3"],
  approvals: ["u1"],
  rejections: [],
  needed: 2,
  expiresAt: "2026-07-07T19:31:40Z",
};

function participant(
  o: Partial<Participant> & { userId: string },
): Participant {
  return {
    displayName: o.userId,
    avatarUrl: null,
    color: "#6F66D4",
    role: "solver",
    connected: true,
    ...o,
  };
}

describe("which line each beat reads (copy/check.yaml)", () => {
  it("everyone but the proposer reads check.vote.proposal with the asker's name", () => {
    expect(proposalLine({ self: false, name: "Ana" })).toBe(
      Copy.check.vote.proposal({ name: "Ana" }),
    );
  });

  it("an unknown asker is its own sentence, check.vote.proposalUnknown", () => {
    expect(proposalLine({ self: false, name: null })).toBe(
      Copy.check.vote.proposalUnknown,
    );
  });

  it("the proposer reads check.vote.waiting, no self-echo (owner ruling)", () => {
    expect(proposalLine({ self: true })).toBe(Copy.check.vote.waiting);
  });

  it("the reveal counts with check.vote.toFix, the tally with check.vote.tally", () => {
    expect(toFixLine(1)).toBe(Copy.check.vote.toFix({ count: 1 }));
    expect(toFixLine(3)).toBe(Copy.check.vote.toFix({ count: 3 }));
    expect(failedTallyLine(1, 2)).toBe(
      Copy.check.vote.tally({ approvals: 1, needed: 2 }),
    );
  });

  it("maps each close to the reason code check.vote.closed selects on", () => {
    expect(closeReason("failed", "REJECTED")).toBe("rejected");
    expect(closeReason("failed", "EXPIRED")).toBe("expired");
    expect(closeReason("cancelled", "GRID_BROKEN")).toBe("gridBroken");
    // TERMINAL needs no line (completion / abandon UI supersedes); passed is not a calm line.
    expect(closeReason("cancelled", "TERMINAL")).toBeNull();
    expect(closeReason("passed", undefined)).toBeNull();
  });

  it("the calm close line reads check.vote.closed for its reason, and nothing when silent", () => {
    for (const reason of ["REJECTED", "EXPIRED"] as const)
      expect(closeLine("failed", reason)).toBe(
        Copy.check.vote.closed({ reason: closeReason("failed", reason)! }),
      );
    expect(closeLine("cancelled", "GRID_BROKEN")).toBe(
      Copy.check.vote.closed({ reason: "gridBroken" }),
    );
    expect(closeLine("cancelled", "TERMINAL")).toBeNull();
    expect(closeLine("passed", undefined)).toBeNull();
  });
});

describe("§10 remaining time clamps to [0, TTL] (clock skew is never trusted)", () => {
  const expiresAt = "2026-07-07T19:31:40Z";
  const at = Date.parse(expiresAt);
  it("mid-window returns the true remainder", () => {
    expect(remainingMs(expiresAt, at - 10_000)).toBe(10_000);
  });
  it("past expiry clamps to 0, never negative", () => {
    expect(remainingMs(expiresAt, at + 5_000)).toBe(0);
  });
  it("a future beyond the TTL clamps to the TTL (a skewed clock cannot overfill the window)", () => {
    expect(remainingMs(expiresAt, at - 999_999)).toBe(CHECK_VOTE_TTL_MS);
  });
  it("a malformed expiresAt reads as expired", () => {
    expect(remainingMs("not-a-date", at)).toBe(0);
  });
});

describe("solo detection: solo when the only connected host/solver is self (the UX spec)", () => {
  it("is solo when self is the lone connected elector", () => {
    const ps = [
      participant({ userId: "u1", role: "host" }),
      participant({ userId: "u2", role: "spectator" }),
      participant({ userId: "u3", role: "solver", connected: false }),
    ];
    expect(isSoloElector(ps, "u1")).toBe(true);
  });
  it("is not solo when another connected elector exists", () => {
    const ps = [
      participant({ userId: "u1", role: "host" }),
      participant({ userId: "u2", role: "solver" }),
    ];
    expect(isSoloElector(ps, "u1")).toBe(false);
  });
  it("is not solo for a spectator self (never proposes)", () => {
    const ps = [
      participant({ userId: "u1", role: "solver" }),
      participant({ userId: "s1", role: "spectator" }),
    ];
    expect(isSoloElector(ps, "s1")).toBe(false);
  });
});

describe("§6 roles and chips (the room reads faces, not numbers)", () => {
  it("classifies proposer, elector, and observer", () => {
    expect(voteRole(vote, "u1")).toBe("proposer");
    expect(voteRole(vote, "u2")).toBe("elector");
    expect(voteRole(vote, "spectator")).toBe("observer");
  });

  it("the proposer chip is pre-settled to the check side; others start undecided", () => {
    expect(chipSide(vote, "u1")).toBe("check");
    expect(chipSide(vote, "u2")).toBe("undecided");
    const withKeep: CheckVoteView = { ...vote, rejections: ["u2"] };
    expect(chipSide(withKeep, "u2")).toBe("keep");
  });

  it("builds chips in electorate order, resolving identity and marking self/proposer", () => {
    const ps = [
      participant({ userId: "u1", displayName: "Ana", color: "#111111" }),
      participant({ userId: "u2", displayName: "Bo" }),
    ];
    const chips = electorChips({ ...vote, rejections: ["u2"] }, ps, "u2");
    expect(chips.map((c) => c.userId)).toEqual(["u1", "u2", "u3"]);
    expect(chips[0]).toMatchObject({
      isProposer: true,
      side: "check",
      name: "Ana",
      initial: "A",
    });
    expect(chips[1]).toMatchObject({ isSelf: true, side: "keep", name: "Bo" });
    // A departed elector still shows (the electorate is frozen), with room.unnamedPerson.
    expect(chips[2]).toMatchObject({
      side: "undecided",
      name: Copy.room.unnamedPerson,
    });
  });
});

describe("subject-aware proposal copy (owner ruling: the proposer never self-echoes)", () => {
  it("the proposer sees the self subject; everyone else sees the named subject", () => {
    const ps = [participant({ userId: "u1", displayName: "Ana" })];
    expect(proposalSubject(vote, ps, "u1")).toEqual({ self: true });
    expect(proposalSubject(vote, ps, "u2")).toEqual({
      self: false,
      name: "Ana",
    });
  });

  it("an unknown asker has no name, so the line reads proposalUnknown", () => {
    // Departed proposer (no participant row).
    expect(proposalSubject(vote, [], "u2")).toEqual({
      self: false,
      name: null,
    });
    // Present but blank display name is guarded, never rendered as an empty verb-less line.
    const blank = [participant({ userId: "u1", displayName: "   " })];
    expect(proposalSubject(vote, blank, "u2")).toEqual({
      self: false,
      name: null,
    });
  });
});

describe("the reveal wash schedule (timings are verified correct; do not change)", () => {
  it("per-cell stagger is min(60, 500/(n-1)), zero for a lone cell", () => {
    expect(washPerCellMs(1)).toBe(0);
    expect(washPerCellMs(2)).toBe(60); // 500/1 clamped to the 60 ms ceiling
    expect(washPerCellMs(9)).toBe(60); // 500/8 = 62.5, still clamped
    expect(washPerCellMs(11)).toBe(50); // 500/10 falls below the ceiling
  });

  it("each step delays by the breath plus its rank's stagger, sorted ascending", () => {
    const steps = washSchedule([34, 7, 96]);
    expect(steps.map((s) => s.cell)).toEqual([7, 34, 96]);
    const per = washPerCellMs(3); // 250, clamped to 60
    expect(per).toBe(60);
    expect(steps[0]!.delayMs).toBe(REVEAL_BREATH_MS);
    expect(steps[1]!.delayMs).toBe(REVEAL_BREATH_MS + 60);
    expect(steps[2]!.delayMs).toBe(REVEAL_BREATH_MS + 120);
  });
});

describe("optimistic self settle from a pending ballot (the store's promise)", () => {
  it("settles the self chip from a pending ballot before the echo lands", () => {
    const ps = [
      participant({ userId: "u1", displayName: "Ana" }),
      participant({ userId: "u2", displayName: "Bo" }),
    ];
    const chips = electorChips(vote, ps, "u2", {
      kind: "ballot",
      approve: false,
    });
    // Self (u2) has no wire ballot yet, but the pending keep settles the chip in place.
    expect(chips.find((c) => c.userId === "u2")!.side).toBe("keep");
    // A pending approve settles to the check side.
    const approved = electorChips(vote, ps, "u2", {
      kind: "ballot",
      approve: true,
    });
    expect(approved.find((c) => c.userId === "u2")!.side).toBe("check");
  });

  it("never overrides a wire-settled side, and never touches a non-self chip", () => {
    const ps = [participant({ userId: "u1" }), participant({ userId: "u2" })];
    const withKeep: CheckVoteView = { ...vote, rejections: ["u2"] };
    const chips = electorChips(withKeep, ps, "u2", {
      kind: "ballot",
      approve: true,
    });
    expect(chips.find((c) => c.userId === "u2")!.side).toBe("keep"); // wire wins
    // u3 is undecided and not self: a pending propose intent leaves it dimmed.
    const propose = electorChips(vote, ps, "u1", {
      kind: "propose",
    });
    expect(propose.find((c) => c.userId === "u3")!.side).toBe("undecided");
  });
});

describe("INV-10 AA contrast on the ceremony's primary control (Wave 15.7 audit)", () => {
  it("the contrast helper matches the audited white-on-gold ratio", () => {
    // The audit measured 12px white on gold-9 at 3.65:1, failing AA.
    expect(contrastRatio("#ffffff", GOLD_9)).toBeCloseTo(3.65, 1);
  });

  it("the Check verb ink clears AA (>= 4.5:1) on the gold-9 fill", () => {
    expect(contrastRatio(CHECK_VERB_INK, GOLD_9)).toBeGreaterThanOrEqual(4.5);
  });
});
