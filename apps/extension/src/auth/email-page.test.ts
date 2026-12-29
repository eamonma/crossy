// The content script on the hosted email page: the page speaks to its own window, the script to the
// worker. And the two apps' message names, which nothing else would hold together.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PageWindow } from "./email-page";
import {
  bridgeEmailPage,
  PAGE_CODE,
  PAGE_HELLO,
  PAGE_RESULT,
  PAGE_STATE,
} from "./email-page";
import { AUTH_EMAIL_CODE, AUTH_EMAIL_STATE } from "./messages";

const ORIGIN = "https://crossy.party";
let ask = vi.fn<(message: unknown) => Promise<unknown>>();
let posted: unknown[] = [];
let listener: (event: MessageEvent) => void = () => {};
const page: PageWindow = {
  location: { origin: ORIGIN },
  addEventListener: (_, heard) => {
    listener = heard;
  },
  postMessage: (message, target) => {
    expect(target).toBe(ORIGIN);
    posted.push(message);
  },
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
function pageSays(
  data: unknown,
  over: { origin?: string; source?: unknown } = {},
): void {
  listener({ data, origin: ORIGIN, source: page, ...over } as MessageEvent);
}

beforeEach(() => {
  posted = [];
  ask = vi.fn(async () => true);
  bridgeEmailPage(page, ask);
});

describe("the email page's content script", () => {
  it("says whether the worker is waiting, at once and when the page says hello", async () => {
    await settle();
    expect(posted).toEqual([{ type: PAGE_STATE, waiting: true }]);
    ask.mockResolvedValue(false);
    pageSays({ type: PAGE_HELLO });
    await settle();
    expect(ask).toHaveBeenLastCalledWith({ type: AUTH_EMAIL_STATE });
    expect(posted[1]).toEqual({ type: PAGE_STATE, waiting: false });
  });

  it("passes the address and the code on, and the outcome back, and nothing more", async () => {
    await settle();
    ask.mockResolvedValue("ok");
    pageSays({ type: PAGE_CODE, id: "1", email: "a@b.co", code: "12345678" });
    await settle();
    expect(ask).toHaveBeenLastCalledWith({
      type: AUTH_EMAIL_CODE,
      email: "a@b.co",
      code: "12345678",
    });
    expect(posted.at(-1)).toEqual({ type: PAGE_RESULT, id: "1", result: "ok" });
  });

  it("ignores another window and another origin", async () => {
    await settle();
    ask.mockClear();
    const code = {
      type: PAGE_CODE,
      id: "1",
      email: "a@b.co",
      code: "12345678",
    };
    pageSays(code, { source: null });
    pageSays(code, { origin: "https://evil.test" });
    await settle();
    expect(ask).not.toHaveBeenCalled();
  });

  it("reads an extension that was updated or removed as ended", async () => {
    await settle();
    ask.mockRejectedValue(new Error("Extension context invalidated."));
    pageSays({ type: PAGE_CODE, id: "1", email: "a@b.co", code: "12345678" });
    await settle();
    expect(posted.at(-1)).toMatchObject({ id: "1", result: "ended" });
  });
});

it("speaks the names the hosted page does (apps/web, extensionEmail/)", () => {
  const web = (path: string) =>
    readFileSync(
      fileURLToPath(new URL(`../../../web/src/${path}`, import.meta.url)),
      "utf8",
    );
  const bridge = web("extensionEmail/bridge.ts");
  for (const name of [PAGE_HELLO, PAGE_STATE, PAGE_CODE, PAGE_RESULT])
    expect(bridge).toContain(JSON.stringify(name));
  for (const result of ["ok", "rejected", "rate_limited", "network", "ended"])
    expect(bridge).toContain(JSON.stringify(result));
  expect(web("extensionEmail/route.ts")).toContain('"/auth/ext/email"');
});
