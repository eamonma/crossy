// The catalog's words in a server-rendered page (docs/design/copy-catalog.md §8, "Pages the servers
// render"): catalog text is plain text, so it is escaped as text; an arg is caller data, escaped as
// the pages always escaped it (escapeXml), then optionally wrapped in markup the page owns.
import { escapeXml } from "@crossy/share-card";
import { describe, expect, it } from "vitest";
import { htmlMessage, htmlText } from "./html";

describe("htmlText: a catalog string as HTML text", () => {
  it("escapes the characters that end text or a double-quoted attribute", () => {
    expect(htmlText(`Ben & Jerry's <b>"quoted"</b>`)).toBe(
      "Ben &amp; Jerry's &lt;b&gt;&quot;quoted&quot;&lt;/b&gt;",
    );
  });

  it("leaves an apostrophe alone, so English with contractions renders as it always has", () => {
    expect(htmlText("This share link isn't available")).toBe(
      "This share link isn't available",
    );
  });
});

describe("htmlMessage: a catalog message with args as HTML", () => {
  const sentence = (a: { title: string }): string => `${a.title}: the board`;

  it("escapes an arg exactly as escapeXml does", () => {
    const hostile = `<script>alert(1)</script>"&'`;
    expect(htmlMessage(sentence, { title: hostile })).toBe(
      `${escapeXml(hostile)}: the board`,
    );
  });

  it("escapes the message's own words as text, apart from its args", () => {
    const translated = (a: { title: string }): string =>
      `<i>${a.title}</i> & co`;
    expect(htmlMessage(translated, { title: "A&W" })).toBe(
      "&lt;i&gt;A&amp;W&lt;/i&gt; &amp; co",
    );
  });

  it("wraps an escaped arg in the page's markup, and only that arg", () => {
    const line = (a: { code: string }): string => `Join with ${a.code}.`;
    expect(
      htmlMessage(
        line,
        { code: "<AB>" },
        { code: (e) => `<strong>${e}</strong>` },
      ),
    ).toBe("Join with <strong>&lt;AB&gt;</strong>.");
  });

  it("finds an arg the message moved or repeated, the way a translation may", () => {
    const moved = (a: { title: string }): string => `«${a.title}» (${a.title})`;
    expect(htmlMessage(moved, { title: "<x>" })).toBe(
      "«&lt;x&gt;» (&lt;x&gt;)",
    );
  });
});
