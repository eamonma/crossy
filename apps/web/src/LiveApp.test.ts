// Opening a room by its link names a refused join with one catalog sentence (copy/join.yaml,
// copy/common.yaml), never a code.
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { joinError, viewError } from "./LiveApp";

describe("viewError", () => {
  it("a 404 reading the room reads join.error.notFound, with no retry", () => {
    expect(viewError(404)).toEqual({
      message: Copy.join.error.notFound,
      retry: false,
    });
  });

  it("a server error reading the room is not 'not found': common.errors.unknown, with a retry", () => {
    for (const status of [500, 502, 503, 504]) {
      expect(viewError(status)).toEqual({
        message: Copy.common.errors.unknown,
        retry: true,
      });
    }
  });

  it("a rate limit or any other refusal reads common.errors.unknown, with a retry", () => {
    expect(viewError(429)).toEqual({
      message: Copy.common.errors.unknown,
      retry: true,
    });
    expect(viewError(400)).toEqual({
      message: Copy.common.errors.unknown,
      retry: true,
    });
  });
});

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

  it("too many tries are said as that", () => {
    expect(joinError(429, "RATE_LIMITED", "")).toBe(
      Copy.arrival.email.error.rateLimited,
    );
  });

  it("anything else reads common.errors.unknown", () => {
    expect(joinError(500, undefined, "")).toBe(Copy.common.errors.unknown);
    expect(joinError(409, "CONFLICT", "removed")).toBe(
      Copy.common.errors.unknown,
    );
  });
});
