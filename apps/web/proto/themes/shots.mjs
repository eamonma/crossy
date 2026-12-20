/* global process, console, document, MouseEvent */
// Stills of every theme for the review page: the solving room at 390 and 1280 wide, the rooms
// list and Settings at 1280, day and night. Needs the dev server (`npx vite --port 5199` in apps/web).
// Run through the heavy queue:
//   ~/.claude/skills/ea-heavy/scripts/heavy.sh node apps/web/proto/themes/shots.mjs <outdir> [ids]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(here, "../../../../e2e/package.json"));
const { chromium } = require("@playwright/test");

const BASE = process.env.PROTO_BASE ?? "http://localhost:5199";
const out = resolve(process.argv[2] ?? "theme-swatches");
const only = process.argv[3]?.split(",");
mkdirSync(out, { recursive: true });

const THEMES = [
  ["studio", false],
  ["pink", false],
  ["newsprint", false],
  ["library", false],
  ["mono", false],
  ["blueprint", false],
  ["travertine", false],
  ["dusk", true],
  ["contrast", false],
].filter(([id]) => !only || only.includes(id));

const SHOTS = [
  {
    name: "room-390",
    screen: "room",
    viewport: { width: 390, height: 844 },
    mobile: true,
  },
  { name: "room-1280", screen: "room", viewport: { width: 1280, height: 860 } },
  {
    name: "rooms-1280",
    screen: "rooms",
    viewport: { width: 1280, height: 860 },
  },
  {
    name: "settings-1280",
    screen: "settings",
    viewport: { width: 1280, height: 860 },
  },
];

const browser = await chromium.launch();
const errors = [];
try {
  for (const [id, nightOnly] of THEMES)
    for (const mode of nightOnly ? ["dark"] : ["light", "dark"])
      for (const shot of SHOTS) {
        const context = await browser.newContext({
          viewport: shot.viewport,
          deviceScaleFactor: 2,
          isMobile: shot.mobile === true,
          hasTouch: shot.mobile === true,
          reducedMotion: "reduce",
        });
        const page = await context.newPage();
        page.on("pageerror", (e) =>
          errors.push(`${id} ${mode} ${shot.name}: ${e.message}`),
        );
        await page.goto(
          `${BASE}/proto-themes.html?theme=${id}&mode=${mode}&screen=${shot.screen}&chrome=0`,
        );
        await page.evaluate(() => document.fonts.ready);
        if (shot.screen === "room") {
          await page.waitForSelector("svg rect[stroke='var(--stroke)']", {
            timeout: 15000,
          });
          // Select 35-Across ("With 49-Across, ..."): your word, the crossing and a cross-reference.
          await page.evaluate(() => {
            const label = [...document.querySelectorAll("svg text")].find(
              (t) =>
                t.textContent === "35" &&
                t.getAttribute("fill") === "var(--clue-number)",
            );
            const rect = label?.parentElement?.querySelector("rect");
            rect?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          });
          await page.waitForTimeout(400);
        } else {
          await page.waitForTimeout(1200);
        }
        await page.mouse.move(0, 0);
        await page.screenshot({
          path: resolve(out, `${id}-${mode}-${shot.name}.png`),
        });
        await context.close();
      }
} finally {
  await browser.close();
}
if (errors.length > 0) console.log(errors.join("\n"));
console.log(`stills in ${out}`);
