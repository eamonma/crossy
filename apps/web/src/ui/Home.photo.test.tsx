// @vitest-environment happy-dom
// The pictures on a room card (PROTOCOL.md sections 4 and 12): each member's `avatarUrl` as GET /games
// sends it, over the initial, which stands for a null, a loading and a failed one. You are a square with
// your initial, picture or not (roomFaces.tsx).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomCard } from "./Home";
import type { GameSummary } from "./homeData";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const GIF =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const member = (userId: string, name: string, avatarUrl: string | null) => ({
  userId,
  name,
  avatarUrl,
  role: "solver" as const,
});
const GAME: GameSummary = {
  gameId: "g",
  name: "Saturday",
  role: "solver",
  createdAt: "2026-12-15T12:00:00.000Z",
  createdBy: "u-wren",
  memberCount: 3,
  members: [
    member("u-wren", "Wren", GIF),
    member("u-idris", "Idris", null),
    member("u-me", "Mika", GIF),
  ],
  inviteCode: "ABCDEFGH",
  completedAt: null,
  abandonedAt: null,
  lastActivityAt: "2026-12-16T10:00:00.000Z",
  puzzle: {
    puzzleId: "p",
    rows: 3,
    cols: 3,
    title: "Saturday",
    mask: ["...", ".#.", "..."],
  },
};

/** What the browser makes of a picture's bytes: this DOM decodes nothing itself. */
let decodes: "loading" | "loaded" | "error";
class FakeImage extends EventTarget {
  src = "";
  crossOrigin: string | null = null;
  referrerPolicy = "";
  get complete(): boolean {
    return decodes !== "loading";
  }
  get naturalWidth(): number {
    return decodes === "loaded" ? 1 : 0;
  }
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("Image", FakeImage);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function card() {
  act(() =>
    root.render(
      <RoomCard
        game={GAME}
        now={new Date("2026-12-16T12:00:00.000Z")}
        onOpen={() => {}}
        selfId="u-me"
        kind="live"
      />,
    ),
  );
  return {
    round: [...host.querySelectorAll<HTMLElement>("[data-shape=round]")],
    you: host.querySelector<HTMLElement>("[data-shape=square]"),
  };
}

describe("a room card's faces", () => {
  it("show the picture the rooms list sent, and an initial for whoever has none", () => {
    decodes = "loaded";
    const { round, you } = card();
    expect(
      round.map((f) => f.querySelector("img")?.getAttribute("src") ?? null),
    ).toEqual([GIF, null]);
    expect(round[1]?.textContent).toBe("I");
    expect(you?.textContent).toBe("M");
    expect(you?.querySelector("img")).toBeNull();
  });

  for (const state of ["loading", "error"] as const)
    it(`PROTOCOL.md section 4: a picture ${state === "error" ? "that failed" : "still loading"} is the initial`, () => {
      decodes = state;
      const { round } = card();
      expect(round.map((f) => f.textContent)).toEqual(["W", "I"]);
      expect(host.querySelector("img")).toBeNull();
    });
});
