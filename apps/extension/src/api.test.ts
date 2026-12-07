// postPuzzle outcome mapping (PROTOCOL.md section 12; dedup D23). The global fetch is stubbed,
// so this exercises the status-to-outcome logic with no network. The load-bearing case is the
// 200 duplicate: the extension re-posts today's puzzle on every visit, so a re-post must resolve
// to success on the existing row exactly like a fresh 201, ignoring the `duplicate` marker.
import { afterEach, describe, expect, it, vi } from "vitest";
import { postPuzzle } from "./api";
import type { Envelope } from "./envelope";

const ENVELOPE: Envelope = { format: "guardian", document: {} };

function mockFetch(status: number, body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify(body), { status })),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("postPuzzle (PROTOCOL.md section 12; dedup D23)", () => {
  it("treats a 201 fresh insert as success, keyed on puzzleId", async () => {
    mockFetch(201, { puzzleId: "p-1", puzzle: { rows: 3 } });
    const out = await postPuzzle("https://api.test", "tok", ENVELOPE);
    expect(out).toEqual({ ok: true, puzzleId: "p-1" });
  });

  it("treats a 200 duplicate as success identically, ignoring the marker (D23)", async () => {
    mockFetch(200, {
      puzzleId: "p-existing",
      puzzle: { rows: 3 },
      duplicate: true,
    });
    const out = await postPuzzle("https://api.test", "tok", ENVELOPE);
    expect(out).toEqual({ ok: true, puzzleId: "p-existing" });
  });

  it("keeps a named rejection's code and drops its prose: the extension owns the words (copy-catalog.md §9)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFetch(422, { error: "REBUS_TOO_LONG", message: "cell too long" });
    const out = await postPuzzle("https://api.test", "tok", ENVELOPE);
    expect(out).toEqual({ ok: false, code: "REBUS_TOO_LONG" });
    // The prose goes to the console only, with the status, for a developer.
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      "[Crossy] ingest: status=422 code=REBUS_TOO_LONG message=cell too long",
    );
  });

  it("logs the host it could not reach, never the token, and still throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("fetch failed"))),
    );
    await expect(
      postPuzzle("https://api.test", "secret-token", ENVELOPE),
    ).rejects.toThrow("fetch failed");
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      "[Crossy] ingest: reason=unreachable url=https://api.test/puzzles",
    );
  });

  it("falls back to a status-coded failure on an unexpected response", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFetch(500, {});
    const out = await postPuzzle("https://api.test", "tok", ENVELOPE);
    expect(out).toEqual({ ok: false, code: "HTTP_500" });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      "[Crossy] ingest: status=500 code=HTTP_500",
    );
  });
});
