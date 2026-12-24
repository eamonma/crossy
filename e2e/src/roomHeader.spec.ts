// The room's toolbar on a phone, in a finished room: nothing in the row overlaps anything
// else, at 320 to 430 px wide, in the worst room the endgame lab has (eight people, the
// longest names, a clock past an hour). Every finished room wears this toolbar (GameToolbar),
// the endgame and today's post-game alike, so the lab's room stands in for all of them; the
// endgame spec checks a real finished room's row too. No backend: the built client's
// `?demo=endgame` lab, served as static files.
//
// What yields, in order: the title truncates, the group (everyone but you) drops to two faces
// plus "+n", and the solved slot shortens to Share. The time never yields, and your square
// holds the far right.

import { expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED } from "./settle";
import { expectToolbarClear } from "./toolbar";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await launchBrowser();
});

test.afterAll(async () => {
  await browser?.close();
  await web?.close();
});

const FORTY = "The Saturday Stumper from the Newsday ar";

for (const title of ["", FORTY]) {
  for (const width of [320, 360, 390, 430]) {
    test(`a solved room's toolbar at ${width} px${title === "" ? "" : " with a 40 character name"}: no two parts overlap and the time is whole`, async () => {
      expect(FORTY).toHaveLength(40);
      const context = await browser.newContext({
        ...PINNED,
        viewport: { width, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      const query = new URLSearchParams({
        demo: "endgame",
        room: "seven",
        time: String(1 * 3600 + 23 * 60 + 45),
      });
      if (title !== "") query.set("title", title);
      await page.goto(`${web.url}/?${query.toString()}`);
      const header = page.locator("header").first();
      await expect(header).toContainText("1:23:45");
      await expect(header.locator("[data-part=clock]")).toHaveAttribute(
        "aria-label",
        /Solved/,
      );

      await expectToolbarClear(page, width);

      // The group yields to fewer faces, never to none: two on a phone, the rest a +n. You are
      // not in it: eight people, seven others.
      const faces = 2;
      const presence = header.locator("[data-part=presence]");
      await expect(presence.locator("[data-slot=avatar]:visible")).toHaveCount(
        faces,
      );
      // Every tier's count is in the markup; only the one for this width is drawn.
      expect((await presence.innerText()).match(/\+\d+/g)).toEqual([
        `+${7 - faces}`,
      ]);
      await expect(
        header.locator("[data-part=self] [data-shape=square]"),
      ).toHaveCount(1);
      await context.close();
    });
  }
}
