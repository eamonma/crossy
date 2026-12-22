// CORS for the API's browser callers (DESIGN.md §7): the main app and, on its own origin, the party
// TV (PROTOCOL.md §12b). CORS_ORIGIN is one origin, a comma-separated list, or `*`. A listed origin
// is echoed back, so each origin sees only itself; anything else gets no allow-origin at all.
// Matching is exact and ASCII (INV-1): no case folding.
import { describe, expect, it } from "vitest";
import { buildApp, corsAllowOrigin, corsOrigins } from "./app";
import type { AppDeps } from "./context";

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

describe("a conditional save from the web app (PROTOCOL.md section 12c)", () => {
  // Neither request reaches a database: a preflight ends in the CORS step and /health reads none.
  const app = buildApp({ corsOrigin: WEB } as unknown as AppDeps);
  const listed = (value: string | null): string[] =>
    (value ?? "").split(",").map((item) => item.trim().toLowerCase());

  it("a preflight allows PUT and the headers a conditional save sends", async () => {
    const res = await app.request("/studio/puzzles/any", {
      method: "OPTIONS",
      headers: {
        origin: WEB,
        "access-control-request-method": "PUT",
        "access-control-request-headers": "authorization,content-type,if-match",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(WEB);
    expect(listed(res.headers.get("access-control-allow-methods"))).toEqual(
      expect.arrayContaining(["get", "post", "put", "patch", "delete"]),
    );
    expect(listed(res.headers.get("access-control-allow-headers"))).toEqual(
      expect.arrayContaining([
        "authorization",
        "content-type",
        "if-match",
        "if-none-match",
        "idempotency-key",
      ]),
    );
  });

  it("an answer lets the web app read the ETag and how long to wait", async () => {
    const res = await app.request("/health", { headers: { origin: WEB } });
    expect(res.status).toBe(200);
    expect(listed(res.headers.get("access-control-expose-headers"))).toEqual(
      expect.arrayContaining(["etag", "retry-after"]),
    );
  });
});
