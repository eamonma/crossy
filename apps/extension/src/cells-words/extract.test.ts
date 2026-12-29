import { describe, expect, it, vi } from "vitest";
import { fetchCellsWords, parseCellsWords } from "./extract";
import { syntheticCellsWords, syntheticCellsWordsResponse } from "./fixtures";

const unreadable = (detail: string) => ({
  ok: false,
  reason: "unreadable",
  detail,
});

describe("parseCellsWords", () => {
  it("hands the document over verbatim (D21: extraction-only)", () => {
    expect(parseCellsWords(syntheticCellsWordsResponse)).toEqual({
      ok: true,
      document: syntheticCellsWords,
    });
  });

  it("reads an empty body as the site not sending a crossword", () => {
    for (const body of ["", " \n"])
      expect(parseCellsWords(body)).toEqual({
        ok: false,
        reason: "unavailable",
        detail: "emptyBody",
      });
  });

  it("rejects a response that is not JSON, or not an object", () => {
    expect(parseCellsWords("<html></html>")).toEqual(
      unreadable("responseNotJson"),
    );
    expect(parseCellsWords("null")).toEqual(unreadable("responseNotObject"));
    expect(parseCellsWords('"nope"')).toEqual(unreadable("responseNotObject"));
  });

  it("rejects an object without a width, a cells array and a words array", () => {
    for (const body of [
      "[]",
      '{"cells":[],"words":[]}',
      '{"width":"2","cells":[],"words":[]}',
      '{"width":2,"cells":{},"words":[]}',
      '{"width":2,"cells":[]}',
    ])
      expect(parseCellsWords(body), body).toEqual(
        unreadable("responseNotCellsWords"),
      );
  });
});

describe("fetchCellsWords", () => {
  const URL_SEEN = "https://puzzles.example/seen?by=page";

  it("repeats exactly the URL it is given, with credentials omitted (D21)", async () => {
    const send = vi.fn(() =>
      Promise.resolve(new Response(syntheticCellsWordsResponse)),
    );
    expect(await fetchCellsWords(URL_SEEN, send)).toEqual({
      ok: true,
      document: syntheticCellsWords,
    });
    expect(send).toHaveBeenCalledExactlyOnceWith(URL_SEEN, {
      credentials: "omit",
    });
  });

  it("reports a bad status, an empty 200 and a failed fetch as unavailable", async () => {
    expect(
      await fetchCellsWords(URL_SEEN, () =>
        Promise.resolve(new Response("no", { status: 503 })),
      ),
    ).toEqual({
      ok: false,
      reason: "unavailable",
      detail: "fetchStatus",
      status: 503,
    });
    expect(
      await fetchCellsWords(URL_SEEN, () => Promise.resolve(new Response(""))),
    ).toEqual({ ok: false, reason: "unavailable", detail: "emptyBody" });
    expect(
      await fetchCellsWords(URL_SEEN, () => Promise.reject(new TypeError())),
    ).toEqual({ ok: false, reason: "unavailable", detail: "fetchFailed" });
  });
});
