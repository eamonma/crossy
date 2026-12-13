// The room's toolbar on a phone, in a finished room: nothing in the row overlaps anything
// else, at 320 to 430 px wide, in the worst room the endgame lab has (eight people, the
// longest names, a clock past an hour). Every finished room wears this toolbar (GameToolbar),
// the endgame and today's post-game alike, so the lab's room stands in for all of them; the
// endgame spec checks a real finished room's row too. No backend: the built client's
// `?demo=endgame` lab, served as static files.
//
// What yields, in order: the title truncates, the faces drop to three (two under 360px)
// plus "+n", and the Solved pill keeps only its check. The time never yields.

import { chromium, expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { serveWeb } from "./harness";
import { expectToolbarClear } from "./toolbar";

let browser: Browser;
let web: Awaited<ReturnType<typeof serveWeb>>;

test.beforeAll(async () => {
  web = await serveWeb();
  browser = await chromium.launch();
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
      await expect(header.locator("[data-slot=badge]").nth(1)).toContainText(
        "Solved",
      );

      await expectToolbarClear(page, width);

      // The faces yield to fewer, never to none: two under 360px, three above, the rest a +n.
      const faces = width < 360 ? 2 : 3;
      const presence = header.locator("[data-part=presence]");
      await expect(presence.locator("[data-slot=avatar]:visible")).toHaveCount(
        faces,
      );
      // Every tier's count is in the markup; only the one for this width is drawn.
      expect((await presence.innerText()).match(/\+\d+/g)).toEqual([
        `+${8 - faces}`,
      ]);
      await context.close();
    });
  }
}
