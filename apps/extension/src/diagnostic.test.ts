// Developer diagnostics: what a failure was, in the console only, never a secret. The UI says a
// catalog sentence (copy-catalog.md §8); this line keeps the code, status or provider text a
// developer needs, and nothing that could let someone act as the person.
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDiagnostic, warnDiagnostic } from "./diagnostic";

const JWT =
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1LTEiLCJyb2xlIjoiYXV0aGVudGljYXRlZCJ9.c2lnbmF0dXJlLWJ5dGVz";
const OPAQUE = "v1.MRjRfVzM2NjE2LWExYzQtNDk3Ny1hYjA2LTlkZWMzZTc0YjY";

afterEach(() => vi.restoreAllMocks());

describe("formatDiagnostic", () => {
  it("names the place and each detail, prefixed for a publisher's console", () => {
    expect(
      formatDiagnostic("nyt.extract", {
        reason: "unavailable",
        detail: "fetchStatus",
        status: 403,
      }),
    ).toBe(
      "[Crossy] nyt.extract: reason=unavailable detail=fetchStatus status=403",
    );
  });

  it("leaves out empty details", () => {
    expect(
      formatDiagnostic("signIn", {
        reason: "failed",
        error: null,
        description: undefined,
        status: "",
      }),
    ).toBe("[Crossy] signIn: reason=failed");
  });

  it("never emits a token, an authorization header, an email or a query string", () => {
    const line = formatDiagnostic("ingest", {
      message: `rejected Bearer ${JWT} for ana@example.com`,
      raw: JWT,
      opaque: `refresh ${OPAQUE}`,
      url: `https://api.crossy.party/auth/v1/callback?code=abc123&access_token=${JWT}#refresh_token=xyz`,
    });
    for (const secret of [JWT, OPAQUE, "ana@example.com", "abc123", "xyz"])
      expect(line).not.toContain(secret);
    expect(line).not.toMatch(/bearer\s+\S{8,}/i);
    expect(line).toContain("url=https://api.crossy.party/auth/v1/callback");
  });

  it("drops a detail whose name says it holds a credential or an address", () => {
    const line = formatDiagnostic("signIn", {
      accessToken: "short",
      refresh_token: "short",
      authorization: "short",
      email: "short",
      cookie: "short",
      reason: "failed",
    });
    expect(line).toBe("[Crossy] signIn: reason=failed");
  });

  it("caps a long value", () => {
    const line = formatDiagnostic("ingest", { message: "word ".repeat(200) });
    expect(line.length).toBeLessThan(260);
  });
});

describe("warnDiagnostic", () => {
  it("writes one line to the console as a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnDiagnostic("pill", { reason: "rejected", code: "DIAGRAMLESS" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "[Crossy] pill: reason=rejected code=DIAGRAMLESS",
    );
  });
});
