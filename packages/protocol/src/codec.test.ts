// Contract snapshot tests for the wire codec. Fixtures are the literal message examples from
// PROTOCOL.md §§2, 4, 5, 6; the decoders are made to satisfy them (TDD). Each `then` object is the
// exact decoded shape, so a schema drift from PROTOCOL.md fails here.
import { describe, expect, it } from "vitest";
import {
  decodeBoard,
  decodeClientMessage,
  decodeSeatServerMessage,
  decodeServerMessage,
  encode,
} from "./codec";

// The §4 board example, with `<userId>` and the trailing `...` made concrete.
const BOARD_FIXTURE = {
  seq: 412,
  status: "ongoing",
  firstFillAt: "2026-07-07T19:02:11Z",
  completedAt: null,
  abandonedAt: null,
  cells: [
    { v: "A", by: "u1" },
    { v: null, by: null },
  ],
  checkedWrongCells: [3, 17],
  checkCount: 1,
  checkVote: null,
  participants: [
    {
      userId: "u1",
      displayName: "Ana",
      avatarUrl: "https://cdn.discordapp.com/avatars/u1/hash.png",
      color: "#7F77DD",
      role: "host",
      connected: true,
    },
  ],
  cursors: [{ userId: "u1", cell: 17, direction: "across" }],
  recentCommandIds: ["cmd-1", "cmd-2"],
  stats: null,
};

// Assert the decode succeeded without erasing the discriminated-union value type: the caller's
// own `if (result.ok)` then narrows to the real message type.
function assertOk(result: { readonly ok: boolean }): void {
  expect(result.ok).toBe(true);
}

describe("board payload (PROTOCOL.md §4)", () => {
  it("decodes the §4 example verbatim", () => {
    const result = decodeBoard(BOARD_FIXTURE);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(BOARD_FIXTURE);
  });

  it("decodes a completed board with non-null stats", () => {
    const completed = {
      ...BOARD_FIXTURE,
      status: "completed",
      completedAt: "2026-07-07T19:40:03Z",
      stats: {
        solveTimeSeconds: 2272,
        totalEvents: 899,
        participantCount: 4,
        checkCount: 2,
      },
    };
    const result = decodeBoard(completed);
    assertOk(result);
    if (result.ok) expect(result.value.stats).toEqual(completed.stats);
  });

  it("decodes stats carrying activeSolveSeconds and sittingCount (additive, §4, D29)", () => {
    const completed = {
      ...BOARD_FIXTURE,
      status: "completed",
      completedAt: "2026-07-07T19:40:03Z",
      stats: {
        solveTimeSeconds: 29160,
        totalEvents: 899,
        participantCount: 4,
        checkCount: 2,
        activeSolveSeconds: 360,
        sittingCount: 2,
      },
    };
    const result = decodeBoard(completed);
    assertOk(result);
    if (result.ok) expect(result.value.stats).toEqual(completed.stats);
  });

  it("tolerates stats frozen before sittings shipped: absence decodes clean, no keys invented (§4, D29)", () => {
    const frozen = {
      solveTimeSeconds: 2272,
      totalEvents: 899,
      participantCount: 4,
      checkCount: 2,
    };
    const result = decodeBoard({
      ...BOARD_FIXTURE,
      status: "completed",
      completedAt: "2026-07-07T19:40:03Z",
      stats: frozen,
    });
    assertOk(result);
    // No activeSolveSeconds/sittingCount keys appear, so `toEqual` against the input holds and
    // a client's fallback to solveTimeSeconds engages (§4: never backfilled).
    if (result.ok) expect(result.value.stats).toEqual(frozen);
  });

  it("decodes a board carrying an open check vote (PROTOCOL.md §4, §10; D32)", () => {
    const withVote = {
      ...BOARD_FIXTURE,
      checkVote: {
        openedSeq: 740,
        by: "u1",
        electorate: ["u1", "u2", "u3"],
        approvals: ["u1"],
        rejections: [],
        needed: 2,
        expiresAt: "2026-07-07T19:32:10Z",
      },
    };
    const result = decodeBoard(withVote);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(withVote);
  });

  it("tolerates a board with no checkVote key, so a pre-vote snapshot still decodes (additive, §14)", () => {
    const { checkVote, ...noVote } = BOARD_FIXTURE;
    void checkVote;
    const result = decodeBoard(noVote);
    assertOk(result);
    // No checkVote key is invented when the snapshot omits it.
    if (result.ok) expect(result.value).toEqual(noVote);
  });

  it("rejects a board missing a required field as malformed", () => {
    const { seq, ...noSeq } = BOARD_FIXTURE;
    void seq;
    const result = decodeBoard(noSeq);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });
});

describe("handshake (PROTOCOL.md §2)", () => {
  it("decodes the §2 hello example, resumeFromSeq included", () => {
    const hello = {
      type: "hello",
      protocolVersion: 1,
      token: "<access JWT>",
      resumeFromSeq: 123,
    };
    const result = decodeClientMessage(hello);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(hello);
  });

  it("decodes hello without the optional resumeFromSeq", () => {
    const hello = { type: "hello", protocolVersion: 1, token: "jwt" };
    const result = decodeClientMessage(hello);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(hello);
  });

  it("decodes the §2 welcome example with an embedded board", () => {
    const welcome = {
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "u1", role: "solver" },
      board: BOARD_FIXTURE,
    };
    const result = decodeServerMessage(welcome);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(welcome);
  });

  it("versioning posture: a hello for an unsupported version still decodes; the server negotiates (§2, §14)", () => {
    const future = { type: "hello", protocolVersion: 999, token: "jwt" };
    const result = decodeClientMessage(future);
    assertOk(result);
    if (result.ok && result.value.type === "hello") {
      expect(result.value.protocolVersion).toBe(999);
    }
  });
});

