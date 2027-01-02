// @vitest-environment happy-dom
// The finish's bloom: whose colours it starts in, when it takes the server's word for them, and that it plays once.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StackMember } from "../ui/primitives";
import { identityColor } from "../ui/identityRoster";
import { ThemeProvider } from "../ui/useTheme";
import { fixturePuzzle } from "../flare/fixture";
import { FinishBloom } from "./FinishBloom";
import { UNKNOWN_COLOR } from "./people";

const puzzle = fixturePuzzle();
const MARA = "#3e63dd";
const IVO = "#e5484d";
const member = (userId: string, color: string): StackMember => ({
  userId,
  name: userId,
  initial: userId[0]!,
  avatarUrl: null,
  color,
  connected: true,
  role: "solver",
});
const members = [member("mara", MARA), member("ivo", IVO)];
// Mara wrote last in both squares. Ivo was first right in the second.
const store = { writerOf: (cell: number) => (cell < 2 ? "mara" : null) };
const source = {
  apiBase: "https://api",
  gameId: "g1",
  bearer: {
    getToken: () => Promise.resolve("t"),
    refresh: () => Promise.resolve(null),
  },
};

let root: Root;
let host: HTMLElement;
let lessMotion: boolean;
const onSettled = vi.fn();

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers();
  lessMotion = false;
  onSettled.mockClear();
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: query.includes("reduced-motion") && lessMotion,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ owners: { "0": "mara", "1": "ivo" } })),
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (plain = false, people = members) =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <FinishBloom
          store={store}
          source={source}
          puzzle={puzzle}
          letters={new Map([[0, "A"]])}
          members={people}
          plain={plain}
          onSettled={onSettled}
        />
      </ThemeProvider>,
    ),
  );
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const squares = () => [
  ...host.querySelectorAll<SVGRectElement>(".mosaic-color"),
];
const colours = () => squares().map((square) => square.getAttribute("fill"));
const full = () => squares().map((square) => square.style.opacity);
const mara = identityColor(MARA, false);
const ivo = identityColor(IVO, false);

describe("the finish's bloom", () => {
  it("fills in who wrote last, holds, and takes who was first right as it lets go", async () => {
    await draw();
    expect(colours()).toEqual([mara, mara]);
    expect(full()).toEqual(["0", "0"]);
    await wait(40);
    expect(full()).toEqual(["1", "1"]);
    await wait(2_500);
    // The answer came long ago.
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(colours()).toEqual([mara, mara]);
    expect(onSettled).not.toHaveBeenCalled();
    await wait(300);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(full()).toEqual(["0", "0"]);
    expect(colours()).toEqual([mara, ivo]);
  });

  it("a friend who comes or goes while it plays does not start it again", async () => {
    await draw();
    await wait(1_500);
    await draw(false, [...members, member("lux", "#8e4ec6")]);
    expect(full()).toEqual(["1", "1"]);
    await wait(1_300);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it("says no one's name where it is to be plain (ENDGAME.md ruling 52)", async () => {
    await draw(true);
    expect(colours()).toEqual([UNKNOWN_COLOR, UNKNOWN_COLOR]);
  });

  it("with less motion is there already let go", async () => {
    lessMotion = true;
    await draw();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(full()).toEqual(["0", "0"]);
    expect(squares()[0]!.style.transition).toBe("none");
  });
});
