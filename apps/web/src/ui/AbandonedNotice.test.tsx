// The abandoned room's one plain line (RETHINK.md R10: terminal and quiet, one line), the lexicon
// sentence every client prints (EXPERIENCE.md section 5): room.ended in copy/room.yaml.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AbandonedNotice } from "./AbandonedNotice";
import { showsAbandonedNotice } from "./terminalRoom";

describe("the abandoned notice (R10; iOS and Android RoomTerminal.abandonedNotice)", () => {
  it("shows only on an abandoned room", () => {
    expect(showsAbandonedNotice("abandoned")).toBe(true);
    expect(showsAbandonedNotice("ongoing")).toBe(false);
    expect(showsAbandonedNotice("completed")).toBe(false);
  });

  it("renders room.ended as polite status text, at every width (no responsive hide)", () => {
    const html = renderToStaticMarkup(<AbandonedNotice />);
    expect(html).toContain(Copy.room.ended);
    expect(html).toContain('role="status"');
    expect(html).not.toMatch(/\b(md:hidden|hidden)\b/);
  });
});
