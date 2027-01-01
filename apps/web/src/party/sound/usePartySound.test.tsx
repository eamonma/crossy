// @vitest-environment happy-dom
// The finish on a party TV, from the press that brings its files to what is handed to the player. The room
// (moments.ts) and the player have suites of their own, and stand-ins here.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Puzzle } from "../../domain/types";
import type { GameStore } from "../../store/gameStore";
import type { Moment } from "./moments";
import { usePartySound } from "./usePartySound";

const stand = vi.hoisted(() => ({
  emit: null as ((m: unknown, delay: number) => void) | null,
  heard: false,
  bringPiece: vi.fn(),
  player: {
    moment: vi.fn(),
    bring: vi.fn(),
    greet: vi.fn(),
    setMuted: vi.fn(),
    cut: vi.fn(),
  },
}));
vi.mock("./moments", () => ({
  watchRoom: (
    _: unknown,
    __: unknown,
    ___: unknown,
    emit: typeof stand.emit,
  ) => {
    stand.emit = emit;
    return { phaseChanged: () => {}, stop: () => {} };
  },
}));
vi.mock("./build", () => ({ loadSounds: () => Promise.resolve({}) }));
vi.mock("./player", () => ({
  Player: class {
    constructor() {
      return stand.player;
    }
  },
}));
vi.mock("../../finishSound/piece", () => ({ bringPiece: stand.bringPiece }));
vi.mock("../../art/ending/sound/useShowSound", () => ({
  useShowSound: () => {},
}));
vi.mock("../../art/ending/EndingProvider", () => ({
  useEndingShow: () => ENDING,
}));
const ENDING = { view: () => ({ heard: stand.heard }) };

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const FINISH: Moment = { k: "finish", notes: [] };
const PIECE = { rate: 48000 };
const STORE = {} as GameStore;
const PUZZLE = {} as Puzzle;
function Tv(): null {
  usePartySound(STORE, PUZZLE, "solving", false);
  return null;
}
let root: Root;
const press = () =>
  act(async () => void window.dispatchEvent(new Event("pointerdown")));

beforeEach(async () => {
  localStorage.clear();
  stand.heard = false;
  stand.bringPiece.mockReset().mockResolvedValue(PIECE);
  Object.values(stand.player).forEach((one) => one.mockReset());
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      sampleRate = 48000;
      close = () => Promise.resolve();
    },
  );
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Tv />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("the finish on a TV", () => {
  it("INV-6: its files come with the first press, once, whatever the puzzle", async () => {
    expect(stand.bringPiece).not.toHaveBeenCalled();
    await press();
    await press();
    expect(stand.bringPiece).toHaveBeenCalledTimes(1);
    expect(stand.player.bring).toHaveBeenCalledWith(PIECE);
  });

  it("files that did not come are asked for again at the next press", async () => {
    stand.bringPiece.mockRejectedValueOnce(new Error("the line is down"));
    await press();
    expect(stand.player.bring).not.toHaveBeenCalled();
    await press();
    expect(stand.player.bring).toHaveBeenCalledWith(PIECE);
  });

  it("is handed to the player once, and never the website's switch is asked", async () => {
    localStorage.setItem("crossy:finish-sound", "off");
    await press();
    act(() => stand.emit!(FINISH, 0));
    expect(stand.player.moment.mock.calls).toEqual([[FINISH, 0]]);
  });

  it("gives way to an ending that was heard on this TV, and nothing else does", async () => {
    await press();
    stand.heard = true;
    act(() => stand.emit!(FINISH, 0));
    expect(stand.player.moment).not.toHaveBeenCalled();
    act(() => stand.emit!({ k: "voteOpen" }, 0));
    expect(stand.player.moment).toHaveBeenCalledTimes(1);
  });
});
