// The reply to a frame that did not decode (PROTOCOL.md §5, §11). Pure: a raw client frame goes
// through the protocol codec, and the session maps the decode failure to the §11 error frame it
// sends, or to nothing. The pencil cases defend D33's wire rule: a non-boolean `pencil` is
// INVALID_VALUE carrying the commandId, so the sender's overlay entry clears (§8) instead of
// waiting forever on a frame the server dropped.

import { decodeClientMessage } from "@crossy/protocol";
import { describe, expect, it } from "vitest";
import { decodeFailureReply } from "./frames";

/** Decode a raw frame and return the session's reply to it, or the decoded message. */
function replyTo(raw: unknown) {
  const decoded = decodeClientMessage(raw);
  return decoded.ok
    ? { decoded: decoded.value }
    : decodeFailureReply(decoded.error);
}

describe("decode and reply for pencil placeLetter (PROTOCOL.md §5, §11; D33)", () => {
  it("decodes pencil: true as a pencil placeLetter, so no error reply is sent (D33)", () => {
    expect(
      replyTo({
        type: "placeLetter",
        commandId: "c1",
        cell: 0,
        value: "A",
        pencil: true,
      }),
    ).toEqual({
      decoded: {
        type: "placeLetter",
        commandId: "c1",
        cell: 0,
        value: "A",
        pencil: true,
      },
    });
  });

  it("decodes pencil: false as ink, with no pencil key (D33: ink has one shape)", () => {
    expect(
      replyTo({
        type: "placeLetter",
        commandId: "c1",
        cell: 0,
        value: "A",
        pencil: false,
      }),
    ).toEqual({
      decoded: { type: "placeLetter", commandId: "c1", cell: 0, value: "A" },
    });
  });

  it.each([["yes"], [1], [null], [{}]])(
    "answers a non-boolean pencil (%j) with non-fatal INVALID_VALUE carrying the commandId (§5, §11)",
    (pencil) => {
      expect(
        replyTo({
          type: "placeLetter",
          commandId: "c-bad",
          cell: 0,
          value: "A",
          pencil,
        }),
      ).toEqual({
        type: "error",
        code: "INVALID_VALUE",
        message: "pencil: boolean required when present",
        fatal: false,
        commandId: "c-bad",
      });
    },
  );
});

describe("decode failures keep their existing replies (PROTOCOL.md §5, §11)", () => {
  it("answers an unknown type with non-fatal UNKNOWN_TYPE and no commandId (§5)", () => {
    const reply = replyTo({ type: "teleport", commandId: "c1" });
    expect(reply).toMatchObject({
      type: "error",
      code: "UNKNOWN_TYPE",
      fatal: false,
    });
    expect(reply).not.toHaveProperty("commandId");
  });

  it("sends nothing for a malformed frame (§11 has no code for it)", () => {
    expect(replyTo({ type: "placeLetter", commandId: "c1" })).toBeNull();
    expect(replyTo("not an object")).toBeNull();
  });
});
