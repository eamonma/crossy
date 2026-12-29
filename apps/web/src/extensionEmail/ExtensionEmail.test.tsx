// @vitest-environment happy-dom
// The page the browser extension opens for an email code. It sends the email, asks for the code and
// hands both to the extension. It never checks the code itself and never touches the website's
// session, and it answers every outcome in words.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { hasExtensionOtpMarker, hasOtpFlowMarker } from "../ui/otpFlowMarker";
import { ExtensionEmail } from "./ExtensionEmail";
import type { ExtensionLinkState, HandOverResult } from "./bridge";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const A = Copy.arrival;
const X = Copy.arrival.extensionEmail;
const SESSION_KEY = "sb-ref-auth-token";
const SESSION = JSON.stringify({ access_token: "web", refresh_token: "web" });

let root: Root;
let host: HTMLElement;
let tell: (state: ExtensionLinkState) => void;
const send = vi.fn(async () => ({ ok: true }) as const);
const handOver =
  vi.fn<(email: string, code: string) => Promise<HandOverResult>>();

async function open(state: ExtensionLinkState | null = "waiting") {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <ExtensionEmail
        config={{
          supabaseUrl: "https://auth.test",
          supabasePublishableKey: "pk",
          apiBase: "",
          guestsEnabled: true,
        }}
        send={send}
        connect={(onState) => {
          tell = onState;
          return { handOver, close: () => {} };
        }}
      />,
    ),
  );
  if (state !== null) await act(async () => tell(state));
}

async function type(value: string): Promise<void> {
  const field = host.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const press = (words: string): Promise<void> =>
  act(async () =>
    [...host.querySelectorAll("button")]
      .find((button) => button.textContent === words)!
      .click(),
  );
async function toCode(): Promise<void> {
  await type("ada@example.com");
  await press(A.email.send);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(SESSION_KEY, SESSION);
  send.mockClear();
  handOver.mockReset();
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

describe("the extension's email page", () => {
  it("shows nothing to fill in until the extension says it is waiting", async () => {
    await open(null);
    expect(host.querySelector("input")).toBeNull();
    await act(async () => tell("waiting"));
    expect(host.textContent).toContain(A.email.title);
    expect(host.querySelector("input")).not.toBeNull();
  });

  it("says how to start when the extension is not there, or is not waiting", async () => {
    await open("missing");
    expect(host.textContent).toContain(X.missing.body);
    expect(host.querySelector("input")).toBeNull();
    await act(async () => tell("ended"));
    expect(host.textContent).toContain(X.ended.body);
  });

  it("hands over the code, says it is done, and leaves the website's session as it was", async () => {
    handOver.mockResolvedValue("ok");
    await open();
    await toCode();
    expect(host.textContent).toContain(
      A.code.hint({ email: "ada@example.com" }),
    );
    await type("12345678");
    await press(A.code.verify);
    expect(handOver).toHaveBeenCalledExactlyOnceWith(
      "ada@example.com",
      "12345678",
    );
    expect(host.textContent).toContain(X.done.body);
    expect(localStorage.getItem(SESSION_KEY)).toBe(SESSION);
    expect(hasExtensionOtpMarker()).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps the person on the code when it was refused, and takes another", async () => {
    handOver.mockResolvedValueOnce("rejected").mockResolvedValueOnce("ok");
    await open();
    await toCode();
    await type("11111111");
    await press(A.code.verify);
    expect(host.textContent).toContain(A.code.error.verifyFailed);
    await type("12345678");
    await press(A.code.verify);
    expect(host.textContent).toContain(X.done.title);
  });

  it.each([
    ["network", Copy.common.errors.network],
    ["rate_limited", A.email.error.rateLimited],
    ["ended", X.ended.body],
  ] as const)("answers %s in words", async (result, words) => {
    handOver.mockResolvedValue(result);
    await open();
    await toCode();
    await type("12345678");
    await press(A.code.verify);
    expect(host.textContent).toContain(words);
  });

  it("marks the browser so the email's link is not taken as a website sign-in", async () => {
    // A website sign-in this browser began earlier would have let the link sign in silently.
    localStorage.setItem(
      "crossy.otp.pending",
      JSON.stringify({ email: "ada@example.com", ts: Date.now() }),
    );
    await open();
    await toCode();
    expect(hasOtpFlowMarker()).toBe(false);
    expect(hasExtensionOtpMarker()).toBe(true);
  });

  it("comes back to the code after a reload, since a phone drops a tab while mail is open", async () => {
    await open();
    await toCode();
    expect(JSON.stringify(sessionStorage)).not.toContain("12345678");
    await act(async () => root.unmount());
    await open();
    expect(send).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(
      A.code.hint({ email: "ada@example.com" }),
    );
  });

  it("writes neither the address nor the code to the console", async () => {
    const lines: unknown[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (level) =>
        vi
          .spyOn(console, level)
          .mockImplementation((...args) => lines.push(...args)),
    );
    handOver.mockResolvedValueOnce("rejected").mockResolvedValueOnce("ok");
    await open();
    await toCode();
    await type("12345678");
    await press(A.code.verify);
    await press(A.code.verify);
    for (const spy of spies) spy.mockRestore();
    expect(lines.map(String).join(" ")).not.toMatch(/12345678|ada@example/);
  });
});
