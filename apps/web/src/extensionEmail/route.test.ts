// Where the extension's email page lives, and what nginx sends with it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isExtensionEmailPath } from "./route";

describe("the extension's email page", () => {
  it("is one exact path", () => {
    expect(isExtensionEmailPath("/auth/ext/email")).toBe(true);
    for (const path of [
      "/auth/ext/email/x",
      "/auth/ext/callback",
      "/auth/confirm",
      "/",
    ])
      expect(isExtensionEmailPath(path)).toBe(false);
  });

  it("is served by nginx as the app, unframeable, unindexed and never cached", () => {
    const nginx = readFileSync(
      new URL("../../nginx/default.conf.template", import.meta.url),
      "utf8",
    );
    const at = nginx.indexOf("location = /auth/ext/email {");
    expect(at).toBeGreaterThan(0);
    const block = nginx.slice(at, nginx.indexOf("\n    }", at));
    expect(block).toContain("try_files /index.html =404;");
    expect(block).toContain(
      `add_header Content-Security-Policy "frame-ancestors 'none'";`,
    );
    expect(block).toContain('add_header X-Frame-Options "DENY";');
    expect(block).toContain('add_header X-Robots-Tag "noindex";');
    expect(block).toContain('add_header Cache-Control "no-store";');
  });

  it("boots before the identity is built, so the website's session is never opened", () => {
    const main = readFileSync(new URL("../main.tsx", import.meta.url), "utf8");
    const page = main.indexOf("isExtensionEmailPath(");
    expect(page).toBeGreaterThan(0);
    expect(page).toBeLessThan(main.indexOf("createIdentity(config)"));
    expect(page).toBeLessThan(main.indexOf("createAnalytics(config)"));
  });

  it("is claimed by neither phone app, whose link files take /auth/confirm only", () => {
    const aasa = readFileSync(
      new URL(
        "../../public/.well-known/apple-app-site-association",
        import.meta.url,
      ),
      "utf8",
    );
    expect(aasa).not.toContain("/auth/ext");
    expect(aasa).not.toContain('"/auth/*"');
  });
});
