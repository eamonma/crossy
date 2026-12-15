// Front row on the TV: the lobby's still in the board's cool light, the finish's gold one laid over
// it and cross-faded in as the bloom lands. Each still is offered at the 1080p column's width and
// at 2x for a 4K TV, so the screen picks the one its pixels need.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FrontRow } from "./FrontRow";

const imgs = (html: string): string[] => html.match(/<img[^>]*>/g) ?? [];

describe("FrontRow", () => {
  it("lays the gold still over the cool one, each at 1x and 2x of the column", () => {
    const [cool, gold] = imgs(
      renderToStaticMarkup(<FrontRow light="cool" enter={false} />),
    );
    expect(cool).toMatch(/front-row-lobby-400[^ ]*\.webp 400w/);
    expect(cool).toMatch(/front-row-lobby-800[^ ]*\.webp 800w/);
    expect(gold).toMatch(/front-row-finish-400[^ ]*\.webp 400w/);
    expect(gold).toMatch(/front-row-finish-800[^ ]*\.webp 800w/);
    // Sized to the column's 25 TV units, so a 4K TV at any pixel ratio takes the 2x.
    expect(cool).toContain(
      'sizes="calc(min(100vw / 120, 100dvh / 67.5) * 25)"',
    );
  });

  it("shows the gold still only once the board's light is gold", () => {
    const [, coolGold] = imgs(
      renderToStaticMarkup(<FrontRow light="cool" enter={false} />),
    );
    const [, goldGold] = imgs(
      renderToStaticMarkup(<FrontRow light="gold" enter={false} />),
    );
    expect(coolGold).not.toContain("data-on");
    expect(goldGold).toContain('data-on="true"');
  });

  it("is decoration: the room's name beside him says where you are", () => {
    const html = renderToStaticMarkup(<FrontRow light="cool" enter />);
    expect(html).toContain('aria-hidden="true"');
    for (const img of imgs(html)) expect(img).toContain('alt=""');
    expect(html).toContain('data-enter="true"');
  });
});
