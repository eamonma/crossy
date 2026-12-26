// @vitest-environment happy-dom
// Join with code takes what a friend sent, a code or the whole link, and says why when it does not work.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Copy } from "@crossy/copy/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomJoin } from "./RoomJoin";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const opened = vi.fn<(gameId: string) => void>();
const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(async () => {
  opened.mockClear();
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(
      <RoomJoin
        apiBase="https://api.test"
        bearer={{
          getToken: () => Promise.resolve("t"),
          refresh: () => Promise.resolve(null),
        }}
        onOpen={opened}
      />,
    ),
  );
  await act(async () => document.querySelector("button")!.click());
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function enter(text: string): Promise<void> {
  document.querySelector("input")!.value = text;
  await act(async () => {
    document
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}
const said = () => document.querySelector('[role="alert"]')?.textContent;

describe("Join with code", () => {
  it("names both things it takes", () => {
    expect(document.querySelector("label")?.textContent).toBe(Copy.join.field);
    expect(document.querySelector("label")?.htmlFor).toBe(
      document.querySelector("input")!.id,
    );
  });

  it.each(["ab23-cd45", "https://crossy.ing/AB23CD45"])(
    "joins the room of %s",
    async (text) => {
      fetched.mockResolvedValue(Response.json({ gameId: "g1" }));
      await enter(text);
      expect(fetched.mock.calls[0]![1].body).toBe('{"code":"AB23CD45"}');
      expect(opened).toHaveBeenCalledWith("g1");
    },
  );

  it("asks the server nothing about what is no code", async () => {
    await enter("https://crossy.party/puzzles");
    expect(said()).toBe(Copy.join.error.invalidCode);
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each([
    [404, "AB23CD45", Copy.join.error.invalidCode],
    [404, "https://crossy.ing/AB23CD45", Copy.join.error.notFound],
    [403, "AB23CD45", Copy.common.removedByHost],
    [429, "AB23CD45", Copy.arrival.email.error.rateLimited],
    [500, "AB23CD45", Copy.common.errors.unknown],
  ])("a %i for %s says why", async (status, text, sentence) => {
    fetched.mockResolvedValue(new Response("{}", { status }));
    await enter(text);
    expect(said()).toBe(sentence);
    expect(opened).not.toHaveBeenCalled();
  });
});
