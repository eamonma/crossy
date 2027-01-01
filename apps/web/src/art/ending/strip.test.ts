// @vitest-environment happy-dom
// One round, laid frame by frame. The canvas here is a small board of colours, so a test can say what the
// picture is after each frame.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Film, Frame } from "./film";
import { Strip } from "./strip";
import type { Unpacked } from "./strip";

const [W, H] = [4, 1];
type Drawn = Unpacked & { readonly colour: string };
/** A canvas's own paint, a letter to a pixel: "." is clear, and a drawn "." leaves what is there. */
class Paint {
  pixels = ".".repeat(W).split("");
  clearRect(x: number, _y: number, w: number): void {
    this.pixels.fill(".", x, x + w);
  }
  drawImage(one: Drawn, x: number): void {
    [...one.colour].forEach((c, i) => {
      if (c !== ".") this.pixels[x + i] = c;
    });
  }
  getImageData(x: number, _y: number, w: number): string[] {
    return this.pixels.slice(x, x + w);
  }
  putImageData(was: string[], x: number): void {
    this.pixels.splice(x, was.length, ...was);
  }
}
let paint: Paint;
beforeEach(() => {
  paint = new Paint();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    paint as unknown as RenderingContext,
  );
});
const picture = (): string => paint.pixels.join("");

const colours = new Map<Uint8Array, string>();
const frame = (colour: string, x: number, more: Partial<Frame> = {}): Frame => {
  const bytes = new Uint8Array(1);
  colours.set(bytes, colour);
  return {
    bytes,
    x,
    y: 0,
    w: colour.length,
    h: H,
    ms: 100,
    replaces: false,
    then: "stays",
    ...more,
  };
};
const film = (...frames: Frame[]): Film => ({
  type: "image/gif",
  w: W,
  h: H,
  frames,
  length: frames.length * 100,
});
const closed: string[] = [];
const unpack = vi.fn(({ bytes }: Frame) => {
  const colour = colours.get(bytes)!;
  return Promise.resolve({
    colour,
    width: 7,
    height: 5,
    close: () => closed.push(colour),
  } as unknown as Unpacked);
});

describe("a film laid frame by frame", () => {
  it("lays each on the one before, clear parts letting it through", async () => {
    const strip = new Strip(film(frame("aaaa", 0), frame("b.b", 1)), unpack);
    await strip.reach(0);
    expect(picture()).toBe("aaaa");
    await strip.reach(1);
    expect(picture()).toBe("abab");
    expect(strip.ended).toBe(true);
  });

  it("clears a frame's place, or gives it back, before the next", async () => {
    const strip = new Strip(
      film(
        frame("aaaa", 0),
        frame("bb", 0, { then: "goes back" }),
        frame("cc", 2, { then: "clears" }),
        frame("d", 0),
      ),
      unpack,
    );
    const seen: string[] = [];
    for (const to of [0, 1, 2, 3]) {
      await strip.reach(to);
      seen.push(picture());
    }
    expect(seen).toEqual(["aaaa", "bbaa", "aacc", "da.."]);
  });

  it("puts one that replaces in the place of what was there, clear parts too", async () => {
    const strip = new Strip(
      film(frame("aaaa", 0), frame("b.", 1, { replaces: true })),
      unpack,
    );
    await strip.reach(1);
    expect(picture()).toBe("ab.a");
  });

  it("never passes a frame over, and shows only what has been unpacked", async () => {
    const strip = new Strip(
      film(frame("aaaa", 0), frame("b", 1), frame("c", 2)),
      unpack,
    );
    expect(strip.show(2)).toBe(false);
    expect(strip.index).toBe(-1);
    await new Promise((done) => setTimeout(done));
    expect(strip.show(2)).toBe(true);
    expect(picture()).toBe("abca");
    expect(strip.show(2)).toBe(false);
  });

  it("unpacks a few ahead and no more, and lets go of each once it is laid", async () => {
    unpack.mockClear();
    closed.length = 0;
    const strip = new Strip(
      film(...Array.from({ length: 40 }, () => frame("e", 0))),
      unpack,
    );
    await strip.reach(9);
    expect(unpack.mock.calls.length).toBeLessThan(16);
    expect(closed).toHaveLength(10);
    strip.close();
    expect(closed).toHaveLength(unpack.mock.calls.length);
  });

  it("knows which frame stands at a time: one round, and the last for good", () => {
    const strip = new Strip(film(frame("a", 0), frame("b", 0), frame("c", 0)));
    expect([0, 99, 100, 250, 9000].map((ms) => strip.frameAt(ms))).toEqual([
      0, 0, 1, 2, 2,
    ]);
  });

  it("one that does not move is as large as the browser says it is", async () => {
    const strip = new Strip({ ...film(frame("a", 0)), length: 0 }, unpack);
    await strip.reach(0);
    expect([strip.canvas.width, strip.canvas.height]).toEqual([7, 5]);
  });

  it("stands at the frame before one that will not open, and has ended there", async () => {
    const bad = frame("bbbb", 0);
    const strip = new Strip(film(frame("aaaa", 0), bad), (one) =>
      one === bad ? Promise.reject(new Error("no")) : unpack(one),
    );
    await strip.reach(1);
    expect(picture()).toBe("aaaa");
    expect(strip).toMatchObject({ index: 0, ended: true });
  });
});
