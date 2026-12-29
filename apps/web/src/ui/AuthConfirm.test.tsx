// @vitest-environment happy-dom
// The email link page's guidance state (no same-browser marker). On a phone, where a native app can
// take the link, it leads with "Open in the Crossy app" and keeps signing in here as the second
// choice, without claiming the person is on another device. On a desktop it is unchanged.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Copy } from "@crossy/copy/web";
import { createMockIdentity } from "../identity";
import { AuthConfirm, ConfirmBody } from "./AuthConfirm";
import { ContinueAnotherWay } from "./ContinueAnotherWay";
import { hasOtpFlowMarker, setExtensionOtpMarker } from "./otpFlowMarker";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const A = Copy.arrival;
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

describe("where the email link leads once it has signed somebody in", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    document.body.replaceChildren();
    window.localStorage.clear();
  });

  /** The email code asked for on `page`, through the dialog itself. */
  async function askOn(page: string): Promise<void> {
    window.history.replaceState(null, "", page);
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(<ContinueAnotherWay identity={createMockIdentity()} />),
    );
    const press = async (words: string): Promise<void> =>
      act(async () =>
        [...document.querySelectorAll("button")]
          .find((button) => button.textContent === words)!
          .click(),
      );
    await press(A.welcome.anotherWay);
    await press(A.welcome.continueWith({ provider: "email" }));
    const field = document.querySelector<HTMLInputElement>("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(field, "ada@example.com");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(A.email.send);
    await act(async () => root.unmount());
    window.history.replaceState(null, "", "/auth/confirm");
  }

  /** The link, opened in this browser, and where it went. */
  async function follow(press?: string): Promise<string | undefined> {
    const went = vi.fn<(to: string) => void>();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <AuthConfirm
          identity={createMockIdentity()}
          config={{
            supabaseUrl: "",
            supabasePublishableKey: "",
            apiBase: "",
            guestsEnabled: true,
          }}
          params={new URLSearchParams("token_hash=ok&type=email")}
          navigate={went}
        />,
      ),
    );
    if (press !== undefined)
      await act(async () =>
        [...host.querySelectorAll("button")]
          .find((button) => button.textContent === press)!
          .click(),
      );
    await act(async () => root.unmount());
    return went.mock.lastCall?.[0];
  }

  it.each([
    "/game/g1?code=ABCD2345&name=Ada",
    "/crew/token",
    "/slop/token",
    "/studio/p1",
    "/settings",
    "/",
  ])("to the page it was asked for on, %s", async (page) => {
    await askOn(page);
    expect(await follow()).toBe(page);
    expect(hasOtpFlowMarker()).toBe(false);
  });

  it("home, in a browser that did not ask for it", async () => {
    expect(await follow(C.otherDevice.signInHere)).toBe("/");
  });

  it.each([
    "https://elsewhere.test/",
    "//elsewhere.test/",
    "/\\elsewhere.test/",
    7,
  ])("home, when what was kept is no page of ours: %s", async (from) => {
    window.localStorage.setItem(
      "crossy.otp.pending",
      JSON.stringify({ email: "ada@example.com", ts: Date.now(), from }),
    );
    expect(await follow()).toBe("/");
  });
});

describe("the link from an email the browser extension asked for", () => {
  it("sends the person back to the tab with the code, and leaves the code unspent", async () => {
    window.localStorage.clear();
    setExtensionOtpMarker();
    const identity = createMockIdentity();
    const verify = vi.spyOn(identity, "verifyEmailLink");
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <AuthConfirm
          identity={identity}
          config={{
            supabaseUrl: "",
            supabasePublishableKey: "",
            apiBase: "",
            guestsEnabled: true,
          }}
          params={new URLSearchParams("token_hash=ok&type=email")}
          navigate={() => {}}
        />,
      ),
    );
    expect(host.textContent).toContain(C.otherTab.title);
    expect(host.textContent).toContain(C.otherTab.body);
    // The link and the code are one secret: a button that used the link would kill the code.
    expect(host.textContent).not.toContain(C.otherDevice.signInHere);
    expect(verify).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    host.remove();
    window.localStorage.clear();
  });
});
