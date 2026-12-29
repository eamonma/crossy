import { describe, expect, it } from "vitest";
import {
  buildAuthorizeUrl,
  extractCode,
  isSignInMethod,
  signInMethodOf,
} from "./flow";

const REDIRECT = "https://abcdefghijklmnop.chromiumapp.org/";

describe("buildAuthorizeUrl", () => {
  it("targets /auth/v1/authorize with provider, redirect_to, and the S256 challenge", () => {
    const url = new URL(
      buildAuthorizeUrl(
        "https://api.crossy.party",
        "discord",
        REDIRECT,
        "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      ),
    );
    expect(url.origin).toBe("https://api.crossy.party");
    expect(url.pathname).toBe("/auth/v1/authorize");
    expect(url.searchParams.get("provider")).toBe("discord");
    expect(url.searchParams.get("redirect_to")).toBe(REDIRECT);
    expect(url.searchParams.get("code_challenge")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
    // Lowercase to match supabase-js byte for byte.
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
  });

  it("carries the apple provider through unchanged", () => {
    const url = new URL(
      buildAuthorizeUrl("https://api.crossy.party", "apple", REDIRECT, "c"),
    );
    expect(url.searchParams.get("provider")).toBe("apple");
  });
});

describe("provider names (the boundary with Supabase)", () => {
  it("asks for Hisbaan by Supabase's id for it", () => {
    const url = new URL(
      buildAuthorizeUrl("https://api.crossy.party", "hisbaan", REDIRECT, "c"),
    );
    expect(url.searchParams.get("provider")).toBe("custom:hisbaan");
  });

  it("reads Supabase's names back as ours, and nothing else", () => {
    expect(signInMethodOf("custom:hisbaan")).toBe("hisbaan");
    expect(signInMethodOf("email")).toBe("email");
    for (const other of ["hisbaan", "toString", "", null, undefined])
      expect(signInMethodOf(other)).toBeNull();
  });

  it("accepts a stored name only when it is one of the four", () => {
    for (const method of ["discord", "apple", "hisbaan", "email"])
      expect(isSignInMethod(method)).toBe(true);
    for (const other of ["custom:hisbaan", "toString", 1, null])
      expect(isSignInMethod(other)).toBe(false);
  });
});

describe("extractCode", () => {
  it("pulls ?code= out of the captured redirect", () => {
    const out = extractCode(`${REDIRECT}?code=a1b2c3`);
    expect(out).toEqual({ ok: true, code: "a1b2c3" });
  });

  // The provider's own prose (error_description) is never shown: the popup owns the words
  // (copy-catalog.md §9). It is kept for the worker's console only (diagnostic.ts).
  it("fails on an error in the query, keeping the provider's code and text for the console", () => {
    const out = extractCode(
      `${REDIRECT}?error=access_denied&error_description=User+refused`,
    );
    expect(out).toEqual({
      ok: false,
      error: "access_denied",
      description: "User refused",
    });
  });

  it("fails on an error carried in the fragment", () => {
    const out = extractCode(
      `${REDIRECT}#error=server_error&error_description=Provider+down`,
    );
    expect(out).toEqual({
      ok: false,
      error: "server_error",
      description: "Provider down",
    });
  });

  it("fails on a bare error code, and on a redirect with no code at all", () => {
    expect(extractCode(`${REDIRECT}?error=access_denied`)).toEqual({
      ok: false,
      error: "access_denied",
      description: null,
    });
    expect(extractCode(REDIRECT)).toEqual({
      ok: false,
      error: null,
      description: null,
    });
  });

  it("rejects an unparseable redirect", () => {
    expect(extractCode("not a url")).toEqual({
      ok: false,
      error: "unparseableRedirect",
      description: null,
    });
  });
});
