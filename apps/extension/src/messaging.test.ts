// The content-script reply: the popup gets the failure's code and nothing more; the exact check
// that failed goes to the console only (diagnostic.ts), in the publisher's page, terse.
import { afterEach, describe, expect, it, vi } from "vitest";
import { EXTRACT_REQUEST, requestExtraction, respondWith } from "./messaging";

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

describe("requestExtraction", () => {
  it("asks every frame once and takes the reply it gets", async () => {
    const reply = { ok: false, reason: "unreadable" };
    const send = vi.fn(() => Promise.resolve(reply));
    expect(await requestExtraction(send)).toBe(reply);
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: EXTRACT_REQUEST });
  });

  it("asks the top frame to settle it when every frame stayed silent", async () => {
    const reply = { ok: false, reason: "noPuzzle" };
    for (const silence of [
      () => Promise.resolve(undefined),
      () => Promise.resolve(null),
      () => Promise.reject(new Error("The message port closed")),
    ]) {
      const send = vi
        .fn<(...args: unknown[]) => Promise<unknown>>()
        .mockImplementationOnce(silence)
        .mockResolvedValueOnce(reply);
      expect(await requestExtraction(send)).toBe(reply);
      expect(send).toHaveBeenLastCalledWith(
        { type: EXTRACT_REQUEST, settle: true },
        { frameId: 0 },
      );
    }
  });

  it("answers null where no content script runs", async () => {
    const send = () =>
      Promise.reject(new Error("Receiving end does not exist"));
    expect(await requestExtraction(send)).toBeNull();
  });
});
