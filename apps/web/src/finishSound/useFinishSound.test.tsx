// @vitest-environment happy-dom
// When a finish is heard (design/post-game/ENDGAME.md section 5.11): once, by whoever saw it land with the switch
// on, and by nobody else.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FINISH_SOUND_KEY, keepFinishSound } from "./choice";
import { useFinishSound } from "./useFinishSound";
import type { FinishHeard } from "./useFinishSound";

const speaker = vi.hoisted(() => ({
  playPiece: vi.fn(),
  readySpeaker: vi.fn(),
  restSpeaker: vi.fn(),
  wakeSpeaker: vi.fn(),
}));
vi.mock("./speaker", () => speaker);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SOLVING: FinishHeard = {
  puzzle: { cols: 5, rows: 5, blocks: new Set() },
  solving: true,
  landed: false,
  tvInRoom: false,
  endingHeard: false,
};
const LANDED: FinishHeard = { ...SOLVING, solving: false, landed: true };

let root: Root;
let starts: () => void;
let piece: { stop: ReturnType<typeof vi.fn>; over: Promise<void> };
function Room(heard: FinishHeard): null {
  starts = useFinishSound(heard);
  return null;
}
const show = (heard: FinishHeard) => act(async () => root.render(<Room {...heard} />)); // prettier-ignore
const draw = () => act(async () => starts());
const hide = (hidden: boolean) =>
  act(async () => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden }); // prettier-ignore
    document.dispatchEvent(new Event("visibilitychange"));
  });
const press = () =>
  act(async () => void window.dispatchEvent(new Event("pointerup")));

beforeEach(async () => {
  localStorage.clear();
  piece = { stop: vi.fn(), over: new Promise(() => {}) };
  speaker.playPiece.mockReset().mockResolvedValue(piece);
  speaker.readySpeaker.mockReset().mockResolvedValue(true);
  speaker.wakeSpeaker.mockReset();
  await hide(false);
  act(() => keepFinishSound(true));
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
});

describe("a finish on the website", () => {
  it("is heard once, from when it starts to draw, however often the room is drawn again", async () => {
    await show(SOLVING);
    await show(LANDED);
    expect(speaker.playPiece).not.toHaveBeenCalled();
    await draw();
    await draw();
    await show({ ...LANDED });
    await draw();
    expect(speaker.playPiece).toHaveBeenCalledTimes(1);
    expect(speaker.playPiece).toHaveBeenCalledWith(LANDED.puzzle);
  });

  it("is silent with the switch off, which is how every browser starts, and nothing is opened", async () => {
    localStorage.removeItem(FINISH_SOUND_KEY);
    act(() => keepFinishSound(false));
    await show(SOLVING);
    await press();
    await show(LANDED);
    await draw();
    expect(speaker.readySpeaker).not.toHaveBeenCalled();
    expect(speaker.wakeSpeaker).not.toHaveBeenCalled();
    expect(speaker.playPiece).not.toHaveBeenCalled();
    // Turned on afterwards: that finish is over.
    act(() => keepFinishSound(true));
    await draw();
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });

  it("is silent in a room opened or found finished, and in one given up: nothing landed here", async () => {
    await show({ ...SOLVING, solving: false });
    await draw();
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });

  it("leaves it to the TV where there is one, even if that goes away as it plays", async () => {
    await show({ ...SOLVING, tvInRoom: true });
    await show({ ...LANDED, tvInRoom: true });
    await draw();
    await show(LANDED);
    await draw();
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });

  it("gives way to an ending that had a sound of its own", async () => {
    await show(SOLVING);
    await show(LANDED);
    await show({ ...LANDED, endingHeard: true });
    await draw();
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });

  it("is silent for a tab nobody was looking at when it landed, though they look before it draws", async () => {
    await show(SOLVING);
    await hide(true);
    await show(LANDED);
    await hide(false);
    await draw();
    expect(speaker.playPiece).not.toHaveBeenCalled();
  });

  it("stops when the tab is hidden, when the room is left, and when the switch goes off", async () => {
    for (const leave of [
      () => hide(true),
      () => act(async () => root.unmount()),
      () => act(async () => keepFinishSound(false)),
    ]) {
      await hide(false);
      act(() => keepFinishSound(true));
      root = createRoot(document.createElement("div"));
      piece = { stop: vi.fn(), over: new Promise(() => {}) };
      speaker.playPiece.mockResolvedValue(piece);
      await show(SOLVING);
      await show(LANDED);
      await draw();
      expect(piece.stop).not.toHaveBeenCalled();
      await leave();
      expect(piece.stop).toHaveBeenCalledTimes(1);
    }
  });

  it("a room left before the sound was ready never sounds", async () => {
    let come: (made: typeof piece) => void = () => {};
    speaker.playPiece.mockReturnValue(new Promise((done) => (come = done)));
    await show(SOLVING);
    await show(LANDED);
    await draw();
    await act(async () => root.unmount());
    await act(async () => come(piece));
    expect(piece.stop).toHaveBeenCalledTimes(1);
  });
});

describe("before the finish", () => {
  it("INV-6: readies the speaker from a press while the puzzle is solved, and tries no more once it may sound", async () => {
    await show(SOLVING);
    speaker.readySpeaker.mockResolvedValueOnce(false);
    await press();
    await press();
    await press();
    expect(speaker.readySpeaker).toHaveBeenCalledTimes(2);
    expect(speaker.readySpeaker).toHaveBeenCalledWith();
  });

  it("readies nothing in a room that is over", async () => {
    await show({ ...SOLVING, solving: false });
    await press();
    expect(speaker.readySpeaker).not.toHaveBeenCalled();
  });
});
