// CORS for the API's browser callers (DESIGN.md §7): the main app and, on its own origin, the party
// TV (PROTOCOL.md §12b). CORS_ORIGIN is one origin, a comma-separated list, or `*`. A listed origin
// is echoed back, so each origin sees only itself; anything else gets no allow-origin at all.
// Matching is exact and ASCII (INV-1): no case folding.
import { describe, expect, it } from "vitest";
import { corsAllowOrigin, corsOrigins } from "./app";

const WEB = "https://crossy.party";
const TV = "https://tv.crossy.party";

describe("corsOrigins", () => {
  it("reads one origin, a list, and drops blanks, spaces and a trailing slash", () => {
    expect(corsOrigins(WEB)).toEqual([WEB]);
    expect(corsOrigins(`${WEB}, ${TV}/ ,,`)).toEqual([WEB, TV]);
    expect(corsOrigins("")).toEqual([]);
  });
});

describe("corsAllowOrigin", () => {
  it("echoes a listed origin, the TV's included", () => {
    const list = corsOrigins(`${WEB},${TV}`);
    expect(corsAllowOrigin(list, WEB)).toBe(WEB);
    expect(corsAllowOrigin(list, TV)).toBe(TV);
  });

  it("allows nothing for an origin that is not listed, or none", () => {
    const list = corsOrigins(`${WEB},${TV}`);
    expect(corsAllowOrigin(list, "https://evil.example")).toBeNull();
    expect(corsAllowOrigin(list, undefined)).toBeNull();
  });

  it("INV-1: compares exactly, with no case folding", () => {
    expect(corsAllowOrigin([WEB], "https://CROSSY.party")).toBeNull();
  });

  it("keeps `*` as any origin", () => {
    expect(corsAllowOrigin(["*"], "https://anything.example")).toBe("*");
    expect(corsAllowOrigin(["*"], undefined)).toBe("*");
  });
});
