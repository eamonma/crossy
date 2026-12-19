// The Marquee as rendered (ENDGAME.md 5.9, ruling 55): the room's titles as credits in its head,
// the rarest first, each its name and who, the room's moment its name alone; on a phone the lead
// and +N. Each credit is a button that says what it plays.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { restingCredits } from "./credits";
import { DAILY, colorOf, nameOf } from "./fixture.test-util";
import { Marquee } from "./Marquee";

const credits = restingCredits(DAILY, false, nameOf, colorOf)!;
const html = renderToStaticMarkup(
  <Marquee credits={credits} onPlay={() => {}} playing={null} arrive={false} />,
);

describe("the Marquee (ruling 55)", () => {
  it("leads with the rarest: the playing order reversed", () => {
    const wide = html.slice(
      html.indexOf("data-wide"),
      html.indexOf("data-narrow"),
    );
    const at = (name: string) => wide.indexOf(`>${name}<`);
    expect(at("The closer")).toBeGreaterThan(-1);
    expect(at("The closer")).toBeLessThan(at("The hunt"));
    expect(at("The hunt")).toBeLessThan(at("The potluck"));
    expect(at("The seesaw")).toBeLessThan(at("The proofreader"));
  });

  it("names who beside each title, and nobody beside the room's own", () => {
    expect(html).toContain(">Bo and Cy<");
    expect(html).toContain(
      `aria-label="${Copy.endgame.reveal.marquee.item({ name: "The seesaw", people: "Bo and Cy" })}"`,
    );
    expect(html).toContain('aria-label="The hunt"');
    expect(html).toContain(Copy.endgame.reveal.marquee.play);
  });

  it("on a phone shows the lead and +N", () => {
    const narrow = html.slice(html.indexOf("data-narrow"));
    expect(narrow).toContain(">The closer<");
    expect(narrow).not.toContain(">The hunt<");
    expect(narrow).toContain(
      `>${Copy.endgame.reveal.marquee.more({ count: 4 })}<`,
    );
    expect(narrow).toContain(
      Copy.endgame.reveal.marquee.moreLabel({ count: 4 }),
    );
  });

  it("is not there for a room with no titles", () => {
    expect(
      renderToStaticMarkup(
        <Marquee
          credits={[]}
          onPlay={() => {}}
          playing={null}
          arrive={false}
        />,
      ),
    ).toBe("");
  });
});
