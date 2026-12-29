// Who the worker carries pill messages for, and where (D22): this extension's own script on the
// game's pages, within the sender's own tab.
import { describe, expect, it, vi } from "vitest";
import { PILL_ASK, PILL_HELD, PILL_REPORT, PILL_SHOW } from "./messages";
import { relayPill } from "./relay";

const GAME =
  "https://www.washingtonpost.com/games-static/games-crossword/v2.0.9/index.html";
const PAGE = "https://www.washingtonpost.com/games/crossword/";
const frame = { id: "crossy", tab: { id: 7 }, frameId: 3, url: GAME };
const page = { id: "crossy", tab: { id: 7 }, frameId: 0, url: PAGE };
const report = { type: PILL_REPORT, key: "k1" };
const ask = { type: PILL_ASK, frameId: 3, key: "k1" };

function relay(message: unknown, sender: object, reply: unknown = undefined) {
  const toFrame = vi.fn(() => Promise.resolve(reply));
  return {
    toFrame,
    result: relayPill(message, sender, "crossy", { toFrame }),
  };
}

describe("the pill relay", () => {
  it("carries a game frame's report to the top page of its own tab", async () => {
    const { toFrame, result } = relay(report, frame);
    await result;
    expect(toFrame).toHaveBeenCalledExactlyOnceWith(7, 0, {
      type: PILL_SHOW,
      frameId: 3,
      key: "k1",
    });
  });

  it("carries the top page's question to that frame, and its answer back", async () => {
    const held = { ok: true, format: "cells-words", document: {} };
    const { toFrame, result } = relay(ask, page, held);
    expect(await result).toEqual(held);
    expect(toFrame).toHaveBeenCalledExactlyOnceWith(7, 3, {
      type: PILL_HELD,
      key: "k1",
    });
  });

  it("answers null for a frame that is gone or holds something else", async () => {
    expect(await relay(ask, page).result).toBeNull();
    const toFrame = () => Promise.reject(new Error("no receiver"));
    expect(await relayPill(ask, page, "crossy", { toFrame })).toBeNull();
    await expect(
      relayPill(report, frame, "crossy", { toFrame }),
    ).resolves.toBeNull();
  });

  it("carries nothing for any other sender", async () => {
    const strangers: Array<[object, object]> = [
      [report, { ...frame, id: "another-extension" }],
      [report, { ...frame, tab: undefined }],
      [report, { ...frame, frameId: 0 }],
      [report, { ...frame, url: "https://www.nytimes.com/crosswords/game/x" }],
      [report, { ...frame, url: GAME.replace(".com", ".com.example") }],
      [report, { ...frame, url: GAME.replace("https", "http") }],
      [report, { ...frame, url: undefined }],
      [ask, { ...page, frameId: 3 }],
      [ask, { ...page, url: "https://crossy.party/" }],
      [{ ...ask, frameId: "3" }, page],
      [{ ...report, key: 5 }, frame],
    ];
    for (const [message, sender] of strangers) {
      const { toFrame, result } = relay(message, sender);
      expect(await result).toBeNull();
      expect(toFrame, JSON.stringify(sender)).not.toHaveBeenCalled();
    }
  });
});