describe("client to server messages (PROTOCOL.md §5)", () => {
  const cases: Array<{ name: string; frame: Record<string, unknown> }> = [
    {
      name: "placeLetter",
      frame: { type: "placeLetter", commandId: "c1", cell: 17, value: "A" },
    },
    {
      name: "clearCell",
      frame: { type: "clearCell", commandId: "c2", cell: 17 },
    },
    {
      name: "moveCursor",
      frame: { type: "moveCursor", cell: 17, direction: "across" },
    },
    {
      name: "react",
      frame: { type: "react", emoji: "🎉", cell: 17 },
    },
    {
      name: "flare",
      frame: { type: "flare", cell: 17, direction: "down" },
    },
    { name: "checkPuzzle", frame: { type: "checkPuzzle", commandId: "c3" } },
    {
      name: "castCheckVote",
      frame: {
        type: "castCheckVote",
        commandId: "c4",
        voteSeq: 740,
        approve: true,
      },
    },
    { name: "heartbeat", frame: { type: "heartbeat" } },
    { name: "requestSync", frame: { type: "requestSync" } },
  ];

  for (const { name, frame } of cases) {
    it(`decodes ${name} to its exact shape`, () => {
      const result = decodeClientMessage(frame);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(frame);
    });
  }

  it("maps an unrecognized command type to unknown_type (PROTOCOL.md §5 UNKNOWN_TYPE)", () => {
    const result = decodeClientMessage({ type: "frobnicate", commandId: "c9" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("unknown_type");
      expect(result.error.type).toBe("frobnicate");
    }
  });

  it("rejects a placeLetter missing value as malformed", () => {
    const result = decodeClientMessage({
      type: "placeLetter",
      commandId: "c1",
      cell: 0,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });
});

describe("sequenced events (PROTOCOL.md §6)", () => {
  it("decodes the §6 cellSet example", () => {
    const cellSet = {
      type: "cellSet",
      seq: 413,
      cell: 17,
      value: "A",
      by: "u1",
      commandId: "c1",
      at: "2026-07-07T19:02:11Z",
    };
    const result = decodeServerMessage(cellSet);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(cellSet);
  });

  it("decodes a cellSet with a null value (a clear)", () => {
    const cleared = {
      type: "cellSet",
      seq: 414,
      cell: 17,
      value: null,
      by: "u2",
      commandId: "c2",
      at: "2026-07-07T19:03:00Z",
    };
    const result = decodeServerMessage(cleared);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(cleared);
  });

  it("decodes the first-fill cellSet carrying firstFillAt on the delta path (§6)", () => {
    const firstFill = {
      type: "cellSet",
      seq: 8,
      cell: 0,
      value: "A",
      by: "u1",
      commandId: "c-first",
      at: "2026-07-07T19:02:11Z",
      firstFillAt: "2026-07-07T19:02:11Z",
    };
    const result = decodeServerMessage(firstFill);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(firstFill);
  });

  it("omits firstFillAt when absent, so an older/non-first cellSet is unchanged (§3, §6, §14)", () => {
    const later = {
      type: "cellSet",
      seq: 9,
      cell: 1,
      value: "B",
      by: "u2",
      commandId: "c-second",
      at: "2026-07-07T19:03:00Z",
    };
    const result = decodeServerMessage(later);
    assertOk(result);
    // The decoded value carries no firstFillAt key, so `toEqual` against the input holds.
    if (result.ok) expect(result.value).toEqual(later);
  });

  it("decodes the §6 gameCompleted example", () => {
    const completed = {
      type: "gameCompleted",
      seq: 900,
      at: "2026-07-07T19:40:03Z",
      stats: {
        solveTimeSeconds: 2272,
        totalEvents: 899,
        participantCount: 4,
        checkCount: 2,
      },
    };
    const result = decodeServerMessage(completed);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(completed);
  });

  it("decodes the §6 puzzleChecked example: sequenced, attributed by the proposer, wrongCells indices only (§10, D32, INV-6)", () => {
    const checked = {
      type: "puzzleChecked",
      seq: 743,
      wrongCells: [3, 17, 44],
      checkCount: 2,
      by: "u1",
      commandId: "c-check",
      at: "2026-07-07T19:31:44Z",
    };
    const result = decodeServerMessage(checked);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(checked);
  });

  it("tolerates a puzzleChecked without by, so a pre-vote frame still decodes (additive, §14)", () => {
    const checked = {
      type: "puzzleChecked",
      seq: 742,
      wrongCells: [3, 17, 44],
      checkCount: 2,
      commandId: "c-check",
      at: "2026-07-07T19:31:40Z",
    };
    const result = decodeServerMessage(checked);
    assertOk(result);
    // No `by` key is invented when the frame omits it.
    if (result.ok) expect(result.value).toEqual(checked);
  });

  it("decodes the §6 checkVoteOpened example: proposer, frozen electorate, needed, expiresAt (§10, D32)", () => {
    const opened = {
      type: "checkVoteOpened",
      seq: 740,
      by: "u1",
      electorate: ["u1", "u2", "u3"],
      needed: 2,
      expiresAt: "2026-07-07T19:32:10Z",
      commandId: "c-check",
      at: "2026-07-07T19:31:40Z",
    };
    const result = decodeServerMessage(opened);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(opened);
  });

  it("decodes the §6 checkVoteCast example: voteSeq identity, voter, ballot (§10, D32)", () => {
    const cast = {
      type: "checkVoteCast",
      seq: 741,
      voteSeq: 740,
      by: "u2",
      approve: true,
      commandId: "c-ballot",
      at: "2026-07-07T19:31:44Z",
    };
    const result = decodeServerMessage(cast);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(cast);
  });

  it("decodes the §6 checkVoteClosed passed example: no reason on a pass (§10, D32)", () => {
    const closed = {
      type: "checkVoteClosed",
      seq: 742,
      voteSeq: 740,
      outcome: "passed",
      at: "2026-07-07T19:31:44Z",
    };
    const result = decodeServerMessage(closed);
    assertOk(result);
    // No `reason` key is invented on a passing close.
    if (result.ok) expect(result.value).toEqual(closed);
  });

  it("decodes a checkVoteClosed failed EXPIRED, carrying the reason (§10, D32)", () => {
    const closed = {
      type: "checkVoteClosed",
      seq: 812,
      voteSeq: 800,
      outcome: "failed",
      reason: "EXPIRED",
      at: "2026-07-07T19:32:10Z",
    };
    const result = decodeServerMessage(closed);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(closed);
  });

  it("rejects a checkVoteClosed with an unknown outcome as malformed (§10, D32)", () => {
    const result = decodeServerMessage({
      type: "checkVoteClosed",
      seq: 742,
      voteSeq: 740,
      outcome: "vetoed",
      at: "2026-07-07T19:31:44Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("rejects a checkVoteClosed with an unknown reason as malformed (§10, D32)", () => {
    const result = decodeServerMessage({
      type: "checkVoteClosed",
      seq: 742,
      voteSeq: 740,
      outcome: "cancelled",
      reason: "BORED",
      at: "2026-07-07T19:31:44Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("rejects a puzzleChecked with a negative wrongCells index as malformed (§3 cell indexing)", () => {
    const result = decodeServerMessage({
      type: "puzzleChecked",
      seq: 742,
      wrongCells: [3, -1],
      checkCount: 2,
      commandId: "c-check",
      at: "2026-07-07T19:31:40Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("rejects a puzzleChecked missing seq as malformed (it is a sequenced event, §6)", () => {
    const result = decodeServerMessage({
      type: "puzzleChecked",
      wrongCells: [3],
      checkCount: 1,
      commandId: "c-check",
      at: "2026-07-07T19:31:40Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("decodes the §6 gameAbandoned example", () => {
    const abandoned = {
      type: "gameAbandoned",
      seq: 641,
      at: "2026-07-07T19:41:00Z",
      by: "u1",
    };
    const result = decodeServerMessage(abandoned);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(abandoned);
  });
});

describe("ephemeral notices (PROTOCOL.md §6)", () => {
  const cases: Array<{ name: string; frame: Record<string, unknown> }> = [
    { name: "sync", frame: { type: "sync", board: BOARD_FIXTURE } },
    {
      name: "playerConnected",
      frame: {
        type: "playerConnected",
        userId: "u2",
        displayName: "Bo",
        avatarUrl: "https://www.gravatar.com/avatar/abc?d=404",
        color: "#33AA88",
        role: "solver",
      },
    },
    {
      name: "playerDisconnected",
      frame: { type: "playerDisconnected", userId: "u2" },
    },
    {
      name: "cursor",
      frame: { type: "cursor", userId: "u2", cell: 5, direction: "down" },
    },
    {
      name: "reaction",
      frame: { type: "reaction", userId: "u2", emoji: "🎉", cell: 5 },
    },
    {
      name: "flare",
      frame: { type: "flare", userId: "u2", cell: 5, direction: "across" },
    },
    {
      name: "asked",
      frame: {
        type: "asked",
        by: "u2",
        clue: { number: 36, direction: "down" },
        askedAt: "2026-12-27T20:00:00.000Z",
        wasFilled: false,
      },
    },
    { name: "kicked", frame: { type: "kicked", reason: "removed by host" } },
  ];

  for (const { name, frame } of cases) {
    it(`decodes ${name} to its exact shape`, () => {
      const result = decodeServerMessage(frame);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(frame);
    });
  }

  it("ignores an unknown notice type (PROTOCOL.md §3: ignore and log)", () => {
    const result = decodeServerMessage({ type: "sparkle", glitter: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("unknown_type");
  });

  it("no longer knows the removed per-user checkRequest/checkResult pair (§14 amendment; D27)", () => {
    // The room check is the only check: the old pair was removed, not kept alongside.
    const request = decodeClientMessage({
      type: "checkRequest",
      commandId: "c3",
    });
    expect(request.ok).toBe(false);
    if (!request.ok) expect(request.error.kind).toBe("unknown_type");
    const reply = decodeServerMessage({
      type: "checkResult",
      commandId: "c4",
      wrongCells: [3],
    });
    expect(reply.ok).toBe(false);
    if (!reply.ok) expect(reply.error.kind).toBe("unknown_type");
  });
});

describe("emoji reactions: shape only, receive-any (PROTOCOL.md §5, §6, §9)", () => {
  it("decodes a react whose emoji is outside the v1 set: receive-any, the codec checks shape not set membership (§9)", () => {
    const result = decodeClientMessage({ type: "react", emoji: "🔥", cell: 3 });
    assertOk(result);
    if (result.ok && result.value.type === "react") {
      expect(result.value.emoji).toBe("🔥");
    }
  });

  it("decodes a reaction whose emoji is outside the v1 set: a receiver MUST NOT reject an unknown emoji (receive-any, send-gated, §9)", () => {
    const result = decodeServerMessage({
      type: "reaction",
      userId: "u2",
      emoji: "🦀",
      cell: 3,
    });
    assertOk(result);
    if (result.ok && result.value.type === "reaction") {
      expect(result.value.emoji).toBe("🦀");
    }
  });

  it("ignores unknown extra fields on react and reaction (forward compatibility, §3)", () => {
    const react = decodeClientMessage({
      type: "react",
      emoji: "🎉",
      cell: 3,
      futureField: { nested: true },
    });
    assertOk(react);
    if (react.ok) {
      expect(react.value).not.toHaveProperty("futureField");
      expect(react.value).toEqual({ type: "react", emoji: "🎉", cell: 3 });
    }
    const reaction = decodeServerMessage({
      type: "reaction",
      userId: "u2",
      emoji: "🎉",
      cell: 3,
      futureField: 1,
    });
    assertOk(reaction);
    if (reaction.ok) expect(reaction.value).not.toHaveProperty("futureField");
  });

  it("rejects a react missing emoji as malformed", () => {
    const result = decodeClientMessage({ type: "react", cell: 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("rejects a reaction with a mistyped cell as malformed", () => {
    const result = decodeServerMessage({
      type: "reaction",
      userId: "u2",
      emoji: "🎉",
      cell: "3",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("rejects an empty emoji as malformed (non-empty shape rule, §9)", () => {
    const result = decodeClientMessage({ type: "react", emoji: "", cell: 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("rejects an emoji over 32 UTF-8 bytes as malformed (§9)", () => {
    // Nine 🎉 graphemes are 36 UTF-8 bytes (4 each), past the 32-byte shape cap.
    const result = decodeClientMessage({
      type: "react",
      emoji: "🎉".repeat(9),
      cell: 3,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("decodes a react's count when present and leaves it absent when not (the finish spam, §9)", () => {
    const spam = decodeClientMessage({
      type: "react",
      emoji: "🔥",
      cell: 3,
      count: 7,
    });
    assertOk(spam);
    if (spam.ok) {
      expect(spam.value).toEqual({
        type: "react",
        emoji: "🔥",
        cell: 3,
        count: 7,
      });
    }
    const one = decodeClientMessage({ type: "react", emoji: "🔥", cell: 3 });
    assertOk(one);
    if (one.ok) expect(one.value).not.toHaveProperty("count");
  });

  it("passes an out-of-range integer count through: the range is the session's silent drop, not the codec's (§9)", () => {
    for (const count of [0, 21, -4]) {
      const result = decodeClientMessage({
        type: "react",
        emoji: "🔥",
        cell: 3,
        count,
      });
      assertOk(result);
      if (result.ok && result.value.type === "react") {
        expect(result.value.count).toBe(count);
      }
    }
  });

  it("rejects a react whose count is not an integer as malformed, like a mistyped cell (§9)", () => {
    for (const count of [2.5, "3", null, true]) {
      const result = decodeClientMessage({
        type: "react",
        emoji: "🔥",
        cell: 3,
        count,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe("malformed");
    }
  });

  it("decodes a reaction's count, and a reaction without one has none (absent reads as 1, §9)", () => {
    const burst = decodeServerMessage({
      type: "reaction",
      userId: "u2",
      emoji: "🔥",
      cell: 3,
      count: 20,
    });
    assertOk(burst);
    if (burst.ok && burst.value.type === "reaction") {
      expect(burst.value.count).toBe(20);
    }
    const one = decodeServerMessage({
      type: "reaction",
      userId: "u2",
      emoji: "🔥",
      cell: 3,
    });
    assertOk(one);
    if (one.ok) expect(one.value).not.toHaveProperty("count");
  });

  it("rejects a reaction whose count is not an integer as malformed (§9)", () => {
    const result = decodeServerMessage({
      type: "reaction",
      userId: "u2",
      emoji: "🔥",
      cell: 3,
      count: "many",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("accepts an emoji exactly at the 32 UTF-8 byte cap (§9)", () => {
    // Eight 🎉 graphemes are exactly 32 UTF-8 bytes, the inclusive boundary.
    const result = decodeClientMessage({
      type: "react",
      emoji: "🎉".repeat(8),
      cell: 3,
    });
    assertOk(result);
  });
});

describe("participant avatarUrl (PROTOCOL.md §4)", () => {
  it("decodes a null avatarUrl as a first-class value, not an error", () => {
    const board = {
      ...BOARD_FIXTURE,
      participants: [{ ...BOARD_FIXTURE.participants[0], avatarUrl: null }],
    };
    const result = decodeBoard(board);
    assertOk(result);
    if (result.ok) expect(result.value.participants[0]?.avatarUrl).toBeNull();
  });

  it("preserves the avatarUrl string opaquely, no provider inference", () => {
    const url = "https://cdn.discordapp.com/avatars/u1/hash.png";
    const result = decodeBoard(BOARD_FIXTURE);
    assertOk(result);
    if (result.ok) expect(result.value.participants[0]?.avatarUrl).toBe(url);
  });

  it("rejects a non-string, non-null avatarUrl as malformed", () => {
    const board = {
      ...BOARD_FIXTURE,
      participants: [{ ...BOARD_FIXTURE.participants[0], avatarUrl: 42 }],
    };
    const result = decodeBoard(board);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("carries avatarUrl on playerConnected too (PROTOCOL.md §6)", () => {
    const result = decodeServerMessage({
      type: "playerConnected",
      userId: "u2",
      displayName: "Bo",
      avatarUrl: null,
      color: "#33AA88",
      role: "solver",
    });
    assertOk(result);
    if (result.ok && result.value.type === "playerConnected") {
      expect(result.value.avatarUrl).toBeNull();
    }
  });
});

describe("error message (PROTOCOL.md §6, §11)", () => {
  it("decodes a non-fatal error carrying a commandId", () => {
    const err = {
      type: "error",
      code: "INVALID_VALUE",
      message: "fails ^[A-Z0-9]{1,10}$",
      fatal: false,
      commandId: "c1",
    };
    const result = decodeServerMessage(err);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(err);
  });

  it("decodes a fatal error without a commandId", () => {
    const err = {
      type: "error",
      code: "PROTOCOL_VERSION_UNSUPPORTED",
      message: "supported: {1}",
      fatal: true,
    };
    const result = decodeServerMessage(err);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(err);
  });

  it("rejects an unknown error code as malformed", () => {
    const result = decodeServerMessage({
      type: "error",
      code: "NONSENSE",
      message: "x",
      fatal: false,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });
});

describe("parse posture (PROTOCOL.md §3, §14)", () => {
  it("ignores unknown fields, returning a clean object (forward compatibility)", () => {
    const withExtra = {
      type: "cellSet",
      seq: 1,
      cell: 0,
      value: "A",
      by: "u1",
      commandId: "c1",
      at: "2026-07-07T00:00:00Z",
      futureField: { nested: true },
    };
    const result = decodeServerMessage(withExtra);
    assertOk(result);
    if (result.ok) {
      expect(result.value).not.toHaveProperty("futureField");
      expect(Object.keys(result.value).sort()).toEqual(
        ["at", "by", "cell", "commandId", "seq", "type", "value"].sort(),
      );
    }
  });

  it("rejects a non-object frame and a frame with no type as malformed", () => {
    for (const bad of [42, "string", null, [], {}, { type: 7 }]) {
      const result = decodeClientMessage(bad);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe("malformed");
    }
  });
});

describe("round trip: encode then decode", () => {
  it("preserves a client message", () => {
    const msg = { type: "placeLetter", commandId: "c1", cell: 3, value: "Z" };
    const result = decodeClientMessage(JSON.parse(encode(msg as never)));
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(msg);
  });

  it("preserves a server message with a board", () => {
    const welcome = {
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "u1", role: "spectator" },
      board: BOARD_FIXTURE,
    };
    const result = decodeServerMessage(JSON.parse(encode(welcome as never)));
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(welcome);
  });
});

describe("pencil: one optional flag on the letter (PROTOCOL.md §4, §5, §6; D33)", () => {
  const place = { type: "placeLetter", commandId: "c1", cell: 17, value: "A" };
  const cellSet = {
    type: "cellSet",
    seq: 413,
    cell: 17,
    value: "A",
    by: "u1",
    commandId: "c1",
    at: "2026-07-07T19:02:11Z",
  };

  it("decodes a placeLetter carrying pencil: true (§5)", () => {
    const frame = { ...place, pencil: true };
    const result = decodeClientMessage(frame);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(frame);
  });

  it("reads pencil: false as ink, so ink has one shape: no pencil key (§5)", () => {
    const result = decodeClientMessage({ ...place, pencil: false });
    assertOk(result);
    if (result.ok) {
      expect(result.value).toEqual(place);
      expect("pencil" in result.value).toBe(false);
    }
  });

  it("maps a non-boolean pencil to invalid_value carrying the commandId, so the server answers INVALID_VALUE and the sender's overlay clears (§5, §8, §11)", () => {
    for (const pencil of ["yes", 1, null, {}]) {
      const result = decodeClientMessage({ ...place, pencil });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe("invalid_value");
        expect(result.error.commandId).toBe("c1");
      }
    }
  });

  it("still maps a placeLetter missing its commandId to malformed, whatever its pencil (no commandId to answer)", () => {
    const result = decodeClientMessage({
      type: "placeLetter",
      cell: 0,
      value: "A",
      pencil: "yes",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("clearCell carries no pencil: a stray flag is ignored, a cleared cell is neither (§5)", () => {
    const result = decodeClientMessage({
      type: "clearCell",
      commandId: "c2",
      cell: 17,
      pencil: true,
    });
    assertOk(result);
    if (result.ok)
      expect(result.value).toEqual({
        type: "clearCell",
        commandId: "c2",
        cell: 17,
      });
  });

  it("decodes a cellSet carrying pencil: true (§6)", () => {
    const frame = { ...cellSet, pencil: true };
    const result = decodeServerMessage(frame);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(frame);
  });

  it("decodes an ink cellSet with no pencil key, absent or false (§6, §14)", () => {
    for (const frame of [cellSet, { ...cellSet, pencil: false }]) {
      const result = decodeServerMessage(frame);
      assertOk(result);
      if (result.ok) {
        expect(result.value).toEqual(cellSet);
        expect("pencil" in result.value).toBe(false);
      }
    }
  });

  it("rejects a cellSet whose pencil is not a boolean as malformed", () => {
    const result = decodeServerMessage({ ...cellSet, pencil: "yes" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("decodes a board cell carrying p: true, and an ink cell with no p key (§4)", () => {
    const board = {
      ...BOARD_FIXTURE,
      cells: [
        { v: "A", by: "u1", p: true },
        { v: "B", by: "u2" },
        { v: "C", by: "u2", p: false },
        { v: null, by: null },
      ],
    };
    const result = decodeBoard(board);
    assertOk(result);
    if (result.ok) {
      expect(result.value.cells).toEqual([
        { v: "A", by: "u1", p: true },
        { v: "B", by: "u2" },
        { v: "C", by: "u2" },
        { v: null, by: null },
      ]);
      expect("p" in (result.value.cells[1] ?? {})).toBe(false);
    }
  });

  it("rejects a board cell whose p is not a boolean as malformed", () => {
    const result = decodeBoard({
      ...BOARD_FIXTURE,
      cells: [{ v: "A", by: "u1", p: 1 }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("encodes a pencil placeLetter with the flag and an ink one without it (§5)", () => {
    expect(
      JSON.parse(
        encode({
          type: "placeLetter",
          commandId: "c1",
          cell: 17,
          value: "A",
          pencil: true,
        }),
      ),
    ).toEqual({ ...place, pencil: true });
    expect(
      JSON.parse(
        encode({ type: "placeLetter", commandId: "c1", cell: 17, value: "A" }),
      ),
    ).toEqual(place);
  });
});

describe("room playback: movePlayback, the playback notice and board.playback (PROTOCOL.md §4, §5, §9a)", () => {
  // The §9a examples, with `<uuid>` and `<userId>` made concrete.
  const PRESS = {
    type: "movePlayback",
    fp: "212-4be1a09c",
    row: 14,
    state: "playing",
    via: "press",
    nonce: "9b2f6a8e-3c1d-4e5f-8a7b-0c9d8e7f6a5b",
  };
  const CUE = {
    type: "movePlayback",
    fp: "212-4be1a09c",
    row: 19,
    state: "playing",
    via: "cue",
    since: 7,
    nonce: "c1",
  };
  const NOTICE = {
    type: "playback",
    rev: 8,
    touchRev: 8,
    fp: "212-4be1a09c",
    row: 14,
    state: "playing",
    by: "u1",
    via: "press",
    nonce: "9b2f6a8e-3c1d-4e5f-8a7b-0c9d8e7f6a5b",
  };
  const PLAYBACK = {
    rev: 7,
    touchRev: 5,
    fp: "212-4be1a09c",
    row: 14,
    state: "playing",
    by: "u1",
  };

  it("decodes the §9a press example to its exact shape (§9a)", () => {
    const result = decodeClientMessage(PRESS);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(PRESS);
  });

  it("decodes the §9a cue example with its since (§9a)", () => {
    const result = decodeClientMessage(CUE);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(CUE);
  });

  it("decodes a scrub and a release (§9a)", () => {
    for (const via of ["scrub", "release"]) {
      const frame = { ...PRESS, via, state: "paused" };
      const result = decodeClientMessage(frame);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(frame);
    }
  });

  it("ignores since on a touch, whatever it holds, and any unknown field (§3, §9a)", () => {
    const result = decodeClientMessage({
      ...PRESS,
      since: "not a number",
      extra: true,
    });
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(PRESS);
  });

  it("leaves field rules beyond shape to the step: a bad fp, nonce or row still decodes (§9a)", () => {
    const frame = { ...PRESS, fp: "nope", nonce: "", row: -3 };
    const result = decodeClientMessage(frame);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(frame);
  });

  it("rejects a movePlayback whose shape is wrong as malformed, which the server drops silently (§9a)", () => {
    const bad: Record<string, unknown>[] = [
      { ...PRESS, fp: 212 },
      { ...PRESS, row: 1.5 },
      { ...PRESS, state: "Paused" },
      { ...PRESS, via: "jump" },
      { ...PRESS, nonce: 7 },
      { ...CUE, since: undefined },
      { ...CUE, since: 2.5 },
      { ...CUE, state: "paused" },
    ];
    for (const frame of bad) {
      const result = decodeClientMessage(frame);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe("malformed");
    }
  });

  it("decodes the §9a playback notice to its exact shape (§6, §9a)", () => {
    const result = decodeServerMessage(NOTICE);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(NOTICE);
  });

  it("decodes a cue notice and ignores unknown fields on it (§3, §9a)", () => {
    const cue = { ...NOTICE, rev: 9, row: 19, via: "cue", nonce: "c1" };
    const result = decodeServerMessage({ ...cue, extra: 1 });
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(cue);
  });

  it("rejects a playback notice with a missing or mistyped field as malformed (§9a)", () => {
    const { touchRev, ...noTouchRev } = NOTICE;
    void touchRev;
    for (const frame of [
      noTouchRev,
      { ...NOTICE, via: "jump" },
      { ...NOTICE, state: "stopped" },
      { ...NOTICE, rev: "8" },
    ]) {
      const result = decodeServerMessage(frame);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe("malformed");
    }
  });

  it("decodes board.playback as null and as the §9a object (§4, §9a)", () => {
    for (const playback of [null, PLAYBACK]) {
      const board = { ...BOARD_FIXTURE, status: "completed", playback };
      const result = decodeBoard(board);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(board);
    }
  });

  it("tolerates a board with no playback key, inventing none (additive, §4, §14)", () => {
    const result = decodeBoard(BOARD_FIXTURE);
    assertOk(result);
    if (result.ok) expect("playback" in result.value).toBe(false);
  });

  it("rejects a board whose playback is malformed (§4, §9a)", () => {
    const result = decodeBoard({
      ...BOARD_FIXTURE,
      playback: { ...PLAYBACK, state: "stopped" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("malformed");
  });

  it("round-trips a movePlayback and a playback notice through encode (§2)", () => {
    for (const frame of [PRESS, CUE]) {
      const result = decodeClientMessage(JSON.parse(encode(frame as never)));
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(frame);
    }
    const result = decodeServerMessage(JSON.parse(encode(NOTICE as never)));
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(NOTICE);
  });

  describe("a shown word (§4, §9a)", () => {
    const WORD = { dir: "across", num: 14 };
    const SHOW = { ...PRESS, state: "paused", word: WORD };

    it("§9a: decodes a paused press's word to its exact shape", () => {
      const result = decodeClientMessage(SHOW);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(SHOW);
    });

    it("§9a: leaves where a word may go to the step: on a scrub, a release or a playing press it still decodes", () => {
      for (const frame of [
        { ...SHOW, via: "scrub" },
        { ...SHOW, via: "release" },
        { ...SHOW, state: "playing" },
        { ...SHOW, word: { dir: "down", num: 0 } },
      ]) {
        const result = decodeClientMessage(frame);
        assertOk(result);
        if (result.ok) expect(result.value).toEqual(frame);
      }
    });

    it("§9a: keeps only dir and num of a word, ignoring unknown fields (§3)", () => {
      const result = decodeClientMessage({
        ...SHOW,
        word: { ...WORD, text: "ignored" },
      });
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(SHOW);
    });

    it("§9a: rejects a word whose shape is wrong, or any word on a cue, as malformed", () => {
      for (const frame of [
        { ...SHOW, word: null },
        { ...SHOW, word: "14A" },
        { ...SHOW, word: { dir: "Across", num: 14 } },
        { ...SHOW, word: { dir: "across", num: 1.5 } },
        { ...SHOW, word: { dir: "across" } },
        { ...CUE, word: WORD },
      ]) {
        const result = decodeClientMessage(frame);
        expect(result.ok, JSON.stringify(frame)).toBe(false);
        if (!result.ok) expect(result.error.kind).toBe("malformed");
      }
    });

    it("§9a: decodes a notice's word, and a notice without one invents none", () => {
      const shown = { ...NOTICE, state: "paused", word: WORD };
      const result = decodeServerMessage(shown);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(shown);
      const plain = decodeServerMessage(NOTICE);
      assertOk(plain);
      if (plain.ok) expect("word" in plain.value).toBe(false);
    });

    it("§4: decodes board.playback's word, and rejects a malformed one", () => {
      const playback = { ...PLAYBACK, state: "paused", word: WORD };
      const board = { ...BOARD_FIXTURE, status: "completed", playback };
      const result = decodeBoard(board);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(board);
      const bad = decodeBoard({
        ...board,
        playback: { ...playback, word: { dir: "sideways", num: 1 } },
      });
      expect(bad.ok).toBe(false);
    });

    it("§2: round-trips a word press and a word notice through encode", () => {
      const result = decodeClientMessage(JSON.parse(encode(SHOW as never)));
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(SHOW);
      const notice = { ...NOTICE, state: "paused", word: WORD };
      const back = decodeServerMessage(JSON.parse(encode(notice as never)));
      assertOk(back);
      if (back.ok) expect(back.value).toEqual(notice);
    });
  });
});

describe("screen seats: the seat hello, the seat's welcome, board.screens and the screens notice (PROTOCOL.md §2, §4, §6, §12b)", () => {
  const SEAT = "seatOnexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx".slice(0, 43);

  it("decodes the §2 seat hello to its exact shape, resumeFromSeq included (§2)", () => {
    const hello = { type: "hello", protocolVersion: 1, seat: SEAT };
    const result = decodeClientMessage(hello);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(hello);
    const resumed = decodeClientMessage({ ...hello, resumeFromSeq: 4 });
    assertOk(resumed);
    if (resumed.ok)
      expect(resumed.value).toEqual({ ...hello, resumeFromSeq: 4 });
  });

  it("leaves the seat token's shape to the server: a short seat string still decodes (§2, §12b)", () => {
    const result = decodeClientMessage({
      type: "hello",
      protocolVersion: 1,
      seat: "short",
    });
    assertOk(result);
  });

  it("refuses a hello carrying both credentials, neither, or a seat that is not a string as malformed, which the server answers UNAUTHORIZED (§2)", () => {
    const bad: Record<string, unknown>[] = [
      { type: "hello", protocolVersion: 1, seat: SEAT, token: "jwt" },
      { type: "hello", protocolVersion: 1 },
      { type: "hello", protocolVersion: 1, seat: 12345 },
      { type: "hello", protocolVersion: 1, seat: null },
      { type: "hello", protocolVersion: 1, token: "jwt", seat: null },
    ];
    for (const frame of bad) {
      const result = decodeClientMessage(frame);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe("malformed");
    }
  });

  it("decodes board.screens when present and invents nothing when absent (§4, §14)", () => {
    const withScreens = { ...BOARD_FIXTURE, screens: 2 };
    const result = decodeBoard(withScreens);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(withScreens);
    const without = decodeBoard(BOARD_FIXTURE);
    assertOk(without);
    if (without.ok) expect("screens" in without.value).toBe(false);
    for (const screens of [-1, 1.5, "2", null]) {
      expect(decodeBoard({ ...BOARD_FIXTURE, screens }).ok).toBe(false);
    }
  });

  it("decodes the screens notice to its exact shape, and refuses a bad count (§6, §12b)", () => {
    const notice = { type: "screens", count: 1 };
    const result = decodeServerMessage(notice);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(notice);
    for (const count of [-1, 0.5, "1", undefined]) {
      expect(decodeServerMessage({ type: "screens", count }).ok).toBe(false);
    }
  });

  it("decodes a seat's welcome, self {kind: screen, seatId}, through the seat decoder (§2, §12b)", () => {
    const welcome = {
      type: "welcome",
      protocolVersion: 1,
      self: { kind: "screen", seatId: "s1" },
      board: { ...BOARD_FIXTURE, screens: 1 },
    };
    const result = decodeSeatServerMessage(welcome);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(welcome);
    // A member's welcome is not a seat's: the seat decoder tells them apart by self.kind.
    const member = decodeSeatServerMessage({
      ...welcome,
      self: { userId: "u1", role: "solver" },
    });
    expect(member.ok).toBe(false);
    // Every other frame a seat receives decodes as a member's would.
    const notice = decodeSeatServerMessage({ type: "screens", count: 0 });
    assertOk(notice);
    if (notice.ok) expect(notice.value).toEqual({ type: "screens", count: 0 });
  });

  it("refuses a seat's welcome through the member decoder: a member's self carries a userId (§2)", () => {
    const result = decodeServerMessage({
      type: "welcome",
      protocolVersion: 1,
      self: { kind: "screen", seatId: "s1" },
      board: BOARD_FIXTURE,
    });
    expect(result.ok).toBe(false);
  });

  it("round-trips the seat's frames through encode (§2)", () => {
    const hello = { type: "hello", protocolVersion: 1, seat: SEAT } as const;
    const notice = { type: "screens", count: 3 } as const;
    expect(decodeClientMessage(JSON.parse(encode(hello)))).toEqual({
      ok: true,
      value: hello,
    });
    expect(decodeServerMessage(JSON.parse(encode(notice)))).toEqual({
      ok: true,
      value: notice,
    });
  });
});

describe("screen options: setScreenOptions, the screenOptions notice and board.screenOptions (PROTOCOL.md §4, §5, §6, §9b)", () => {
  const OPTIONS = {
    openClues: false,
    joinCode: true,
    inviteCode: "K7M2QX9P",
  } as const;

  it("§9b: decodes the command with one flag, both flags, or none (the step drops none)", () => {
    for (const frame of [
      { type: "setScreenOptions", openClues: true },
      { type: "setScreenOptions", joinCode: false },
      { type: "setScreenOptions", openClues: true, joinCode: true },
      { type: "setScreenOptions" },
    ]) {
      const result = decodeClientMessage(frame);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(frame);
    }
  });

  it("§9b: a flag that is present and not a boolean is malformed", () => {
    for (const bad of ["true", 1, 0, null]) {
      for (const flag of ["openClues", "joinCode"]) {
        const result = decodeClientMessage({
          type: "setScreenOptions",
          [flag]: bad,
        });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.kind).toBe("malformed");
      }
    }
  });

  it("§9b: drops unknown fields from the command rather than carrying them", () => {
    const result = decodeClientMessage({
      type: "setScreenOptions",
      openClues: true,
      nonce: "n1",
    });
    assertOk(result);
    if (result.ok)
      expect(result.value).toEqual({
        type: "setScreenOptions",
        openClues: true,
      });
  });

  it("§9b: decodes the §9b notice to its exact shape, the code only while the join code is on", () => {
    const on = { type: "screenOptions", ...OPTIONS };
    const off = { type: "screenOptions", openClues: true, joinCode: false };
    for (const notice of [on, off]) {
      const result = decodeServerMessage(notice);
      assertOk(result);
      if (result.ok) expect(result.value).toEqual(notice);
    }
  });

  it("§9b: rejects a notice with a missing or mistyped flag as malformed", () => {
    for (const bad of [
      { type: "screenOptions", openClues: true },
      { type: "screenOptions", openClues: "true", joinCode: false },
      { type: "screenOptions", openClues: true, joinCode: true, inviteCode: 7 },
    ]) {
      expect(decodeServerMessage(bad).ok).toBe(false);
    }
  });

  it("§4: decodes board.screenOptions when present and invents nothing when absent (additive, §14)", () => {
    const withOptions = { ...BOARD_FIXTURE, screenOptions: OPTIONS };
    const result = decodeBoard(withOptions);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(withOptions);
    const without = decodeBoard(BOARD_FIXTURE);
    assertOk(without);
    if (without.ok) expect("screenOptions" in without.value).toBe(false);
    expect(
      decodeBoard({ ...BOARD_FIXTURE, screenOptions: { openClues: true } }).ok,
    ).toBe(false);
    expect(decodeBoard({ ...BOARD_FIXTURE, screenOptions: null }).ok).toBe(
      false,
    );
  });

  it("§9b: a seat receives the notice as a member does", () => {
    const notice = { type: "screenOptions", ...OPTIONS };
    const result = decodeSeatServerMessage(notice);
    assertOk(result);
    if (result.ok) expect(result.value).toEqual(notice);
  });

  it("round-trips the command and the notice through encode (§2)", () => {
    const command = { type: "setScreenOptions", joinCode: true } as const;
    const notice = { type: "screenOptions", ...OPTIONS } as const;
    expect(decodeClientMessage(JSON.parse(encode(command)))).toEqual({
      ok: true,
      value: command,
    });
    expect(decodeServerMessage(JSON.parse(encode(notice)))).toEqual({
      ok: true,
      value: notice,
    });
  });
});

describe("hand: a letter as it was written (PROTOCOL.md §4, §5, §6; D54)", () => {
  const HAND = "AQECZms1QGZ0zWA";
  const place = { type: "placeLetter", commandId: "c1", cell: 17, value: "A" };
  const cellSet = {
    type: "cellSet",
    seq: 413,
    cell: 17,
    value: "A",
    by: "u1",
    commandId: "c1",
    at: "2027-01-01T19:02:11Z",
  };
  const cell = { v: "A", by: "u1" };
  const value = (decoded: { ok: boolean }) => {
    assertOk(decoded);
    return (decoded as unknown as { value: unknown }).value;
  };
  const cellOf = (x: object) =>
    (
      value(decodeBoard({ ...BOARD_FIXTURE, cells: [x] })) as {
        cells: unknown[];
      }
    ).cells[0];

  it("decodes a hand on placeLetter, cellSet and the board cell, with pencil and without (§4, §5, §6)", () => {
    for (const flag of [{}, { pencil: true }]) {
      const written = { ...place, ...flag, hand: HAND };
      expect(value(decodeClientMessage(written))).toEqual(written);
      const event = { ...cellSet, ...flag, hand: HAND };
      expect(value(decodeServerMessage(event))).toEqual(event);
    }
    expect(cellOf({ ...cell, h: HAND })).toEqual({ ...cell, h: HAND });
    expect(cellOf({ ...cell, p: true, h: HAND })).toEqual({
      ...cell,
      p: true,
      h: HAND,
    });
  });

  it("gives a typed letter no key, so a board with no handwriting has its one shape (§4, §14)", () => {
    expect(value(decodeClientMessage(place))).not.toHaveProperty("hand");
    expect(value(decodeServerMessage(cellSet))).not.toHaveProperty("hand");
    expect(cellOf(cell)).not.toHaveProperty("h");
  });

  it("never loses the letter to a hand that is not text: it reads as absent (§5)", () => {
    for (const bad of [1, true, null, {}, [HAND]]) {
      expect(value(decodeClientMessage({ ...place, hand: bad }))).toEqual(
        place,
      );
      expect(value(decodeServerMessage({ ...cellSet, hand: bad }))).toEqual(
        cellSet,
      );
      expect(cellOf({ ...cell, h: bad })).toEqual(cell);
    }
  });

  it("clearCell carries no hand: a stray one is ignored (§5)", () => {
    const clear = { type: "clearCell", commandId: "c2", cell: 17 };
    expect(value(decodeClientMessage({ ...clear, hand: HAND }))).toEqual(clear);
  });
});
