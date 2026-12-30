import { describe, expect, it } from "vitest";
import { escapeXml } from "./text";

describe("escapeXml (every display string crosses it exactly once)", () => {
  it("escapes the five XML metacharacters", () => {
    expect(escapeXml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&apos;");
  });

  it("leaves plain text untouched", () => {
    expect(escapeXml("Ada Lovelace")).toBe("Ada Lovelace");
  });
});
