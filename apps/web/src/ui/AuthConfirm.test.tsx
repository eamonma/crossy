// The email link page's guidance state (no same-browser marker). On a phone, where a native app can
// take the link, it leads with "Open in the Crossy app" and keeps signing in here as the second
// choice, without claiming the person is on another device. On a desktop it is unchanged.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Copy } from "@crossy/copy/web";
import { ConfirmBody } from "./AuthConfirm";

const C = Copy.arrival.confirm;
const APP_LINK = "crossy://auth/confirm?token_hash=abc123&type=email";

function guidance(appLink: string | null): string {
  return renderToStaticMarkup(
    <ConfirmBody
      state={{ step: "guidance" }}
      appLink={appLink}
      onVerifyHere={() => {}}
      onHome={() => {}}
    />,
  );
}

describe("the email link page's guidance (I3b, the link opened in a browser)", () => {
  it("leads with the app hand-off where an app can take the link", () => {
    const html = guidance(APP_LINK);
    expect(html).toContain(`href="${APP_LINK.replace(/&/g, "&amp;")}"`);
    expect(html).toContain(C.app.openInApp);
    expect(html).toContain(C.app.body);
    // Signing in here stays, second.
    expect(html).toContain(C.otherDevice.signInHere);
    expect(html.indexOf(C.app.openInApp)).toBeLessThan(
      html.indexOf(C.otherDevice.signInHere),
    );
  });

  it("never tells a phone it is on another device", () => {
    expect(guidance(APP_LINK)).not.toContain(C.otherDevice.body);
    expect(guidance(APP_LINK)).not.toContain(C.otherDevice.title);
    expect(guidance(APP_LINK)).toContain(`>${C.app.title}</h1>`);
  });

  it("sets the app hand-off in ink: the page's only gold is the cell beside Crosstopher", () => {
    expect(guidance(APP_LINK)).toMatch(
      /<a href="crossy:\/\/[^"]*"[^>]*data-variant="inverse"/,
    );
    expect(guidance(APP_LINK)).not.toContain('data-variant="default"');
  });

  it("keeps today's guidance where no app can exist (desktop)", () => {
    const html = guidance(null);
    expect(html).toContain(C.otherDevice.title);
    expect(html).toContain(C.otherDevice.body);
    expect(html).toContain(C.otherDevice.signInHere);
    expect(html).not.toContain("crossy://");
    expect(html).not.toContain(C.app.openInApp);
  });
});
