// @vitest-environment happy-dom
// Band: the room's replay said in words at the head of the finished room (copy/remote.yaml). Two
// fixed lines: what this screen is doing with the room, then who moved it, or the way back.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { PlaybackWord, RoomPlayback } from "@crossy/protocol";
import type { FollowerView } from "../follower/follower";
import { Band } from "./Band";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const onWatching = vi.fn<(on: boolean) => void>();
const onBack = vi.fn<() => void>();
const onPlayFromHere = vi.fn<() => void>();
const onOpenWord = vi.fn<(word: PlaybackWord) => void>();

beforeEach(() => {
  onWatching.mockReset();
  onBack.mockReset();
  onPlayFromHere.mockReset();
  onOpenWord.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const room: RoomPlayback = {
  rev: 2,
  touchRev: 2,
  fp: "12-0a1b2c3d",
  row: 3,
  state: "playing",
  by: "u2",
};

const base: FollowerView = {
  mode: "following",
  outOfDate: false,
  pill: false,
  room,
  screens: 1,
  holding: false,
  line: { userId: "u2", self: false, verb: "play" },
  named: 1,
  shown: null,
  mayShow: true,
};

function render(view: Partial<FollowerView>): void {
  act(() =>
    root.render(
      <Band
        view={{ ...base, ...view }}
        nameOf={(id) => (id === "u2" ? "Sena" : null)}
        colorOf={() => "#123456"}
        onWatching={onWatching}
        onBack={onBack}
        onPlayFromHere={onPlayFromHere}
        selfId="u1"
        onOpenWord={onOpenWord}
      />,
    ),
  );
}

/** What a reader meets, element edges read as spaces. */
const text = () => host.textContent?.replace(/\s+/g, " ").trim() ?? "";
const buttons = () =>
  [...host.querySelectorAll("button")].filter(
    (b) => b.getAttribute("role") !== "switch",
  );
const toggle = () => host.querySelector<HTMLButtonElement>('[role="switch"]')!;

describe("Band", () => {
  it("is a named region with the headline as a status", () => {
    render({});
    const band = host.querySelector("section")!;
    expect(band.getAttribute("aria-label")).toBe(Copy.remote.name);
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      Copy.remote.state.playing,
    );
  });

  it("following a playing room: names who pressed play, with their colour beside the name", () => {
    render({});
    expect(text()).toContain(Copy.remote.state.playing);
    expect(text()).toContain(
      Copy.remote.mover.them({ verb: "play", name: "Sena" }),
    );
    expect(
      host
        .querySelector<HTMLElement>("[data-part=mover-dot]")
        ?.getAttribute("style"),
    ).toContain("#123456");
    expect(buttons()).toHaveLength(0);
  });

  it("following a paused room, moved by the reader: says so in the second person", () => {
    render({
      room: { ...room, state: "paused", by: "u1" },
      line: { userId: "u1", self: true, verb: "pause" },
    });
    expect(text()).toContain(Copy.remote.state.paused);
    expect(text()).toContain(Copy.remote.mover.you({ verb: "pause" }));
  });

  it("names someone the room no longer lists as Someone, never an id", () => {
    render({ line: { userId: "gone", self: false, verb: "moving" } });
    expect(text()).toContain(
      Copy.remote.mover.them({ verb: "moving", name: Copy.common.someone }),
    );
    expect(text()).not.toContain("gone");
  });

  it("before anyone presses: watching with the room, press play", () => {
    render({ room: null, line: null });
    expect(text()).toContain(Copy.remote.state.waiting);
    expect(text()).toContain(Copy.remote.first);
  });

  it("out: looking around, with Back to the room and Play from here for everyone", () => {
    render({ mode: "out", pill: true });
    expect(text()).toContain(Copy.remote.state.out);
    expect(buttons().map((b) => b.textContent)).toEqual([
      Copy.remote.back,
      Copy.remote.playFromHere,
    ]);
    act(() => buttons()[0]!.click());
    expect(onBack).toHaveBeenCalledOnce();
    act(() => buttons()[1]!.click());
    expect(onPlayFromHere).toHaveBeenCalledOnce();
  });

  it("out of date: says so, and offers only Play from here for everyone", () => {
    render({ mode: "out", pill: true, outOfDate: true });
    expect(text()).toContain(Copy.remote.state.outOfDate);
    expect(buttons().map((b) => b.textContent)).toEqual([
      Copy.remote.playFromHere,
    ]);
  });

  it("Together off: watching on your own, the switch off, and turning it on asks to follow", () => {
    render({ mode: "alone", line: null });
    expect(text()).toContain(Copy.remote.state.alone);
    expect(text()).toContain(Copy.remote.alone);
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    act(() => toggle().click());
    expect(onWatching).toHaveBeenCalledWith(true);
  });

  const A17: PlaybackWord = { dir: "across", num: 17 };

  it("a word up on the TV: the line says who is showing it, in place of the mover, and a tap opens it here", () => {
    render({
      room: { ...room, state: "paused", word: A17 },
      line: { userId: "u2", self: false, verb: "show" },
      shown: { word: A17, by: "u2", take: 1 },
    });
    expect(text()).toContain(
      Copy.remote.shown.them({ name: "Sena", label: "17 Across" }),
    );
    expect(text()).not.toContain(
      Copy.remote.mover.them({ verb: "show", name: "Sena" }),
    );
    const open = buttons();
    expect(open).toHaveLength(1);
    act(() => open[0]!.click());
    expect(onOpenWord).toHaveBeenCalledWith(A17);
  });

  it("a word the reader showed: You're showing it", () => {
    render({
      room: { ...room, state: "paused", by: "u1", word: A17 },
      line: { userId: "u1", self: true, verb: "show" },
      shown: { word: A17, by: "u1", take: 2 },
    });
    expect(text()).toContain(Copy.remote.shown.you({ label: "17 Across" }));
    expect(text()).not.toContain("paused");
  });

  it("once the word is down, the reader's own line says they closed it, never that they paused", () => {
    render({
      room: { ...room, state: "paused", by: "u1" },
      line: { userId: "u1", self: true, verb: "close" },
      shown: null,
    });
    expect(text()).toContain(Copy.remote.mover.you({ verb: "close" }));
    expect(text()).not.toContain(Copy.remote.mover.you({ verb: "pause" }));
  });

  it("out with a word up: the way back stays, the word is not said over it", () => {
    render({
      mode: "out",
      pill: true,
      shown: { word: A17, by: "u2", take: 1 },
    });
    expect(buttons().map((b) => b.textContent)).toEqual([
      Copy.remote.back,
      Copy.remote.playFromHere,
    ]);
  });

  it("the switch is named Watching together and reads on while following or out", () => {
    render({});
    expect(toggle().getAttribute("aria-label")).toBe(
      Copy.remote.togetherSwitch,
    );
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    render({ mode: "out", pill: true });
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    act(() => toggle().click());
    expect(onWatching).toHaveBeenCalledWith(false);
  });
});
