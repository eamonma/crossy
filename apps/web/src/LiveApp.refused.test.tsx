// @vitest-environment happy-dom
// A room that lets somebody go says why, whether they were there to hear of it or asleep. A page left
// up over a room its host has closed to them would take letters nobody receives.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { createMockIdentity } from "./identity";
import { LiveApp } from "./LiveApp";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

class Socket {
  static readonly OPEN = 1;
  static all: Socket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: object) => void) | null = null;
  readyState = 0;
  constructor() {
    Socket.all.push(this);
  }
  send(): void {}
  close(): void {
    this.readyState = 3;
  }
  say(frame: object): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  shut(code: number): void {
    this.readyState = 3;
    this.onclose?.({ code, reason: "", wasClean: true });
  }
}

const VIEW = {
  puzzle: {
    puzzleId: "p1",
    title: null,
    author: null,
    rows: 1,
    cols: 2,
    blocks: [],
    circles: [],
    shadedCircles: [],
    clues: {
      across: [{ number: 1, text: "A", cellIndices: [0, 1] }],
      down: [],
    },
  },
  members: [{ userId: "u1", role: "solver", joinedAt: "2026-01-01T00:00:00Z" }],
  session: { ws: "wss://session.test/games/g1/ws" },
};
const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
};
const PARAMS = new URLSearchParams();

let root: Root;
let host: HTMLElement;
beforeEach(async () => {
  Socket.all = [];
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url === "https://api.test/games/g1"
          ? Response.json(VIEW)
          : new Response("{}", { status: 404 }),
      ),
    ),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(
      <LiveApp
        gameId="g1"
        params={PARAMS}
        config={CONFIG}
        identity={createMockIdentity({
          initialSession: {
            userId: "u1",
            displayName: "Ada",
            isAnonymous: false,
            avatarUrl: null,
          },
        })}
        navigate={() => {}}
      />,
    );
  });
  await vi.waitFor(() => expect(Socket.all).toHaveLength(1));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const refuse = (code: string) => ({
  type: "error",
  code,
  message: "",
  fatal: true,
});

describe("a room that lets somebody go", () => {
  it.each([
    [
      "removed while they were there",
      { type: "kicked", reason: "removed" },
      Copy.common.removedByHost,
    ],
    [
      "removed while they were away",
      refuse("DENIED"),
      Copy.common.removedByHost,
    ],
    [
      "not in the room",
      refuse("NOT_PARTICIPANT"),
      Copy.join.error.inviteRequired,
    ],
    ["the room is gone", refuse("GAME_NOT_FOUND"), Copy.join.error.notFound],
  ])("%s: the page says so, and the board goes", async (_, frame, said) => {
    expect(host.querySelector("svg.board")).not.toBeNull();
    await act(async () => {
      Socket.all[0]!.say(frame);
      Socket.all[0]!.shut(1008);
    });
    expect(host.textContent).toContain(Copy.join.failed.title);
    expect(host.textContent).toContain(said);
    expect(host.querySelector("svg.board")).toBeNull();
    expect(Socket.all).toHaveLength(1);
  });
});
