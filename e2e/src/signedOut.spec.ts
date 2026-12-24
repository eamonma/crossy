// The signed-out pages in the Scene shell (docs/design/brand.md, 2026-12-13): the landing, the
// invite with and without a code and the email link page. At 320, 390 and 1280 px, light and
// dark, each page wears the shell with its own plate, never scrolls sideways, and on a phone every
// control is at least 44 px tall. The room that won't open is the Lost Plinth's page (2026-12-14),
// held to the same widths. Then an email sign-in runs end to end from the landing. No backend: the
// built client with the mock identity (no config.json), served as static files; the room that
// won't open is the projector screen pointed at a room the API says is gone, the one way a
// standalone page reaches it, with the API answered here.

import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { launchBrowser } from "./browser";
import { serveWeb } from "./harness";
import { PINNED, settle } from "./settle";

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

const ROOM = "6f1c1d1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f";
const API = "http://127.0.0.1:9/api";

interface PageCase {
  name: string;
  path: string;
  scene: string;
  plate: "on" | "gone";
}

const PAGES: PageCase[] = [
  { name: "the landing", path: "/", scene: "landing", plate: "on" },
  {
    name: "an invite with a code",
    path: `/game/${ROOM}?code=ABCDEFGH`,
    scene: "invite",
    plate: "on",
  },
  {
    name: "an invite without a code",
    path: `/game/${ROOM}`,
    scene: "invite",
    plate: "on",
  },
  {
    name: "an email link opened on another device",
    path: "/auth/confirm?token_hash=elsewhere&type=email",
    scene: "confirm",
    plate: "on",
  },
];

const WONT_OPEN = `/game/${ROOM}?party=1&token=t&api=${encodeURIComponent(API)}`;

async function open(
  width: number,
  theme: "light" | "dark",
  path: string,
): Promise<Page> {
  const phone = width < 600;
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width, height: phone ? 844 : 800 },
    deviceScaleFactor: phone ? 3 : 2,
    isMobile: phone,
    hasTouch: phone,
  });
  await context.addInitScript((t) => {
    window.localStorage.setItem("crossy-theme", t);
  }, theme);
  const page = await context.newPage();
  // The API the projector screen asks: the room is not there.
  await page.route(`${API}/**`, (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "NOT_FOUND", message: "no such game" }),
    }),
  );
  await page.goto(`${web.url}${path}`);
  return page;
}

for (const p of PAGES) {
  for (const width of [320, 390, 1280]) {
    for (const theme of ["light", "dark"] as const) {
      test(`${p.name} at ${width} px, ${theme}: the Scene shell, no sideways scroll${width < 600 ? ", every control 44 px tall" : ""}`, async () => {
        const page = await open(width, theme, p.path);
        const shell = page.locator(`[data-scene="${p.scene}"]`);
        await expect(shell).toBeVisible();
        await expect(shell.locator("[data-plate]")).toHaveAttribute(
          "data-plate",
          `${theme}-${p.plate}`,
        );

        // The plate is a real picture, and the crop the layout asked for: the tall one beside
        // the page on a wide window, the wide one across a phone's top. (On a desk his live eyes
        // land over it; the still stays under them, the first paint.)
        const img = shell.locator("[data-plate] > picture img");
        await expect
          .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
          .toBeGreaterThan(0);
        const src = await img.evaluate((el: HTMLImageElement) => el.currentSrc);
        expect(src).toContain(
          `/scene/${width < 600 ? "wide" : "tall"}-${theme}-${p.plate}-`,
        );

        // The header is the wordmark alone: no flat mark beside him.
        await expect(shell.locator("header [role=img]")).toHaveCount(0);
        // Terms and Privacy on every width.
        await expect(shell.getByRole("link", { name: "Terms" })).toBeVisible();
        await expect(
          shell.getByRole("link", { name: "Privacy" }),
        ).toBeVisible();

        await settle(page);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        if (width < 600) {
          const short = await shell.evaluate((root) =>
            Array.from(root.querySelectorAll("a, button, input"))
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
              })
              .map((el) => ({
                what: `${el.tagName} ${(el.textContent ?? "").trim() || el.getAttribute("aria-label")}`,
                h: Math.round(el.getBoundingClientRect().height * 10) / 10,
              }))
              .filter((c) => c.h < 44),
          );
          expect(short).toEqual([]);
        }
        await page.context().close();
      });
    }
  }
}

for (const width of [320, 390, 1280]) {
  for (const theme of ["light", "dark"] as const) {
    test(`a room that won't open at ${width} px, ${theme}: the Lost Plinth says why, with no cell beside him, no sideways scroll${width < 600 ? ", every control 44 px tall" : ""}`, async () => {
      const page = await open(width, theme, WONT_OPEN);
      const lost = page.locator('[data-lost-frame="page"]');
      await expect(lost).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "This room won’t open",
      );
      await expect(
        lost.getByText("That link doesn’t match any room."),
      ).toBeVisible();
      await expect(lost.locator('[data-crosstopher="stub"]')).toHaveCount(1);
      await expect(lost.locator("header [role=img]")).toHaveCount(0);
      await expect(lost.getByRole("link", { name: "Terms" })).toBeVisible();
      await expect(lost.getByRole("link", { name: "Privacy" })).toBeVisible();
      await settle(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      if (width < 600) {
        const short = await lost.evaluate((root) =>
          Array.from(root.querySelectorAll("a, button, input"))
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            })
            .map((el) => ({
              what: `${el.tagName} ${(el.textContent ?? "").trim() || el.getAttribute("aria-label")}`,
              h: Math.round(el.getBoundingClientRect().height * 10) / 10,
            }))
            .filter((c) => c.h < 44),
        );
        expect(short).toEqual([]);
      }
      await page.context().close();
    });
  }
}

test("email sign-in completes from the landing, its fields labelled and 16 px at every width", async () => {
  for (const width of [390, 1280]) {
    const page = await open(width, "light", "/");
    await page.getByRole("button", { name: "Continue another way" }).click();
    await page.getByRole("button", { name: "Continue with email" }).click();

    const email = page.getByLabel("Email", { exact: true });
    await expect(email).toBeVisible();
    expect(await email.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
      "16px",
    );
    await email.fill("solver@example.com");
    await page.getByRole("button", { name: "Send code" }).click();

    const code = page.getByLabel("Code", { exact: true });
    await expect(code).toBeVisible();
    expect(
      parseFloat(await code.evaluate((el) => getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(16);
    await code.fill("12345678");
    await page.getByRole("button", { name: "Verify" }).click();

    // Signed in: the dialog closes and the app leaves the signed-out shell.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("[data-scene]")).toHaveCount(0);
    await page.context().close();
  }
});
