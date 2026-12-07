// The content-script reply: the popup gets the failure's code and nothing more; the exact check
// that failed goes to the console only (diagnostic.ts), in the publisher's page, terse.
import { afterEach, describe, expect, it, vi } from "vitest";
import { respondWith } from "./messaging";

afterEach(() => vi.restoreAllMocks());

describe("respondWith", () => {
  it("tags a success with its format and logs nothing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(respondWith("nyt", { ok: true, document: { body: [] } })).toEqual({
      ok: true,
      format: "nyt",
      document: { body: [] },
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it("replies with the code alone and logs the specific check, with any status", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      respondWith("nyt", {
        ok: false,
        reason: "unavailable",
        detail: "fetchStatus",
        status: 403,
      }),
    ).toEqual({ ok: false, reason: "unavailable" });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      "[Crossy] nyt.extract: reason=unavailable detail=fetchStatus status=403",
    );
  });
});
