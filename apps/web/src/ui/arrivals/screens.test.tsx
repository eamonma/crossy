// The arrival screens' markup: the Quiet Alcove puts New game under him, the Lost Plinth is one
// component for the standalone page and the in-panel card, its buttons full 44 px tap targets
// and no raw address on it, and the chrome's mark gives way while he is on the page (one
// Crosstopher per screen, docs/design/brand.md).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { ThemeProvider } from "../useTheme";
import { Logo } from "../primitives";
import { LostPlinth } from "./LostPlinth";
import { QuietAlcove } from "./QuietAlcove";

function render(node: React.ReactNode): string {
  return renderToStaticMarkup(<ThemeProvider>{node}</ThemeProvider>);
}

/** Every <button> and <a> in the markup, with its class list. */
function controls(html: string): { tag: string; cls: string }[] {
  return Array.from(
    html.matchAll(/<(button|a)\b[^>]*?class="([^"]*)"/g),
    (m) => ({ tag: m[1]!, cls: m[2]! }),
  );
}

/** A class list that holds the control at 44 px or more on every pointer. */
const TAP = /(^|\s)(h-11|h-12|min-h-11|min-h-12|size-11|h-\[3rem\])(\s|$)/;

describe("the Quiet Alcove", () => {
  it("says the rooms list is empty and offers New game under him, a full tap target", () => {
    const html = render(<QuietAlcove onStart={vi.fn()} />);
    expect(html).toContain('data-arrival="empty"');
    expect(html).toContain(Copy.rooms.empty.replace(/'/g, "&#x27;"));
    expect(html).toContain(Copy.shell.nav.newGame);
    const buttons = controls(html);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.cls).toMatch(TAP);
  });
});

describe("the Lost Plinth", () => {
  const retry = { label: Copy.join.failed.retry, onClick: vi.fn() };
  const back = { label: Copy.join.failed.back, onClick: vi.fn() };

  it("as a page: the heading is the page's, the header is the wordmark alone, and every control is a full tap target", () => {
    const html = render(
      <LostPlinth
        kind="error"
        title={Copy.join.failed.title}
        body={Copy.common.errors.unknown}
        retry={retry}
        back={back}
        page={{ onHome: vi.fn() }}
      />,
    );
    expect(html).toContain('data-lost-frame="page"');
    expect(html).toContain('data-lost="error"');
    expect(html).toMatch(/<h1[^>]*>This room won/);
    expect(html).toContain(Copy.join.failed.retry);
    expect(html).toContain(Copy.join.failed.back);
    // The header carries no flat mark: he is already on the page.
    const header = /<header[\s\S]*?<\/header>/.exec(html)![0];
    expect(header).not.toContain('role="img"');
    expect(html).toContain(Copy.common.legal.terms);
    const all = controls(html);
    expect(all.length).toBeGreaterThanOrEqual(4);
    for (const c of all) expect(c.cls, c.tag).toMatch(TAP);
  });

  it("as a page with nothing to retry: Back to start leads alone", () => {
    const html = render(
      <LostPlinth
        kind="notFound"
        title={Copy.join.failed.title}
        body={Copy.join.error.notFound}
        back={back}
        page={{ onHome: vi.fn() }}
      />,
    );
    expect(html).not.toContain(Copy.join.failed.retry);
    expect(html).toContain(Copy.join.failed.back);
  });

  it("never prints the room's address", () => {
    const html = render(
      <LostPlinth
        kind="notFound"
        title={Copy.join.failed.title}
        body={Copy.join.error.notFound}
        back={back}
        page={{ onHome: vi.fn() }}
      />,
    );
    expect(html).not.toContain("/game/");
  });

  it("in a panel: a card under the panel's own heading, with no page chrome around it", () => {
    const html = render(
      <LostPlinth
        kind="offline"
        title={Copy.rooms.loadFailed}
        retry={{ label: Copy.rooms.retry, onClick: vi.fn() }}
      />,
    );
    expect(html).toContain('data-lost-frame="panel"');
    expect(html).not.toContain("<h1");
    expect(html).toMatch(/<h2[^>]*>Couldn/);
    expect(html).not.toContain("<header");
    expect(html).not.toContain("<footer");
    const all = controls(html);
    expect(all).toHaveLength(1);
    expect(all[0]!.cls).toMatch(TAP);
  });
});

describe("the chrome's mark", () => {
  it("is the flat asleep mark by default, and the wordmark alone when he is on the page", () => {
    expect(renderToStaticMarkup(<Logo />)).toContain('role="img"');
    const bare = renderToStaticMarkup(<Logo mark={false} />);
    expect(bare).not.toContain('role="img"');
    expect(bare).toContain(Copy.common.appName);
  });
});
