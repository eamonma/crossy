// @vitest-environment happy-dom
// Show on a TV, in the room menu (PROTOCOL.md §12b): a member types the code a TV shows, inside
// the room, and the room's live TVs are listed with Disconnect, which any member may press.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Bearer } from "../../net/authedFetch";
import { ShowOnTv } from "./ShowOnTv";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const bearer: Bearer = {
  getToken: async () => "tok",
  refresh: async () => null,
};
const api = { apiBase: "https://api.test", gameId: "g1", bearer };
const members = [
  { userId: "u1", name: "Mara" },
  { userId: "u2", name: "Ivo" },
];

type Call = { url: string; method: string; body: unknown };
let calls: Call[];
let seats: { seatId: string; pairedBy: string }[];
let redeem: { status: number; body: unknown };
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  calls = [];
  seats = [];
  redeem = { status: 201, body: { seatId: "s9", expiresAt: "x" } };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ url, method, body });
    if (method === "GET")
      return new Response(
        JSON.stringify({
          screens: seats.map((s) => ({ ...s, createdAt: "a", expiresAt: "b" })),
        }),
        { status: 200 },
      );
    if (method === "POST")
      return new Response(JSON.stringify(redeem.body), {
        status: redeem.status,
      });
    return new Response(null, { status: 204 });
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** Let the fetches and their renders settle. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(): Promise<void> {
  act(() => root.render(<ShowOnTv api={api} members={members} selfId="u1" />));
  await settle();
}

const byText = (t: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === t);
const input = () => host.querySelector("input")!;
const text = () => host.textContent?.replace(/\s+/g, " ") ?? "";

async function typeAndSend(value: string): Promise<void> {
  act(() => byText(Copy.remote.tv.show)!.click());
  const el = input();
  act(() => {
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    host.querySelector("form")!.requestSubmit();
  });
  await settle();
}

describe("Show on a TV", () => {
  it("§12b: the field opens empty from the room menu, labelled, never pre-filled", async () => {
    await mount();
    expect(host.querySelector("input")).toBeNull();
    act(() => byText(Copy.remote.tv.show)!.click());
    expect(input().value).toBe("");
    const label = host.querySelector(`label[for="${input().id}"]`);
    expect(label?.textContent).toBe(Copy.remote.tv.codeLabel);
    expect(document.activeElement).toBe(input());
  });

  it("§12b: a typed code is read by the one rule, then redeemed from inside the room", async () => {
    await mount();
    await typeAndSend(" abc-347 ");
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe("https://api.test/games/g1/screens");
    expect(post.body).toEqual({ code: "ABC347" });
    expect(text()).toContain(Copy.remote.tv.connected);
  });

  it("§12b: what cannot be a code never leaves the field", async () => {
    await mount();
    await typeAndSend("ABCO47");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      Copy.remote.tv.malformed,
    );
    expect(input().getAttribute("aria-invalid")).toBe("true");
  });

  it.each([
    ["SCREEN_CODE_INVALID", Copy.remote.tv.invalid],
    ["SCREEN_LIMIT", Copy.remote.tv.limit({ max: 4 })],
    ["SCREEN_WINDOW_CLOSED", Copy.remote.tv.windowClosed],
    ["RATE_LIMITED", Copy.remote.tv.rateLimited],
    ["INTERNAL", Copy.remote.tv.failed],
  ])("§12b: a refused %s says why", async (code, words) => {
    redeem = {
      status: code === "RATE_LIMITED" ? 429 : 422,
      body: { error: code },
    };
    await mount();
    await typeAndSend("ABC347");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(words);
  });

  it("§12b: lists the room's TVs with who showed the room on each", async () => {
    seats = [
      { seatId: "s1", pairedBy: "u2" },
      { seatId: "s2", pairedBy: "u1" },
    ];
    await mount();
    expect(text()).toContain(Copy.remote.tv.pairedBy({ name: "Ivo" }));
    expect(text()).toContain(Copy.remote.tv.pairedByYou);
  });

  it("§12b: any member disconnects any TV, and it leaves the list", async () => {
    seats = [{ seatId: "s1", pairedBy: "u2" }];
    await mount();
    const button = byText(Copy.remote.tv.disconnect)!;
    expect(button.getAttribute("aria-label")).toBe(
      Copy.remote.tv.disconnectLabel({ name: "Ivo" }),
    );
    seats = [];
    await act(async () => button.click());
    await settle();
    const del = calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe("https://api.test/games/g1/screens/s1");
    expect(byText(Copy.remote.tv.disconnect)).toBeUndefined();
  });
});
