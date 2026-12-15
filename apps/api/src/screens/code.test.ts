// The pairing code reader (PROTOCOL.md section 12b "Reading a code") against the `code` group of
// vectors/party/seat.json, plus the code minter's alphabet and length. INV-1: every case maps
// a-z to A-Z and nothing else, so a long s, a fullwidth letter and a no-break space all fail.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SCREEN_CODE_ALPHABET,
  SCREEN_CODE_LENGTH,
  SCREEN_CODE_PATTERN,
} from "@crossy/protocol";
import { mintScreenCode, readScreenCode } from "./code";

interface CodeCase {
  readonly name: string;
  readonly when: { readonly code?: string };
  readonly then: { readonly code: string } | { readonly invalid: true };
}

const here = dirname(fileURLToPath(import.meta.url));
const cases = (
  JSON.parse(
    readFileSync(resolve(here, "../../../../vectors/party/seat.json"), "utf8"),
  ) as CodeCase[]
).filter((c) => c.when.code !== undefined);

describe("vectors/party/seat.json §12b code: the API reads a code by the one rule (INV-1)", () => {
  it("has code cases", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  for (const c of cases) {
    it(c.name, () => {
      const read = readScreenCode(c.when.code!);
      expect(read === null ? { invalid: true } : { code: read }).toEqual(
        c.then,
      );
    });
  }

  it("INV-1: an http scheme is matched ASCII-only, either case", () => {
    expect(readScreenCode("HTTPS://crossy.example/tv/abc347")).toBe("ABC347");
    expect(readScreenCode("Http://crossy.example/tv/ABC347")).toBe("ABC347");
    // A long s in the scheme is not an s: not a link, and not a code either.
    expect(readScreenCode("httpſ://crossy.example/tv/ABC347")).toBeNull();
  });

  it("reads a link's one segment only: no empty segment, no trailing slash, no host-only link", () => {
    expect(readScreenCode("https://crossy.example/tv/")).toBeNull();
    expect(readScreenCode("https://crossy.example/tv/ABC347/")).toBeNull();
    expect(readScreenCode("https://crossy.example")).toBeNull();
    expect(readScreenCode("https://crossy.example/tv/ABC-347")).toBe("ABC347");
  });
});

describe("mintScreenCode draws six of the 28-character alphabet (PROTOCOL.md section 12b)", () => {
  it("always yields a canonical code, and uses the whole alphabet", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i += 1) {
      const code = mintScreenCode();
      expect(code).toHaveLength(SCREEN_CODE_LENGTH);
      expect(code).toMatch(SCREEN_CODE_PATTERN);
      expect(readScreenCode(code)).toBe(code);
      for (const ch of code) seen.add(ch);
    }
    expect([...seen].sort().join("")).toBe(
      [...SCREEN_CODE_ALPHABET].sort().join(""),
    );
  });
});
