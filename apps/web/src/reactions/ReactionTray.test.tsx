// The tray's stamps are 32 px squares, set small so the board stays the hero. On a phone they are
// touched, so each carries a 44 px tap box (hit-target-y, styles.css) that grows it up and down
// only, never over its neighbours, and moves nothing.
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

// The keycaps teach the keyboard's shortcuts, so a phone, with no keyboard to press them, does
// without: the `/` leader, its rule and the stamps' `!` and `?` hide where the only pointer is a
// finger and nothing hovers. A tablet with a keyboard case, or a laptop's touch screen, keeps them.
describe("the tray's keycap hints", () => {
  it("hide on a touch-only device and stay where a keyboard is plausible", () => {
    const html = renderToStaticMarkup(
      <ReactionTray
        options={DEFAULT_RESOLVED_REACTION_SET.options}
        onReact={() => {}}
      />,
    );
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    expect(css).toMatch(
      /@custom-variant touch-only \(@media \(hover: none\) and \(pointer: coarse\)\);/,
    );
    // Every keycap's wrapper, and the rule after the leader, wear the variant.
    const wrappers = [...html.matchAll(/<span([^>]*)><kbd/g)].map((m) => m[1]);
    const direct = DEFAULT_RESOLVED_REACTION_SET.options.filter(
      (o) => o.directKey !== undefined,
    );
    expect(wrappers).toHaveLength(1 + direct.length);
    for (const w of wrappers) expect(w).toContain("touch-only:hidden");
    const rule = /<span aria-hidden="true" class="([^"]*w-px[^"]*)"/.exec(html);
    expect(rule?.[1]).toContain("touch-only:hidden");
  });
});
