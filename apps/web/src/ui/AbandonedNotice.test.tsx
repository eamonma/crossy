// The abandoned room's one plain line (RETHINK.md R10: terminal and quiet, one line). The words are
// the lexicon sentence iOS and Android already print (EXPERIENCE.md section 5; iOS and Android
// RoomTerminal.abandonedNotice), verbatim, so the three clients say the same thing.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AbandonedNotice } from "./AbandonedNotice";
import { ABANDONED_NOTICE, showsAbandonedNotice } from "./terminalRoom";

describe("the abandoned notice (R10; iOS and Android RoomTerminal.abandonedNotice)", () => {
  it("says the lexicon sentence verbatim", () => {
    expect(ABANDONED_NOTICE).toBe("The host ended this game");
  });

  it("shows only on an abandoned room", () => {
    expect(showsAbandonedNotice("abandoned")).toBe(true);
    expect(showsAbandonedNotice("ongoing")).toBe(false);
    expect(showsAbandonedNotice("completed")).toBe(false);
  });

  it("renders the one line as polite status text, at every width (no responsive hide)", () => {
    const html = renderToStaticMarkup(<AbandonedNotice />);
    expect(html).toContain("The host ended this game");
    expect(html).toContain('role="status"');
    expect(html).not.toMatch(/\b(md:hidden|hidden)\b/);
  });
});
