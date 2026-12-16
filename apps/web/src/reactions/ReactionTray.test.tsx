// The tray's stamps are 32 px squares, set small so the board stays the hero. On a phone they are
// touched, so each carries a 44 px tap box (hit-target-y, styles.css) that grows it up and down
// only, never over its neighbours, and moves nothing.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReactionTray } from "./ReactionTray";
import { DEFAULT_RESOLVED_REACTION_SET } from "./reactionSet";

describe("the tray's stamps", () => {
  it("each takes a 44 px touch", () => {
    const html = renderToStaticMarkup(
      <ReactionTray
        options={DEFAULT_RESOLVED_REACTION_SET.options}
        onReact={() => {}}
      />,
    );
    const stamps = html.match(/<button[^>]*>/g) ?? [];
    expect(stamps).toHaveLength(DEFAULT_RESOLVED_REACTION_SET.options.length);
    for (const stamp of stamps) expect(stamp).toContain("hit-target-y");
  });
});
