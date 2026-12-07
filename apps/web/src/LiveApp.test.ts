// Opening a room by its link names a refused join with one catalog sentence (copy/join.yaml,
// copy/common.yaml), never a code.
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { joinError } from "./LiveApp";

describe("joinError", () => {
  it("a DENIED for a removed member reads common.removedByHost", () => {
    expect(joinError(403, "DENIED", "you were removed")).toBe(
      Copy.common.removedByHost,
    );
  });

  it("any other DENIED reads join.error.linkInvalid", () => {
    expect(joinError(403, "DENIED", "bad code")).toBe(
      Copy.join.error.linkInvalid,
    );
  });

  it("a 404 reads join.error.notFound", () => {
    expect(joinError(404, "GAME_NOT_FOUND", "")).toBe(Copy.join.error.notFound);
    expect(joinError(404, undefined, "")).toBe(Copy.join.error.notFound);
  });

  it("anything else reads common.errors.unknown", () => {
    expect(joinError(500, undefined, "")).toBe(Copy.common.errors.unknown);
    expect(joinError(409, "CONFLICT", "removed")).toBe(
      Copy.common.errors.unknown,
    );
  });
});
