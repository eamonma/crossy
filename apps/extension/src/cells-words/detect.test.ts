import { describe, expect, it } from "vitest";
import { isPuzzleRequest, latestPuzzleRequest } from "./detect";

const HOST = "https://games-service-prod.site.aws.wapo.pub";
const day = (d: string) => `${HOST}/crossword/levels/daily/2026/12/${d}`;

describe("isPuzzleRequest", () => {
  it("accepts the dated puzzle request the page makes", () => {
    expect(isPuzzleRequest(day("28"))).toBe(true);
  });

  it("rejects lookalike hosts, other ports and embedded credentials", () => {
    const path = "/crossword/levels/daily/2026/12/28";
    for (const origin of [
      `${HOST}.evil.com`,
      `${HOST}:8443`,
      "https://evil-games-service-prod.site.aws.wapo.pub",
      "https://x.games-service-prod.site.aws.wapo.pub",
      "https://site.aws.wapo.pub",
      "https://user:pw@games-service-prod.site.aws.wapo.pub",
      "https://games-service-prod.site.aws.wapo.pub@evil.com",
    ])
      expect(isPuzzleRequest(origin + path), origin).toBe(false);
    expect(isPuzzleRequest(`https://evil.com/?u=${day("28")}`)).toBe(false);
  });

  it("rejects other paths on the host", () => {
    for (const path of [
      "/crossword/levels/daily",
      "/crossword/levels/daily/2026/12",
      "/crossword/levels/daily/2026/12/28/extra",
      "/crossword/levels/daily/2026/1/2",
      "/x/crossword/levels/daily/2026/12/28",
      "/sudoku/levels/daily/2026/12/28",
    ])
      expect(isPuzzleRequest(HOST + path), path).toBe(false);
  });

  it("rejects non-https and non-URL input", () => {
    expect(isPuzzleRequest(day("28").replace("https:", "http:"))).toBe(false);
    expect(isPuzzleRequest("not a url")).toBe(false);
  });
});

describe("latestPuzzleRequest", () => {
  it("takes the request that started last, whatever order the entries come in", () => {
    expect(
      latestPuzzleRequest([
        { name: day("27"), startTime: 10 },
        { name: day("28"), startTime: 30 },
        { name: day("26"), startTime: 20 },
        { name: "https://ads.example/pixel", startTime: 99 },
      ]),
    ).toEqual({ name: day("28"), startTime: 30 });
  });

  it("answers null when no entry is a puzzle request", () => {
    expect(latestPuzzleRequest([])).toBeNull();
    expect(
      latestPuzzleRequest([{ name: `${HOST}/other`, startTime: 1 }]),
    ).toBeNull();
  });
});

describe("the extension's own repeat in the page's timing (D21)", () => {
  const day = (n: number, startTime: number) => ({
    name: `https://games-service-prod.site.aws.wapo.pub/crossword/levels/daily/2026/12/${n}`,
    startTime,
  });
  const repeat = { name: day(27, 0).name, page: 1, from: 20, until: 30 };

  it("does not count as the page's latest request", () => {
    expect(
      latestPuzzleRequest([day(27, 1), day(28, 10), day(27, 20)], [repeat]),
    ).toEqual(day(28, 10));
  });

  it("excuses one entry, so the page may come back to that date", () => {
    expect(
      latestPuzzleRequest([day(27, 25), day(28, 10), day(27, 20)], [repeat]),
    ).toEqual(day(27, 25));
    // A browser that never reports our repeat: a later page request still counts.
    expect(
      latestPuzzleRequest([day(27, 1), day(28, 10), day(27, 40)], [repeat]),
    ).toEqual(day(27, 40));
  });

  it("never excuses the page's own request when a coarse clock ties the two", () => {
    expect(
      latestPuzzleRequest([day(27, 20)], [{ ...repeat, page: 20 }]),
    ).toEqual(day(27, 20));
  });
});
