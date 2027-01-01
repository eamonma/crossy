// Test support: canvases that write down what is done to them, for pages with no canvas of their own.
import { vi } from "vitest";

/** One thing that was painted, in the order it was. */
export interface Stroke {
  readonly on: HTMLCanvasElement;
  readonly what: "fill" | "stroke" | "fillRect" | "drawImage" | "fillText";
  readonly with: string;
  readonly see: number;
  readonly how: string;
  readonly args: readonly unknown[];
}

/** From now until `vi.restoreAllMocks` and `vi.unstubAllGlobals`. A board is `width` px wide. */
export function recordCanvases(width = 360): Stroke[] {
  const done: Stroke[] = [];
  vi.stubGlobal(
    "Path2D",
    class {
      constructor(readonly d: string) {}
    },
  );
  const made = new WeakMap<HTMLCanvasElement, object>();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      return contextOf(this);
    } as never,
  );
  const contextOf = (on: HTMLCanvasElement): object => {
    const found = made.get(on);
    if (found !== undefined) return found;
    const kept: object[] = [];
    let state = {
      fillStyle: "" as unknown,
      strokeStyle: "" as unknown,
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
    };
    const write =
      (what: Stroke["what"]) =>
      (...args: unknown[]): void => {
        done.push({
          on,
          what,
          with: String(what === "stroke" ? state.strokeStyle : state.fillStyle),
          see: state.globalAlpha,
          how: state.globalCompositeOperation,
          args,
        });
      };
    const own: Record<string, unknown> = {
      save: () => kept.push({ ...state }),
      restore: () => (state = { ...state, ...kept.pop() }),
      fill: write("fill"),
      stroke: write("stroke"),
      fillRect: write("fillRect"),
      drawImage: write("drawImage"),
      fillText: write("fillText"),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      measureText: (text: string) => ({ width: text.length * 7 }),
      // White everywhere, so a board reads as a plain one by day with ink that is as light.
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(255),
      }),
    };
    const context = new Proxy(own, {
      get: (_, name: string) =>
        name in own
          ? own[name]
          : name in state
            ? state[name as keyof typeof state]
            : () => {},
      set: (_, name: string, value: unknown) => {
        state = { ...state, [name]: value };
        return true;
      },
    });
    made.set(on, context);
    return context;
  };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, width, width),
  );
  return done;
}
