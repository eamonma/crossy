// The whole run in one line, to drag. What it draws: line.ts.
import { useEffect, useRef } from "react";
import { Copy } from "@crossy/copy/studio";
import { readColors } from "../paint";
import { drawLine, placeOf, stepAt } from "./line";
import type { Shown } from "./Part";

const words = Copy.studioMotion.replay;
const NAMES = {
  stayed: "--color-text-muted",
  past: "--color-border-strong",
  ahead: "--color-border",
  dead: "--error-ink",
  quiet: "--color-border-strong",
  words: "--autofill-heat",
  here: "--color-text",
  ground: "--color-background",
} as const;

export function RunLine({ replay, state }: Shown) {
  const { run } = replay;
  const { following, playing, sentence, moment } = state;
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (canvas == null || g == null) return;
    let looks: ReturnType<typeof drawLine> | null = null;
    let paints = readColors(canvas, NAMES);
    let shown = "";
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const { clientWidth, clientHeight } = canvas;
      if (clientWidth === 0) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const [W, H] = [
        Math.round(clientWidth * ratio),
        Math.round(clientHeight * ratio),
      ];
      if (looks === null || canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
        looks = drawLine(
          run,
          following,
          { width: W, height: H, ratio },
          paints,
        );
        shown = "";
      }
      const x = Math.round(placeOf(run, replay.place) * W);
      if (shown === String(x)) return;
      shown = String(x);
      g.clearRect(0, 0, W, H);
      if (x > 0) g.drawImage(looks.past, 0, 0, x, H, 0, 0, x, H);
      if (x < W) g.drawImage(looks.ahead, x, 0, W - x, H, x, 0, W - x, H);
      if (run.lead > 0 && run.fill !== null) {
        g.fillStyle = paints.ground;
        g.fillRect(W / 2 - ratio, 0, 2 * ratio, H);
      }
      const wide = 2 * ratio;
      g.fillStyle = paints.here;
      g.fillRect(Math.min(W - wide, Math.max(0, x - wide / 2)), 0, wide, H);
    };
    let frame = requestAnimationFrame(draw);
    const looksChange = new MutationObserver(() => {
      paints = readColors(canvas, NAMES);
      looks = null;
    });
    looksChange.observe(document.documentElement, { attributes: true });
    return () => {
      cancelAnimationFrame(frame);
      looksChange.disconnect();
    };
  }, [replay, run, following]);

  const to = (e: React.PointerEvent) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    replay.drag(stepAt(run, (e.clientX - left) / width));
  };
  const done = moment.step + 1;
  return (
    <canvas
      ref={ref}
      className="rp-line"
      role="slider"
      tabIndex={0}
      aria-label={words.track}
      aria-valuemin={0}
      aria-valuemax={run.steps}
      aria-valuenow={done}
      // While it plays this would be read out at every step.
      aria-valuetext={
        playing
          ? words.at({ step: done, steps: run.steps })
          : `${words.at({ step: done, steps: run.steps })}. ${sentence}`
      }
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        to(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) to(e);
      }}
      onPointerUp={() => replay.drop()}
      onPointerCancel={() => replay.drop()}
    />
  );
}
