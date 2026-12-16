// @vitest-environment happy-dom
// Show on TV in a finished room's word view (copy/remote.yaml remote.word): offered only to a
// member whose touch the fold would send (§9a), and, while this word is up, Show again and Close.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { PlaybackWord } from "@crossy/protocol";
import { WordOnTv } from "./WordOnTv";
import type { WordOnTvProps } from "./WordOnTv";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const onShow = vi.fn<(word: PlaybackWord) => void>();
const onClose = vi.fn<() => void>();

beforeEach(() => {
  onShow.mockReset();
  onClose.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const A17: PlaybackWord = { dir: "across", num: 17 };
const D4: PlaybackWord = { dir: "down", num: 4 };

function render(p: Partial<WordOnTvProps>): void {
  act(() =>
    root.render(
      <WordOnTv
        word={A17}
        mayShow
        shown={null}
        onShow={onShow}
        onClose={onClose}
        {...p}
      />,
    ),
  );
}

const buttons = () => [...host.querySelectorAll("button")];

describe("Show on TV in the word view", () => {
  it("§9a: a member who may not send is offered nothing: no TV, out of date, or a screen", () => {
    render({ mayShow: false });
    expect(host.innerHTML).toBe("");
  });

  it("offers Show on TV, named for the word, and sends this word", () => {
    render({});
    expect(buttons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.show,
    ]);
    expect(buttons()[0]!.getAttribute("aria-label")).toBe(
      Copy.remote.word.showLabel({ label: "17 Across" }),
    );
    act(() => buttons()[0]!.click());
    expect(onShow).toHaveBeenCalledWith(A17);
  });

  it("with another word up, still offers Show on TV for this one, and no Close", () => {
    render({ shown: { word: D4, by: "u2", take: 1 } });
    expect(buttons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.show,
    ]);
  });

  it("while this word is up: Show again replays it, Close takes it down", () => {
    render({ shown: { word: A17, by: "u2", take: 3 } });
    expect(buttons().map((b) => b.textContent)).toEqual([
      Copy.remote.word.again,
      Copy.remote.word.close,
    ]);
    expect(buttons().map((b) => b.getAttribute("aria-label"))).toEqual([
      Copy.remote.word.againLabel({ label: "17 Across" }),
      Copy.remote.word.closeLabel({ label: "17 Across" }),
    ]);
    act(() => buttons()[0]!.click());
    expect(onShow).toHaveBeenCalledWith(A17);
    act(() => buttons()[1]!.click());
    expect(onClose).toHaveBeenCalledOnce();
  });
});
